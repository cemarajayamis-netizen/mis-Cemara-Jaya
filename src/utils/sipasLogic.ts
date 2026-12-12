import type {
  AbsensiRecord,
  AttendanceMethod,
  BannerMediaItem,
  CardDesignSettings,
  CardOrientation,
  CardPhotoDisplayMode,
  CardPrintSideMode,
  JadwalPelajaran,
  Kelas,
  LogPemberitahuan,
  ObrolanOrangTua,
  PaperOrientation,
  PaperSizeId,
  PengaturanJam,
  PengaturanSekolah,
  Pengumuman,
  PermintaanCuti,
  PrintSettings,
  SipasState,
  Siswa,
} from '../types/sipas';

export const LOCAL_STORAGE_KEY = 'sipas_mi_cemara_jaya_state_v1';

export function timeToMinutes(hhmm: string): number {
  const match = /^([0-2]?[0-9]):([0-5][0-9])$/.exec(hhmm.trim());
  if (!match) return -1;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return -1;
  return h * 60 + m;
}

export function evaluateAttendanceStatus(
  scanTimeHHmm: string,
  schedule: PengaturanJam | undefined
): 'Hadir' | 'Terlambat' | 'Libur' {
  if (!schedule || schedule.isLibur) {
    return 'Libur';
  }
  const scanMins = timeToMinutes(scanTimeHHmm);
  const maxMins = timeToMinutes(schedule.jamMasukMaksimal);
  if (scanMins < 0 || maxMins < 0) {
    return 'Hadir';
  }
  return scanMins <= maxMins ? 'Hadir' : 'Terlambat';
}

export function calculateHaversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function isWithinGeofence(
  lat: number,
  lng: number,
  schoolLat: number,
  schoolLng: number,
  radiusMeters: number
): { inside: boolean; distanceMeters: number } {
  const distanceMeters = calculateHaversineDistanceMeters(lat, lng, schoolLat, schoolLng);
  return {
    inside: distanceMeters <= radiusMeters,
    distanceMeters,
  };
}

