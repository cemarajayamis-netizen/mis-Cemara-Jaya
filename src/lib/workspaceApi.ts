import firebaseConfig from '../../firebase-applet-config.json';

export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  type?: string;
}

export async function exportAttendanceToGoogleSheets(
  accessToken: string,
  title: string,
  headers: string[],
  rows: (string | number)[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: 'Rekap Absensi' } }],
    }),
  });

  const created = await createRes.json();
  if (!createRes.ok) {
    throw new Error(created?.error?.message || 'Gagal membuat Google Spreadsheet.');
  }

  const spreadsheetId = created.spreadsheetId as string;
  const firstSheetTitle = created.sheets?.[0]?.properties?.title || 'Rekap Absensi';

  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${firstSheetTitle}!A1`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [headers, ...rows],
      }),
    }
  );

  if (!valuesRes.ok) {
    const errPayload = await valuesRes.json().catch(() => ({}));
    throw new Error(errPayload?.error?.message || 'Spreadsheet dibuat, namun gagal menulis baris data.');
  }

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function backupJsonToGoogleDrive(
  accessToken: string,
  filename: string,
  jsonContent: string
): Promise<{ fileId: string; webViewLink: string }> {
  const boundary = 'sipas_drive_boundary_2026';
  const metadata = JSON.stringify({
    name: filename,
    mimeType: 'application/json',
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Gagal mengunggah cadangan ke Google Drive.');
  }

  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function syncEventsToGoogleCalendar(
  accessToken: string,
  events: { summary: string; description: string; dateIso: string; startTime?: string; endTime?: string }[]
): Promise<{ createdCount: number }> {
  let createdCount = 0;
  for (const ev of events) {
    const start = ev.startTime
      ? { dateTime: `${ev.dateIso}T${ev.startTime}:00+07:00`, timeZone: 'Asia/Jakarta' }
      : { date: ev.dateIso };
    const end = ev.endTime
      ? { dateTime: `${ev.dateIso}T${ev.endTime}:00+07:00`, timeZone: 'Asia/Jakarta' }
      : { date: ev.dateIso };

    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: ev.summary,
          description: ev.description,
          start,
          end,
        }),
      }
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || 'Gagal menambahkan agenda ke Google Calendar.');
    }
    createdCount++;
  }
  return { createdCount };
}

export const GOOGLE_CHAT_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${encodeURIComponent(
  firebaseConfig.projectId
)}`;

export const GMAIL_CHAT_SETTINGS_URL = 'https://mail.google.com/mail/u/0/#settings/chat';

export class WorkspaceApiError extends Error {
  public readonly helpUrl?: string;
  public readonly helpLabel?: string;

  constructor(message: string, helpUrl?: string, helpLabel?: string) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.helpUrl = helpUrl;
    this.helpLabel = helpLabel;
  }
}

function buildGoogleChatError(status: number, rawMessage: string, fallback: string): WorkspaceApiError {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('google chat is turned off') || lower.includes('turn on google chat')) {
    return new WorkspaceApiError(
      'Google Chat is turned off. Aktifkan layanan Google Chat pada akun Anda (Setelan Gmail > Chat dan Rapat, atau Admin Console Google Workspace). Catatan: Google Chat API hanya mendukung akun Google Workspace Business/Enterprise, bukan akun @gmail.com pribadi.',
      GMAIL_CHAT_SETTINGS_URL,
      'Buka Setelan Google Chat'
    );
  }
  if (status === 404 || lower.includes('chat app not found')) {
    return new WorkspaceApiError(
      'Google Chat app not found. Lengkapi konfigurasi satu kali profil aplikasi Google Chat (nama aplikasi, ikon, dan deskripsi) di Google Cloud Console agar Chat API dapat digunakan.',
      GOOGLE_CHAT_CONSOLE_URL,
      'Konfigurasi di Cloud Console'
    );
  }
  return new WorkspaceApiError(rawMessage || fallback);
}

export async function listGoogleChatSpaces(accessToken: string): Promise<GoogleChatSpace[]> {
  const res = await fetch('https://chat.googleapis.com/v1/spaces', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw buildGoogleChatError(
      res.status,
      String(data?.error?.message || ''),
      'Gagal memuat daftar ruang Google Chat.'
    );
  }
  return (data.spaces || []) as GoogleChatSpace[];
}

export async function sendGoogleChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<void> {
  const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw buildGoogleChatError(
      res.status,
      String(data?.error?.message || ''),
      'Gagal mengirim pesan ke Google Chat.'
    );
  }
}
