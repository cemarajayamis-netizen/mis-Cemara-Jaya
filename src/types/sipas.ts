export type UserRole = 'admin' | 'guru' | 'siswa' | 'ortu' | 'kepsek';
export type StaffRole = 'admin' | 'guru' | 'kepsek';
export type PortalRole = 'siswa' | 'ortu';

export type AppTabId =
  | 'dashboard'
  | 'data-master'
  | 'pembelajaran'
  | 'absensi'
  | 'kartu-siswa'
  | 'laporan'
  | 'pengaturan';

export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Sakit' | 'Izin' | 'Alpa' | 'Pending';
export type AttendanceMethod = 'QR' | 'Manual' | 'GPS';

export type CardThemeId = 'teal-wave' | 'blue-wave' | 'emerald-gold' | 'custom';
export type CardOrientation = 'landscape' | 'portrait';
export type PaperSizeId = 'A4' | 'F4' | 'Letter' | 'CR80' | 'Custom';
export type PaperOrientation = 'portrait' | 'landscape';
export type CardPrintSideMode = 'both' | 'front' | 'back';

export interface UserAccount {
  id: string;
  username: string;
  namaLengkap: string;
  role: UserRole;
  statusAktif: boolean;
  linkedId?: string;
  allowedTabs?: AppTabId[];
}

export interface StaffUserDTO {
  id: string;
  username: string;
  namaLengkap: string;
  role: StaffRole;
  statusAktif: boolean;
  allowedTabs: AppTabId[];
  hasPassword: boolean;
  isEnvManaged?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthStatusResponse {
  requiresSetup: boolean;
  envAdminConfigured: boolean;
  defaultUsernames: {
    admin: string;
    guru: string[];
    kepsek: string;
  };
}

export interface TahunAjaran {
  id: string;
  tahun: string;
  semester: 'Ganjil' | 'Genap';
  isActive: boolean;
}

export interface Guru {
  id: string;
  idUser: string;
  nip: string;
  namaGuru: string;
  noHp: string;
}

export interface Kelas {
  id: string;
  namaKelas: string;
  tingkat: string;
  idWaliKelas: string;
}

export interface Siswa {
  id: string;
  idUser: string;
  idKelas: string;
  nisn: string;
  namaSiswa: string;
  jenisKelamin: 'L' | 'P';
  kodeQr: string;
  noWaOrtu: string;
  fotoUrl?: string;
  fotoCutoutUrl?: string;
  alamat?: string;
}

export interface AbsensiRecord {
  id: string;
  idSiswa: string;
  idTa: string;
  tanggal: string; // YYYY-MM-DD
  jamMasuk?: string; // HH:mm
  jamPulang?: string; // HH:mm
  status: AttendanceStatus;
  metodeAbsen: AttendanceMethod;
  keterangan?: string;
  fileSurat?: string;
  lat?: number;
  lng?: number;
}

export interface PengaturanJam {
  id: string;
  hari: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu';
  jamMasukMaksimal: string; // HH:mm
  jamPulangMinimal: string; // HH:mm
  isLibur: boolean;
}

export interface JadwalPelajaran {
  id: string;
  idKelas: string;
  hari: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
  jamMulai: string;
  jamSelesai: string;
  mataPelajaran: string;
  namaGuru: string;
  ruang: string;
}

export interface Tugas {
  id: string;
  idKelas: string;
  judul: string;
  mataPelajaran: string;
  deskripsi: string;
  tenggat: string; // YYYY-MM-DD
  namaGuru: string;
}

export interface PengajuanTugas {
  id: string;
  idTugas: string;
  idSiswa: string;
  catatan: string;
  tautan?: string;
  status: 'Dikumpulkan' | 'Dinilai';
  nilai?: number;
  waktuKumpul: string;
}

export interface PermintaanCuti {
  id: string;
  idSiswa: string;
  tanggal: string; // YYYY-MM-DD
  jenis: 'Sakit' | 'Izin';
  alasan: string;
  buktiUrl?: string;
  statusVerifikasi: 'Pending' | 'Disetujui' | 'Ditolak';
  diverifikasiOleh?: string;
}

export interface Pengumuman {
  id: string;
  idKelas?: string; // undefined or 'all' = Semua Kelas
  judul: string;
  isi: string;
  targetRole: 'Semua' | 'Guru' | 'Siswa' | 'Ortu';
  penulis: string;
  tanggal: string;
}

export interface ObrolanOrangTua {
  id: string;
  idSiswa: string;
  idKelas?: string;
  pengirim: string;
  peranPengirim: 'guru' | 'ortu' | 'admin';
  pesan: string;
  waktu: string;
}

export interface LogPemberitahuan {
  id: string;
  idSiswa: string;
  tujuanWa: string;
  pesan: string;
  kanal: 'WhatsApp' | 'GoogleChat' | 'Sistem';
  statusKirim: 'Terkirim' | 'Antrean' | 'Gagal';
  waktu: string;
}

export interface BannerMediaItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  name?: string;
  storageKey?: string;
}

export type CardPhotoDisplayMode = 'cutout' | 'original';

export interface CardDesignSettings {
  theme: CardThemeId;
  customBgUrl?: string;
  logoUrl?: string;
  logoSecondaryUrl?: string;
  qrSizePercent?: number; // 80 - 180
  qrRaisePx?: number; // 0 - 24 (raise QR upward from bottom edge)
  photoDisplayMode?: CardPhotoDisplayMode;
  photoCutoutTolerance?: number; // 8 - 55
  photoScalePercent?: number; // 80 - 150
  photoOffsetX?: number; // -25 - 25
  photoOffsetY?: number; // -25 - 25
  photoBrightness?: number; // 80 - 135
  photoContrast?: number; // 85 - 145
  orientation: CardOrientation;
  headerColor: string;
  customSchoolName?: string;
  cardSubtitle?: string;
  customSchoolAddress?: string;
  backTitle?: string;
  signatureTitle?: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  catatanBelakang: string;
}

export interface PrintSettings {
  paperSize: PaperSizeId;
  customWidthMm: number;
  customHeightMm: number;
  paperOrientation: PaperOrientation;
  columns: number;
  marginMm: number;
  gapMm: number;
  scalePercent: number; // 60 - 150
  printSides?: CardPrintSideMode;
}

export interface PengaturanSekolah {
  namaSekolah: string;
  npsn: string;
  alamatSekolah: string;
  kota: string;
  telepon: string;
  latSekolah: number;
  lngSekolah: number;
  radiusMeter: number;
  waGatewayProvider: 'Fonnte' | 'Wablas' | 'Simulasi';
  noWaSekolah?: string;
  waGroupLinksByKelas?: Record<string, string>;
  appLogoUrl?: string;
  dashboardBannerUrl?: string;
  dashboardBannerMedia?: BannerMediaItem[];
  dashboardRunningText?: string;
  cardDesign: CardDesignSettings;
  printSettings: PrintSettings;
}

export interface SipasState {
  version: number;
  activeRole: UserRole;
  activeUserId: string;
  pengguna: UserAccount[];
  tahunAjaran: TahunAjaran[];
  guru: Guru[];
  kelas: Kelas[];
  siswa: Siswa[];
  absensi: AbsensiRecord[];
  pengaturanJam: PengaturanJam[];
  jadwal: JadwalPelajaran[];
  tugas: Tugas[];
  pengajuan: PengajuanTugas[];
  permintaanCuti: PermintaanCuti[];
  pengumuman: Pengumuman[];
  obrolanOrangTua: ObrolanOrangTua[];
  logPemberitahuan: LogPemberitahuan[];
  pengaturan: PengaturanSekolah;
}