export function getIndonesianDayName(dateIso: string): PengaturanJam['hari'] {
  const days: PengaturanJam['hari'][] = [
    'Minggu',
    'Senin',
    'Selasa',
    'Rabu',
    'Kamis',
    'Jumat',
    'Sabtu',
  ];
  const parsed = new Date(`${dateIso}T08:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Senin';
  return days[parsed.getDay()];
}

export interface QrScanOutcome {
  ok: boolean;
  error?: string;
  student?: Siswa;
  record?: AbsensiRecord;
  notification?: LogPemberitahuan;
  action?: 'checkin' | 'checkout';
}

export function processQrScan(params: {
  kodeQr: string;
  tanggal: string;
  waktuHHmm: string;
  metode: AttendanceMethod;
  siswaList: Siswa[];
  absensiList: AbsensiRecord[];
  pengaturanJam: PengaturanJam[];
  activeTaId: string;
  schoolName: string;
  lat?: number;
  lng?: number;
}): QrScanOutcome {
  const trimmed = params.kodeQr.trim();
  if (!trimmed) {
    return { ok: false, error: 'Kode QR tidak boleh kosong.' };
  }

  const student = params.siswaList.find(
    (s) => s.kodeQr.toLowerCase() === trimmed.toLowerCase() || s.nisn === trimmed
  );
  if (!student) {
    return { ok: false, error: `Kartu QR "${trimmed}" tidak ditemukan di data siswa.` };
  }

  const dayName = getIndonesianDayName(params.tanggal);
  const daySchedule = params.pengaturanJam.find((j) => j.hari === dayName);
  const evaluated = evaluateAttendanceStatus(params.waktuHHmm, daySchedule);
  if (evaluated === 'Libur') {
    return {
      ok: false,
      error: `Hari ${dayName} (${params.tanggal}) diatur sebagai hari libur sekolah.`,
    };
  }

  const existingToday = params.absensiList.find(
    (a) => a.idSiswa === student.id && a.tanggal === params.tanggal
  );

  // If already checked in with Hadir/Terlambat and no jamPulang yet, record jamPulang if >= jamPulangMinimal or explicit checkout
  if (existingToday && (existingToday.status === 'Hadir' || existingToday.status === 'Terlambat')) {
    if (!existingToday.jamPulang && existingToday.jamMasuk !== params.waktuHHmm) {
      const updatedRecord: AbsensiRecord = {
        ...existingToday,
        jamPulang: params.waktuHHmm,
      };
      const notif: LogPemberitahuan = {
        id: `log-${Date.now()}-${student.id}`,
        idSiswa: student.id,
        tujuanWa: student.noWaOrtu,
        pesan: `[${params.schoolName}] Ananda ${student.namaSiswa} telah melakukan scan pulang pukul ${params.waktuHHmm} WIB.`,
        kanal: 'WhatsApp',
        statusKirim: 'Terkirim',
        waktu: `${params.tanggal} ${params.waktuHHmm}`,
      };
      return {
        ok: true,
        student,
        record: updatedRecord,
        notification: notif,
        action: 'checkout',
      };
    }
    return {
      ok: false,
      error: `${student.namaSiswa} sudah tercatat ${existingToday.status} pada ${params.tanggal}.`,
    };
  }

  const record: AbsensiRecord = {
    id: existingToday ? existingToday.id : `abs-${params.tanggal}-${student.id}`,
    idSiswa: student.id,
    idTa: params.activeTaId,
    tanggal: params.tanggal,
    jamMasuk: params.waktuHHmm,
    status: evaluated,
    metodeAbsen: params.metode,
    keterangan:
      evaluated === 'Terlambat'
        ? `Scan ${params.metode} melewati batas ${daySchedule?.jamMasukMaksimal ?? '07:15'}`
        : `Scan ${params.metode} tepat waktu`,
    ...(params.lat !== undefined ? { lat: params.lat } : {}),
    ...(params.lng !== undefined ? { lng: params.lng } : {}),
  };

  const notif: LogPemberitahuan = {
    id: `log-${Date.now()}-${student.id}`,
    idSiswa: student.id,
    tujuanWa: student.noWaOrtu,
    pesan: `[${params.schoolName}] Pemberitahuan: Ananda ${student.namaSiswa} tercatat ${evaluated} pada ${params.tanggal} pukul ${params.waktuHHmm} WIB (${params.metode}).`,
    kanal: 'WhatsApp',
    statusKirim: 'Terkirim',
    waktu: `${params.tanggal} ${params.waktuHHmm}`,
  };

  return {
    ok: true,
    student,
    record,
    notification: notif,
    action: 'checkin',
  };
}

export function autoMarkAlpaForDate(params: {
  tanggal: string;
  siswaList: Siswa[];
  absensiList: AbsensiRecord[];
  permintaanCuti: PermintaanCuti[];
  activeTaId: string;
}): AbsensiRecord[] {
  const newAlpaRecords: AbsensiRecord[] = [];
  for (const student of params.siswaList) {
    const hasAbsensi = params.absensiList.some(
      (a) => a.idSiswa === student.id && a.tanggal === params.tanggal
    );
    if (hasAbsensi) continue;

    const approvedLeave = params.permintaanCuti.find(
      (c) =>
        c.idSiswa === student.id &&
        c.tanggal === params.tanggal &&
        c.statusVerifikasi === 'Disetujui'
    );
    if (approvedLeave) {
      newAlpaRecords.push({
        id: `abs-${params.tanggal}-${student.id}`,
        idSiswa: student.id,
        idTa: params.activeTaId,
        tanggal: params.tanggal,
        status: approvedLeave.jenis,
        metodeAbsen: 'Manual',
        keterangan: `Izin disetujui: ${approvedLeave.alasan}`,
      });
    } else {
      newAlpaRecords.push({
        id: `abs-${params.tanggal}-${student.id}`,
        idSiswa: student.id,
        idTa: params.activeTaId,
        tanggal: params.tanggal,
        status: 'Alpa',
        metodeAbsen: 'Manual',
        keterangan: 'Ditandai Alpa otomatis (tidak ada scan & izin hingga batas pulang)',
      });
    }
  }
  return newAlpaRecords;
}

export interface AttendanceMetrics {
  totalSiswa: number;
  hadir: number;
  terlambat: number;
  sakit: number;
  izin: number;
  alpa: number;
  pending: number;
  belumAbsen: number;
  hadirEfektif: number;
  persentaseHadir: number;
}

export function computeAttendanceMetrics(
  siswaList: Siswa[],
  absensiList: AbsensiRecord[],
  tanggal: string
): AttendanceMetrics {
  const totalSiswa = siswaList.length;
  const studentIds = new Set(siswaList.map((s) => s.id));
  const todayRecords = absensiList.filter(
    (a) => a.tanggal === tanggal && studentIds.has(a.idSiswa)
  );

  let hadir = 0;
  let terlambat = 0;
  let sakit = 0;
  let izin = 0;
  let alpa = 0;
  let pending = 0;

  for (const rec of todayRecords) {
    if (rec.status === 'Hadir') hadir++;
    else if (rec.status === 'Terlambat') terlambat++;
    else if (rec.status === 'Sakit') sakit++;
    else if (rec.status === 'Izin') izin++;
    else if (rec.status === 'Alpa') alpa++;
    else if (rec.status === 'Pending') pending++;
  }

  const hadirEfektif = hadir + terlambat;
  const recordedCount = todayRecords.length;
  const belumAbsen = Math.max(0, totalSiswa - recordedCount);
  const persentaseHadir =
    totalSiswa > 0 ? Math.round((hadirEfektif / totalSiswa) * 1000) / 10 : 0;

  return {
    totalSiswa,
    hadir,
    terlambat,
    sakit,
    izin,
    alpa,
    pending,
    belumAbsen,
    hadirEfektif,
    persentaseHadir,
  };
}

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
  label: string;
}

export function getPaperDimensionsMm(
  paperSize: PaperSizeId,
  orientation: PaperOrientation,
  customWidthMm = 210,
  customHeightMm = 297
): PaperDimensionsMm {
  const presets: Record<Exclude<PaperSizeId, 'Custom'>, { w: number; h: number; label: string }> = {
    A4: { w: 210, h: 297, label: 'A4 (210 × 297 mm)' },
    F4: { w: 215, h: 330, label: 'F4 / Folio (215 × 330 mm)' },
    Letter: { w: 215.9, h: 279.4, label: 'Surat / Letter (215.9 × 279.4 mm)' },
    CR80: { w: 85.6, h: 53.98, label: 'PVC CR-80 (85.6 × 53.98 mm)' },
  };

  const base =
    paperSize === 'Custom'
      ? {
          w: Math.max(50, Math.min(600, customWidthMm)),
          h: Math.max(50, Math.min(600, customHeightMm)),
          label: 'Ukuran Kustom',
        }
      : presets[paperSize];

  const isLandscape = orientation === 'landscape';
  const widthMm = isLandscape ? Math.max(base.w, base.h) : Math.min(base.w, base.h);
  const heightMm = isLandscape ? Math.min(base.w, base.h) : Math.max(base.w, base.h);

  return {
    widthMm: Math.round(widthMm * 10) / 10,
    heightMm: Math.round(heightMm * 10) / 10,
    label: base.label,
  };
}

export function computePhysicalCardSizeMm(
  cardOrientation: CardOrientation,
  scalePercent: number
): { widthMm: number; heightMm: number } {
  const clampedScale = Math.max(60, Math.min(150, scalePercent)) / 100;
  // Standard ISO/IEC 7810 ID-1 (CR-80): 85.60 × 53.98 mm
  const baseW = cardOrientation === 'landscape' ? 85.6 : 53.98;
  const baseH = cardOrientation === 'landscape' ? 53.98 : 85.6;
  return {
    widthMm: Math.round(baseW * clampedScale * 10) / 10,
    heightMm: Math.round(baseH * clampedScale * 10) / 10,
  };
}

export function computePrintSheetLayout(
  cardOrientation: CardOrientation,
  printSettings: PrintSettings
): {
  paperWidthMm: number;
  paperHeightMm: number;
  cardWidthMm: number;
  cardHeightMm: number;
  effectiveColumns: number;
  rowsPerPage: number;
  cardsPerPage: number;
} {
  const paper = getPaperDimensionsMm(
    printSettings.paperSize,
    printSettings.paperOrientation,
    printSettings.customWidthMm,
    printSettings.customHeightMm
  );
  const card = computePhysicalCardSizeMm(cardOrientation, printSettings.scalePercent);

  if (printSettings.paperSize === 'CR80') {
    return {
      paperWidthMm: card.widthMm,
      paperHeightMm: card.heightMm,
      cardWidthMm: card.widthMm,
      cardHeightMm: card.heightMm,
      effectiveColumns: 1,
      rowsPerPage: 1,
      cardsPerPage: 1,
    };
  }

  const usableW = Math.max(20, paper.widthMm - printSettings.marginMm * 2);
  const usableH = Math.max(20, paper.heightMm - printSettings.marginMm * 2);
  const maxColsFit = Math.max(
    1,
    Math.floor((usableW + printSettings.gapMm) / (card.widthMm + printSettings.gapMm))
  );
  const effectiveColumns = Math.max(1, Math.min(printSettings.columns, maxColsFit));
  const rowsPerPage = Math.max(
    1,
    Math.floor((usableH + printSettings.gapMm) / (card.heightMm + printSettings.gapMm))
  );

  return {
    paperWidthMm: paper.widthMm,
    paperHeightMm: paper.heightMm,
    cardWidthMm: card.widthMm,
    cardHeightMm: card.heightMm,
    effectiveColumns,
    rowsPerPage,
    cardsPerPage: effectiveColumns * rowsPerPage,
  };
}

export function validateBackupJson(raw: unknown): {
  valid: boolean;
  error?: string;
  state?: SipasState;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Format JSON tidak valid (bukan objek).' };
  }
  const candidate = raw as Partial<SipasState>;
  const requiredArrays: (keyof SipasState)[] = [
    'pengguna',
    'kelas',
    'siswa',
    'absensi',
    'pengaturanJam',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(candidate[key])) {
      return { valid: false, error: `Kolom wajib "${String(key)}" hilang atau bukan array.` };
    }
  }
  if (!candidate.pengaturan || typeof candidate.pengaturan.namaSekolah !== 'string') {
    return { valid: false, error: 'Objek "pengaturan" sekolah tidak lengkap.' };
  }
  return { valid: true, state: candidate as SipasState };
}

export function validateSiswaPayload(input: {
  nisn: string;
  namaSiswa: string;
  idKelas: string;
  kodeQr: string;
  noWaOrtu: string;
}): string | null {
  if (!/^[0-9]{4,20}$/.test(input.nisn.trim())) {
    return 'NISN harus berupa 4–20 digit angka.';
  }
  if (input.namaSiswa.trim().length < 2 || input.namaSiswa.trim().length > 120) {
    return 'Nama siswa harus 2–120 karakter.';
  }
  if (!input.idKelas.trim()) {
    return 'Kelas wajib dipilih.';
  }
  if (!/^[a-zA-Z0-9_\-]{3,64}$/.test(input.kodeQr.trim())) {
    return 'Kode QR hanya boleh huruf, angka, "_" atau "-" (3–64 karakter).';
  }
  if (input.noWaOrtu.trim().length < 8 || input.noWaOrtu.trim().length > 20) {
    return 'Nomor WhatsApp orang tua harus 8–20 karakter.';
  }
  return null;
}

export interface LaporanRow {
  siswa: Siswa;
  namaKelas: string;
  status: string;
  jamMasuk: string;
  jamPulang: string;
  metode: string;
  keterangan: string;
}

export function filterLaporanRows(params: {
  siswaList: Siswa[];
  kelasList: Kelas[];
  absensiList: AbsensiRecord[];
  filterKelas: string;
  filterTanggal: string;
  filterMetode: string;
  filterStatus: string;
}): LaporanRow[] {
  return params.siswaList
    .filter((s) => params.filterKelas === 'all' || s.idKelas === params.filterKelas)
    .map((s) => {
      const kelas = params.kelasList.find((k) => k.id === s.idKelas);
      const abs = params.absensiList.find(
        (a) => a.idSiswa === s.id && a.tanggal === params.filterTanggal
      );
      return {
        siswa: s,
        namaKelas: kelas?.namaKelas ?? '-',
        status: abs?.status ?? 'Belum Absen',
        jamMasuk: abs?.jamMasuk ?? '-',
        jamPulang: abs?.jamPulang ?? '-',
        metode: abs?.metodeAbsen ?? 'Belum Absen',
        keterangan: abs?.keterangan ?? '-',
      };
    })
    .filter((row) => {
      if (params.filterMetode !== 'all' && row.metode !== params.filterMetode) {
        return false;
      }
      if (params.filterStatus !== 'all' && row.status !== params.filterStatus) {
        return false;
      }
      return true;
    });
}

export const DEFAULT_DASHBOARD_BANNER_URL =
  '/assets/aistudio/ChatGPT_Image_29_Sep_2026__19.00.38_558dc782.png';

export function getBannerMediaList(
  pengaturan: Pick<PengaturanSekolah, 'dashboardBannerMedia' | 'dashboardBannerUrl'>
): BannerMediaItem[] {
  if (pengaturan.dashboardBannerMedia && pengaturan.dashboardBannerMedia.length > 0) {
    const readyItems = pengaturan.dashboardBannerMedia.filter(
      (m) => Boolean(m.url) && !m.url.startsWith('idb://')
    );
    if (readyItems.length > 0) {
      return readyItems;
    }
  }
  if (pengaturan.dashboardBannerUrl && !pengaturan.dashboardBannerUrl.startsWith('idb://')) {
    return [
      {
        id: 'banner-legacy',
        type: 'image',
        url: pengaturan.dashboardBannerUrl,
        name: 'Banner Sekolah',
      },
    ];
  }
  return [
    {
      id: 'banner-default',
      type: 'image',
      url: DEFAULT_DASHBOARD_BANNER_URL,
      name: 'Banner Default SIPAS',
    },
  ];
}

export function serializeSipasStateForStorage(state: SipasState): SipasState {
  const media = state.pengaturan.dashboardBannerMedia;
  if (!media || media.length === 0) return state;

  const serializedMedia = media.map((item) =>
    item.storageKey
      ? {
          ...item,
          url: `idb://${item.storageKey}`,
        }
      : item
  );

  return {
    ...state,
    pengaturan: {
      ...state.pengaturan,
      dashboardBannerMedia: serializedMedia,
      dashboardBannerUrl:
        state.pengaturan.dashboardBannerUrl?.startsWith('blob:')
          ? undefined
          : state.pengaturan.dashboardBannerUrl,
    },
  };
}

