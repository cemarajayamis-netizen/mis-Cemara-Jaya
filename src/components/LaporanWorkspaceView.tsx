import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HardDriveUpload,
  MessageSquareShare,
  XCircle,
} from 'lucide-react';
import type { SipasState } from '../types/sipas';
import {
  backupJsonToGoogleDrive,
  exportAttendanceToGoogleSheets,
  GOOGLE_CHAT_CONSOLE_URL,
  listGoogleChatSpaces,
  sendGoogleChatMessage,
  syncEventsToGoogleCalendar,
  WorkspaceApiError,
  type GoogleChatSpace,
} from '../lib/workspaceApi';
import { TODAY_ISO } from '../data/seedData';
import { filterLaporanRows } from '../utils/sipasLogic';
import { StatusInlineText } from './DashboardView';

interface LaporanWorkspaceViewProps {
  state: SipasState;
  accessToken: string | null;
  onRequestSignIn: () => void;
}

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<void>;
}

export const LaporanWorkspaceView: React.FC<LaporanWorkspaceViewProps> = ({
  state,
  accessToken,
  onRequestSignIn,
}) => {
  const [filterKelas, setFilterKelas] = useState<string>('all');
  const [filterMetode, setFilterMetode] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTanggal, setFilterTanggal] = useState<string>(TODAY_ISO);
  const [wsBusy, setWsBusy] = useState(false);
  const [wsResult, setWsResult] = useState<{
    ok: boolean;
    message: string;
    link?: string;
    linkLabel?: string;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  // Google Chat state
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<string>('');
  const [chatAnnouncement, setChatAnnouncement] = useState(
    `Rekap Kehadiran ${state.pengaturan.namaSekolah} (${TODAY_ISO}): pantau laporan lengkap melalui SIPAS.`
  );

  const reportRows = useMemo(
    () =>
      filterLaporanRows({
        siswaList: state.siswa,
        kelasList: state.kelas,
        absensiList: state.absensi,
        filterKelas,
        filterTanggal,
        filterMetode,
        filterStatus,
      }),
    [state.siswa, state.kelas, state.absensi, filterKelas, filterTanggal, filterMetode, filterStatus]
  );

  const hasActiveFilter =
    filterKelas !== 'all' || filterMetode !== 'all' || filterStatus !== 'all';

  const handleDownloadCsv = () => {
    const header = ['NISN', 'Nama Siswa', 'Kelas', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Metode', 'Status', 'Keterangan'];
    const lines = [
      header.join(','),
      ...reportRows.map((r) =>
        [
          `"${r.siswa.nisn}"`,
          `"${r.siswa.namaSiswa}"`,
          `"${r.namaKelas}"`,
          `"${filterTanggal}"`,
          `"${r.jamMasuk}"`,
          `"${r.jamPulang}"`,
          `"${r.metode}"`,
          `"${r.status}"`,
          `"${r.keterangan.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap_absensi_${filterTanggal}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const requireWorkspaceToken = (): string | null => {
    if (!accessToken) {
      setWsResult({
        ok: false,
        message: 'Silakan klik "Sign in with Google" di header atas untuk memberi izin akses Google Workspace.',
      });
      return null;
    }
    return accessToken;
  };

  const triggerExportSheets = () => {
    const token = requireWorkspaceToken();
    if (!token) return;
    setPendingConfirm({
      title: 'Ekspor Rekap ke Google Sheets?',
      description: `Aplikasi akan membuat Google Spreadsheet baru berjudul "Rekap Absensi ${state.pengaturan.namaSekolah} (${filterTanggal})" berisi ${reportRows.length} baris data siswa di akun Google Anda.`,
      confirmLabel: 'Buat & Ekspor Spreadsheet',
      run: async () => {
        const res = await exportAttendanceToGoogleSheets(
          token,
          `Rekap Absensi ${state.pengaturan.namaSekolah} (${filterTanggal})`,
          ['NISN', 'Nama Siswa', 'Kelas', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Metode', 'Status', 'Keterangan'],
          reportRows.map((r) => [
            r.siswa.nisn,
            r.siswa.namaSiswa,
            r.namaKelas,
            filterTanggal,
            r.jamMasuk,
            r.jamPulang,
            r.metode,
            r.status,
            r.keterangan,
          ])
        );
        setWsResult({
          ok: true,
          message: 'Rekap absensi berhasil diekspor ke Google Sheets.',
          link: res.spreadsheetUrl,
        });
      },
    });
  };

  const triggerDriveBackup = () => {
    const token = requireWorkspaceToken();
    if (!token) return;
    const filename = `sipas_backup_${filterTanggal}.json`;
    setPendingConfirm({
      title: 'Simpan Cadangan ke Google Drive?',
      description: `Aplikasi akan mengunggah file cadangan "${filename}" berisi seluruh data master, absensi, dan pengaturan sekolah ke Google Drive Anda.`,
      confirmLabel: 'Unggah ke Google Drive',
      run: async () => {
        const res = await backupJsonToGoogleDrive(
          token,
          filename,
          JSON.stringify(state, null, 2)
        );
        setWsResult({
          ok: true,
          message: `Cadangan "${filename}" berhasil disimpan di Google Drive.`,
          link: res.webViewLink,
        });
      },
    });
  };

  const triggerCalendarSync = () => {
    const token = requireWorkspaceToken();
    if (!token) return;
    const sampleScheduleEvents = state.jadwal.slice(0, 3).map((j) => ({
      summary: `[SIPAS] ${j.mataPelajaran} (${state.kelas.find((k) => k.id === j.idKelas)?.namaKelas ?? ''})`,
      description: `Pengampu: ${j.namaGuru} · Ruang: ${j.ruang}`,
      dateIso: filterTanggal,
      startTime: j.jamMulai,
      endTime: j.jamSelesai,
    }));

    setPendingConfirm({
      title: 'Tambahkan Jadwal ke Google Calendar?',
      description: `Aplikasi akan membuat ${sampleScheduleEvents.length} agenda jadwal pelajaran ke Google Calendar utama Anda pada tanggal ${filterTanggal}.`,
      confirmLabel: 'Sinkronkan ke Calendar',
      run: async () => {
        const res = await syncEventsToGoogleCalendar(token, sampleScheduleEvents);
        setWsResult({
          ok: true,
          message: `${res.createdCount} jadwal pelajaran berhasil ditambahkan ke Google Calendar Anda.`,
          link: 'https://calendar.google.com',
        });
      },
    });
  };

  const handleLoadChatSpaces = async () => {
    const token = requireWorkspaceToken();
    if (!token) return;
    setWsBusy(true);
    setWsResult(null);
    try {
      const spaces = await listGoogleChatSpaces(token);
      setChatSpaces(spaces);
      if (spaces.length > 0) setSelectedSpace(spaces[0].name);
      setWsResult({
        ok: true,
        message:
          spaces.length > 0
            ? `${spaces.length} ruang Google Chat ditemukan.`
            : 'Tidak ada ruang Google Chat yang tersedia pada akun ini.',
      });
    } catch (err) {
      setWsResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal memuat ruang Google Chat.',
        link: err instanceof WorkspaceApiError ? err.helpUrl : undefined,
        linkLabel: err instanceof WorkspaceApiError ? err.helpLabel : undefined,
      });
    } finally {
      setWsBusy(false);
    }
  };

  const triggerSendChat = () => {
    const token = requireWorkspaceToken();
    if (!token || !selectedSpace || !chatAnnouncement.trim()) return;
    const spaceLabel =
      chatSpaces.find((sp) => sp.name === selectedSpace)?.displayName || selectedSpace;
    setPendingConfirm({
      title: 'Kirim Pesan ke Google Chat?',
      description: `Aplikasi akan mengirim pengumuman ini ke ruang Google Chat "${spaceLabel}" atas nama akun Anda.`,
      confirmLabel: 'Kirim Pesan Chat',
      run: async () => {
        await sendGoogleChatMessage(token, selectedSpace, chatAnnouncement.trim());
        setWsResult({
          ok: true,
          message: `Pesan berhasil dikirim ke Google Chat (${spaceLabel}).`,
        });
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setWsBusy(true);
    setWsResult(null);
    try {
      await action.run();
    } catch (err) {
      setWsResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Terjadi kesalahan saat memanggil Google Workspace API.',
        link: err instanceof WorkspaceApiError ? err.helpUrl : undefined,
        linkLabel: err instanceof WorkspaceApiError ? err.helpLabel : undefined,
      });
    } finally {
      setWsBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Confirmation Modal */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-confirm-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 id="ws-confirm-title" className="text-base font-display font-bold text-slate-900">
              {pendingConfirm.title}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {pendingConfirm.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Integration Hub */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Integrasi Google Workspace (Sheets, Drive, Calendar &amp; Chat)
            </h3>
            <p className="text-xs text-slate-500">
              {accessToken
                ? 'Sesi Google Workspace aktif — siap mengekspor laporan, mencadangkan Drive, dan menyinkronkan jadwal.'
                : 'Masuk dengan akun Google di header (atau tombol di kanan) untuk mengaktifkan ekspor langsung ke Google Workspace.'}
            </p>
          </div>
          {!accessToken && (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Hubungkan Google Workspace
            </button>
          )}
        </div>

        {wsResult && (
          <div
            role="status"
            className={`p-3.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              wsResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-2">
              {wsResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span>{wsResult.message}</span>
            </span>
            {wsResult.link && (
              <a
                href={wsResult.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                <span>{wsResult.linkLabel || 'Buka File'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            disabled={wsBusy}
            onClick={triggerExportSheets}
            className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition-colors disabled:opacity-60"
          >
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900">Ekspor ke Google Sheets</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Buat spreadsheet rekap absensi tanggal {filterTanggal}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={wsBusy}
            onClick={triggerDriveBackup}
            className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-left transition-colors disabled:opacity-60"
          >
            <HardDriveUpload className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900">Cadangkan ke Google Drive</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Simpan snapshot JSON lengkap SIPAS ke Drive
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={wsBusy}
            onClick={triggerCalendarSync}
            className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 text-left transition-colors disabled:opacity-60"
          >
            <CalendarPlus className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900">Sinkron Google Calendar</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Tambahkan jadwal pelajaran ke kalender utama
              </div>
            </div>
          </button>
        </div>

        {/* Google Chat Broadcast */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <MessageSquareShare className="w-4 h-4 text-indigo-700" />
              <span>Kirim Pengumuman ke Google Chat (Khusus akun Google Workspace Business/Enterprise)</span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={GOOGLE_CHAT_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100/60"
              >
                <span>Konfigurasi Chat App</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                disabled={wsBusy}
                onClick={handleLoadChatSpaces}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Muat Ruang Chat
              </button>
            </div>
          </div>
          {chatSpaces.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={selectedSpace}
                onChange={(e) => setSelectedSpace(e.target.value)}
                aria-label="Pilih ruang Google Chat"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {chatSpaces.map((sp) => (
                  <option key={sp.name} value={sp.name}>
                    {sp.displayName || sp.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={chatAnnouncement}
                onChange={(e) => setChatAnnouncement(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={wsBusy}
                onClick={triggerSendChat}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 whitespace-nowrap shrink-0"
              >
                Kirim ke Chat
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Report Table & CSV Download */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Rekapitulasi Kehadiran Siswa
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                Menampilkan {reportRows.length} dari {state.siswa.length} siswa · pilih kelas, metode, status, dan tanggal sesuai kebutuhan
              </p>
            </div>
            <div className="flex items-center gap-2">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterKelas('all');
                    setFilterMetode('all');
                    setFilterStatus('all');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Reset Filter
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="laporan-filter-kelas" className="block text-[11px] font-medium text-slate-600 mb-1">
                Kelas
              </label>
              <select
                id="laporan-filter-kelas"
                value={filterKelas}
                onChange={(e) => setFilterKelas(e.target.value)}
                aria-label="Filter kelas laporan"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="all">Semua Kelas</option>
                {state.kelas.map((k) => (
                  <option key={k.id} value={k.id}>
                    Kelas {k.namaKelas}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="laporan-filter-metode" className="block text-[11px] font-medium text-slate-600 mb-1">
                Metode Absen
              </label>
              <select
                id="laporan-filter-metode"
                value={filterMetode}
                onChange={(e) => setFilterMetode(e.target.value)}
                aria-label="Filter metode laporan"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="all">Semua Metode</option>
                <option value="QR">QR Code / RFID</option>
                <option value="Manual">Manual</option>
                <option value="GPS">GPS</option>
                <option value="Belum Absen">Belum Absen</option>
              </select>
            </div>

            <div>
              <label htmlFor="laporan-filter-status" className="block text-[11px] font-medium text-slate-600 mb-1">
                Status Kehadiran
              </label>
              <select
                id="laporan-filter-status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label="Filter status laporan"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="all">Semua Status</option>
                <option value="Hadir">Hadir</option>
                <option value="Terlambat">Terlambat</option>
                <option value="Sakit">Sakit</option>
                <option value="Izin">Izin</option>
                <option value="Alpa">Alpa</option>
                <option value="Pending">Pending</option>
                <option value="Belum Absen">Belum Absen</option>
              </select>
            </div>

            <div>
              <label htmlFor="laporan-filter-tanggal" className="block text-[11px] font-medium text-slate-600 mb-1">
                Tanggal
              </label>
              <input
                id="laporan-filter-tanggal"
                type="date"
                value={filterTanggal}
                onChange={(e) => setFilterTanggal(e.target.value)}
                aria-label="Filter tanggal laporan"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">NISN</th>
                <th className="py-2.5 px-4">Nama Siswa</th>
                <th className="py-2.5 px-4">Kelas</th>
                <th className="py-2.5 px-4">Jam Masuk</th>
                <th className="py-2.5 px-4">Jam Pulang</th>
                <th className="py-2.5 px-4">Metode</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportRows.map((r) => (
                <tr key={r.siswa.id}>
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                    {r.siswa.nisn}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{r.siswa.namaSiswa}</td>
                  <td className="py-2.5 px-4 text-slate-700">{r.namaKelas}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">{r.jamMasuk}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">{r.jamPulang}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.metode}</td>
                  <td className="py-2.5 px-4">
                    <StatusInlineText status={r.status} />
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500">{r.keterangan}</td>
                </tr>
              ))}
              {reportRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                    Tidak ada data siswa yang cocok dengan filter kelas, metode, dan status yang dipilih.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
