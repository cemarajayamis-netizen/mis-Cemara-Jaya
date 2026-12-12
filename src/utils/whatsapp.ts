/**
 * Pure WhatsApp direct link (`wa.me`) normalization and message formatting helpers.
 */

export function normalizeWhatsAppNumber(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  let normalized = digits;
  if (normalized.startsWith('00')) {
    normalized = normalized.slice(2);
  } else if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }

  return normalized.length >= 8 && normalized.length <= 16 ? normalized : '';
}

export function isValidWhatsAppGroupUrl(raw?: string): boolean {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'chat.whatsapp.com' &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

export function getSafeWhatsAppGroupUrl(raw?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  return isValidWhatsAppGroupUrl(trimmed) ? trimmed : null;
}

export function buildWhatsAppUrl(phone?: string, message?: string): string | null {
  const normalized = normalizeWhatsAppNumber(phone);
  if (!normalized) return null;
  const text = (message ?? '').trim();
  if (!text) return `https://wa.me/${normalized}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(message.trim())}`;
}

export function formatAbsensiWaMessage(params: {
  schoolName: string;
  siswaNama: string;
  status: string;
  tanggal: string;
  jam?: string;
  keterangan?: string;
}): string {
  const jamPart = params.jam ? ` pukul ${params.jam} WIB` : '';
  const ketPart = params.keterangan ? `\nCatatan: ${params.keterangan}` : '';
  return `[${params.schoolName}] Info Kehadiran\nAnanda *${params.siswaNama}* tercatat *${params.status}* pada ${params.tanggal}${jamPart}.${ketPart}`;
}

export function formatIzinWaMessage(params: {
  schoolName: string;
  siswaNama: string;
  kelasNama?: string;
  jenis: 'Sakit' | 'Izin';
  tanggal: string;
  alasan: string;
  statusVerifikasi?: 'Pending' | 'Disetujui' | 'Ditolak';
}): string {
  const kelasPart = params.kelasNama ? ` (Kelas ${params.kelasNama})` : '';
  if (params.statusVerifikasi && params.statusVerifikasi !== 'Pending') {
    return `[${params.schoolName}] Status Pengajuan ${params.jenis}\nNama: *${params.siswaNama}*${kelasPart}\nTanggal: ${params.tanggal}\nAlasan: ${params.alasan}\nStatus: *${params.statusVerifikasi}*`;
  }
  return `[${params.schoolName}] Pengajuan Surat ${params.jenis}\nNama: *${params.siswaNama}*${kelasPart}\nTanggal: ${params.tanggal}\nAlasan: ${params.alasan || '-'}\nMohon verifikasi wali kelas. Terima kasih.`;
}

export function formatTugasSubmitWaMessage(params: {
  schoolName: string;
  kelasNama?: string;
  mapel: string;
  judul: string;
  tenggat: string;
  siswaNama: string;
  catatan?: string;
}): string {
  const kelasPart = params.kelasNama ? `Kelas ${params.kelasNama}` : '-';
  const notePart = params.catatan?.trim() || 'Tugas telah dikerjakan.';
  return `[${params.schoolName}] Pengumpulan Tugas\nNama: *${params.siswaNama}* (${kelasPart})\nMapel: ${params.mapel}\nTugas: *${params.judul}* (Tenggat ${params.tenggat})\nCatatan: ${notePart}`;
}

export function formatTugasInfoWaMessage(params: {
  schoolName: string;
  kelasNama?: string;
  mapel: string;
  judul: string;
  tenggat: string;
  deskripsi: string;
  namaGuru: string;
}): string {
  const kelasPart = params.kelasNama ? `Kelas ${params.kelasNama}` : 'Semua Kelas';
  return `[${params.schoolName}] Info Tugas · ${kelasPart}\n*${params.judul}* (${params.mapel})\nTenggat: ${params.tenggat}\nGuru: ${params.namaGuru}\n\n${params.deskripsi}`;
}

export function formatNilaiTugasWaMessage(params: {
  schoolName: string;
  siswaNama: string;
  judul: string;
  status: 'Dikumpulkan' | 'Dinilai';
  nilai?: number;
  catatan: string;
}): string {
  const statusLine =
    params.status === 'Dinilai'
      ? `Status: *Dinilai (${params.nilai ?? '-'})*`
      : 'Status: *Sudah Dikumpulkan (Menunggu Nilai)*';
  return `[${params.schoolName}] Laporan Tugas\nAnanda *${params.siswaNama}*\nTugas: ${params.judul}\n${statusLine}\nCatatan: ${params.catatan}`;
}

export function formatPengumumanWaMessage(params: {
  schoolName: string;
  targetLabel: string;
  judul: string;
  isi: string;
  penulis: string;
  tanggal: string;
}): string {
  return `[${params.schoolName}] Pengumuman (${params.targetLabel})\n*${params.judul}*\nTanggal: ${params.tanggal}\n\n${params.isi}\n\n— ${params.penulis}`;
}

export function formatObrolanWaMessage(params: {
  schoolName: string;
  scopeLabel: string;
  pengirim: string;
  pesan?: string;
}): string {
  const body = params.pesan?.trim();
  if (!body) {
    return `[${params.schoolName}] ${params.scopeLabel}\nHalo, saya ${params.pengirim} ingin berkomunikasi terkait perkembangan siswa.`;
  }
  return `[${params.schoolName}] ${params.scopeLabel}\nDari: ${params.pengirim}\n\n${body}`;
}