export interface ClassStudentGroup {
  kelasId: string;
  namaKelas: string;
  tingkat: string;
  students: Siswa[];
}

export function groupStudentsByClass(
  siswaList: Siswa[],
  kelasList: Kelas[]
): ClassStudentGroup[] {
  const groups: ClassStudentGroup[] = [];
  const assignedIds = new Set<string>();

  for (const kelas of kelasList) {
    const members = siswaList.filter((s) => s.idKelas === kelas.id);
    members.forEach((m) => assignedIds.add(m.id));
    if (members.length > 0) {
      groups.push({
        kelasId: kelas.id,
        namaKelas: kelas.namaKelas,
        tingkat: kelas.tingkat,
        students: members,
      });
    }
  }

  const unassigned = siswaList.filter((s) => !assignedIds.has(s.id));
  if (unassigned.length > 0) {
    groups.push({
      kelasId: 'unassigned',
      namaKelas: 'Lainnya',
      tingkat: '-',
      students: unassigned,
    });
  }

  return groups;
}

export function computeCardQrSizePx(
  qrSizePercent = 140,
  orientation: CardOrientation = 'landscape',
  previewScale = 1
): number {
  const clamped = Math.max(80, Math.min(165, qrSizePercent));
  const basePx = orientation === 'portrait' ? 56 : 60;
  return Math.round(basePx * (clamped / 100) * previewScale);
}

export interface ResolvedCardPhotoConfig {
  photoDisplayMode: CardPhotoDisplayMode;
  photoCutoutTolerance: number;
  photoScalePercent: number;
  photoOffsetX: number;
  photoOffsetY: number;
  photoBrightness: number;
  photoContrast: number;
  qrRaisePx: number;
}

export function resolveCardPhotoConfig(
  design?: Partial<CardDesignSettings>
): ResolvedCardPhotoConfig {
  const clamp = (val: number | undefined, fallback: number, min: number, max: number) => {
    const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.max(min, Math.min(max, num));
  };
  return {
    photoDisplayMode: design?.photoDisplayMode === 'original' ? 'original' : 'cutout',
    photoCutoutTolerance: clamp(design?.photoCutoutTolerance, 24, 8, 55),
    photoScalePercent: clamp(design?.photoScalePercent, 112, 80, 150),
    photoOffsetX: clamp(design?.photoOffsetX, 0, -25, 25),
    photoOffsetY: clamp(design?.photoOffsetY, 0, -25, 25),
    photoBrightness: clamp(design?.photoBrightness, 105, 80, 135),
    photoContrast: clamp(design?.photoContrast, 112, 85, 145),
    qrRaisePx: clamp(design?.qrRaisePx, 10, 0, 16),
  };
}

export function buildCardPhotoImageStyle(config: ResolvedCardPhotoConfig): {
  filter: string;
  transform: string;
} {
  const scale = (config.photoScalePercent / 100).toFixed(2);
  return {
    filter: `brightness(${config.photoBrightness}%) contrast(${config.photoContrast}%)`,
    transform: `translate(${config.photoOffsetX}px, ${config.photoOffsetY}px) scale(${scale})`,
  };
}

export type CardPrintMode = 'single' | 'kelas' | 'manual';

export function resolveStudentsForCardPrint(params: {
  mode: CardPrintMode;
  siswaList: Siswa[];
  selectedStudentId: string;
  selectedKelasId: string;
  manualIds: string[];
}): Siswa[] {
  if (params.mode === 'single') {
    const target =
      params.siswaList.find((s) => s.id === params.selectedStudentId) ?? params.siswaList[0];
    return target ? [target] : [];
  }
  if (params.mode === 'kelas') {
    if (!params.selectedKelasId) return [];
    return params.siswaList.filter((s) => s.idKelas === params.selectedKelasId);
  }
  const idSet = new Set(params.manualIds);
  return params.siswaList.filter((s) => idSet.has(s.id));
}

export function deleteKelasFromState(state: SipasState, kelasId: string): SipasState {
  return {
    ...state,
    kelas: state.kelas.filter((k) => k.id !== kelasId),
    siswa: state.siswa.map((s) => (s.idKelas === kelasId ? { ...s, idKelas: '' } : s)),
  };
}

export function deleteGuruFromState(state: SipasState, guruId: string): SipasState {
  return {
    ...state,
    guru: state.guru.filter((g) => g.id !== guruId),
    kelas: state.kelas.map((k) =>
      k.idWaliKelas === guruId ? { ...k, idWaliKelas: '' } : k
    ),
  };
}

export function deleteTahunAjaranFromState(
  state: SipasState,
  taId: string
): { ok: boolean; error?: string; nextState?: SipasState } {
  const target = state.tahunAjaran.find((t) => t.id === taId);
  if (!target) {
    return { ok: false, error: 'Tahun ajaran tidak ditemukan.' };
  }
  if (state.tahunAjaran.length <= 1) {
    return { ok: false, error: 'Minimal harus terdapat satu tahun ajaran.' };
  }
  if (target.isActive) {
    return {
      ok: false,
      error: 'Aktifkan tahun ajaran lain terlebih dahulu sebelum menghapus tahun ajaran yang sedang aktif.',
    };
  }
  return {
    ok: true,
    nextState: {
      ...state,
      tahunAjaran: state.tahunAjaran.filter((t) => t.id !== taId),
    },
  };
}

export function filterJadwalByKelas(
  jadwalList: JadwalPelajaran[],
  kelasId: string
): JadwalPelajaran[] {
  if (!kelasId || kelasId === 'all') return jadwalList;
  return jadwalList.filter((j) => j.idKelas === kelasId);
}

export function filterPengumumanByKelas(
  pengumumanList: Pengumuman[],
  kelasId: string
): Pengumuman[] {
  if (!kelasId || kelasId === 'all') return pengumumanList;
  return pengumumanList.filter(
    (p) => !p.idKelas || p.idKelas === 'all' || p.idKelas === kelasId
  );
}

export function filterObrolanOrangTua(params: {
  messages: ObrolanOrangTua[];
  scope: 'kelas' | 'siswa';
  kelasId: string;
  siswaId: string;
}): ObrolanOrangTua[] {
  if (params.scope === 'kelas') {
    if (!params.kelasId || params.kelasId === 'all') {
      return params.messages.filter((m) => !m.idSiswa);
    }
    return params.messages.filter((m) => !m.idSiswa && m.idKelas === params.kelasId);
  }
  if (!params.siswaId) return [];
  return params.messages.filter((m) => m.idSiswa === params.siswaId);
}

export interface CardPrintItem {
  student: Siswa;
  side: 'front' | 'back';
  key: string;
}

export function buildCardPrintItems(
  students: Siswa[],
  printSides: CardPrintSideMode = 'both'
): CardPrintItem[] {
  const items: CardPrintItem[] = [];
  for (const student of students) {
    if (printSides === 'front' || printSides === 'both') {
      items.push({ student, side: 'front', key: `${student.id}-front` });
    }
    if (printSides === 'back' || printSides === 'both') {
      items.push({ student, side: 'back', key: `${student.id}-back` });
    }
  }
  return items;
}


