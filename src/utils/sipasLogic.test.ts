import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoMarkAlpaForDate,
  buildCardPhotoImageStyle,
  buildCardPrintItems,
  calculateHaversineDistanceMeters,
  computeAttendanceMetrics,
  computeCardQrSizePx,
  computePhysicalCardSizeMm,
  computePrintSheetLayout,
  DEFAULT_DASHBOARD_BANNER_URL,
  deleteGuruFromState,
  deleteKelasFromState,
  deleteTahunAjaranFromState,
  evaluateAttendanceStatus,
  filterJadwalByKelas,
  filterLaporanRows,
  filterObrolanOrangTua,
  filterPengumumanByKelas,
  getBannerMediaList,
  groupStudentsByClass,
  isWithinGeofence,
  processQrScan,
  resolveCardPhotoConfig,
  resolveStudentsForCardPrint,
  serializeSipasStateForStorage,
  validateBackupJson,
  validateSiswaPayload,
} from './sipasLogic';
import { createInitialSipasState } from '../data/seedData';
import type { AbsensiRecord, Kelas, PengaturanJam, PermintaanCuti, Siswa } from '../types/sipas';

const sampleSchedule: PengaturanJam[] = [
  { id: 'jam-1', hari: 'Senin', jamMasukMaksimal: '07:15', jamPulangMinimal: '13:30', isLibur: false },
  { id: 'jam-7', hari: 'Minggu', jamMasukMaksimal: '07:15', jamPulangMinimal: '12:00', isLibur: true },
];

const sampleStudents: Siswa[] = [
  {
    id: 's1',
    idUser: 'u-s1',
    idKelas: 'k1',
    nisn: '0062345678',
    namaSiswa: 'Ahmad Rizki',
    jenisKelamin: 'L',
    kodeQr: 'QR-SIPAS-001',
    noWaOrtu: '6281234567890',
  },
  {
    id: 's2',
    idUser: 'u-s2',
    idKelas: 'k1',
    nisn: '0062345679',
    namaSiswa: 'Siti Nurhaliza',
    jenisKelamin: 'P',
    kodeQr: 'QR-SIPAS-002',
    noWaOrtu: '6281234567891',
  },
];

test('evaluateAttendanceStatus returns Hadir before or at jamMasukMaksimal', () => {
  assert.equal(evaluateAttendanceStatus('07:05', sampleSchedule[0]), 'Hadir');
  assert.equal(evaluateAttendanceStatus('07:15', sampleSchedule[0]), 'Hadir');
});

test('evaluateAttendanceStatus returns Terlambat after jamMasukMaksimal', () => {
  assert.equal(evaluateAttendanceStatus('07:16', sampleSchedule[0]), 'Terlambat');
  assert.equal(evaluateAttendanceStatus('08:05', sampleSchedule[0]), 'Terlambat');
});

test('evaluateAttendanceStatus returns Libur when isLibur is true', () => {
  assert.equal(evaluateAttendanceStatus('07:00', sampleSchedule[1]), 'Libur');
});

test('geofence Haversine distance evaluates inside and outside radius accurately', () => {
  const samePoint = calculateHaversineDistanceMeters(-6.2, 106.8, -6.2, 106.8);
  assert.equal(samePoint, 0);

  const insideCheck = isWithinGeofence(-6.2005, 106.8005, -6.2, 106.8, 150);
  assert.equal(insideCheck.inside, true);
  assert.ok(insideCheck.distanceMeters < 150);

  const outsideCheck = isWithinGeofence(-6.21, 106.81, -6.2, 106.8, 150);
  assert.equal(outsideCheck.inside, false);
  assert.ok(outsideCheck.distanceMeters > 1000);
});

test('processQrScan records checkin + WhatsApp notification and handles checkout on second scan', () => {
  // 2026-11-30 is Monday (Senin)
  const firstScan = processQrScan({
    kodeQr: 'QR-SIPAS-001',
    tanggal: '2026-11-30',
    waktuHHmm: '07:05',
    metode: 'QR',
    siswaList: sampleStudents,
    absensiList: [],
    pengaturanJam: sampleSchedule,
    activeTaId: 'ta-1',
    schoolName: 'MI Cemara Jaya',
  });

  assert.equal(firstScan.ok, true);
  assert.equal(firstScan.action, 'checkin');
  assert.equal(firstScan.record?.status, 'Hadir');
  assert.equal(firstScan.notification?.kanal, 'WhatsApp');
  assert.equal(firstScan.notification?.tujuanWa, '6281234567890');

  const secondScan = processQrScan({
    kodeQr: 'QR-SIPAS-001',
    tanggal: '2026-11-30',
    waktuHHmm: '13:45',
    metode: 'QR',
    siswaList: sampleStudents,
    absensiList: firstScan.record ? [firstScan.record] : [],
    pengaturanJam: sampleSchedule,
    activeTaId: 'ta-1',
    schoolName: 'MI Cemara Jaya',
  });

  assert.equal(secondScan.ok, true);
  assert.equal(secondScan.action, 'checkout');
  assert.equal(secondScan.record?.jamPulang, '13:45');
});

test('autoMarkAlpaForDate marks absent students Alpa and respects approved leave', () => {
  const existingAbsensi: AbsensiRecord[] = [];
  const leaveRequests: PermintaanCuti[] = [
    {
      id: 'c1',
      idSiswa: 's2',
      tanggal: '2026-11-30',
      jenis: 'Sakit',
      alasan: 'Demam tinggi',
      statusVerifikasi: 'Disetujui',
    },
  ];

  const generated = autoMarkAlpaForDate({
    tanggal: '2026-11-30',
    siswaList: sampleStudents,
    absensiList: existingAbsensi,
    permintaanCuti: leaveRequests,
    activeTaId: 'ta-1',
  });

  assert.equal(generated.length, 2);
  assert.equal(generated.find((r) => r.idSiswa === 's1')?.status, 'Alpa');
  assert.equal(generated.find((r) => r.idSiswa === 's2')?.status, 'Sakit');
});

test('computeAttendanceMetrics summarizes counts and percentage accurately', () => {
  const absensi: AbsensiRecord[] = [
    { id: 'a1', idSiswa: 's1', idTa: 'ta-1', tanggal: '2026-11-30', status: 'Hadir', metodeAbsen: 'QR' },
    { id: 'a2', idSiswa: 's2', idTa: 'ta-1', tanggal: '2026-11-30', status: 'Izin', metodeAbsen: 'Manual' },
  ];
  const metrics = computeAttendanceMetrics(sampleStudents, absensi, '2026-11-30');
  assert.equal(metrics.totalSiswa, 2);
  assert.equal(metrics.hadir, 1);
  assert.equal(metrics.izin, 1);
  assert.equal(metrics.persentaseHadir, 50);
});

test('computePhysicalCardSizeMm and computePrintSheetLayout honor CR-80 scale and A4 grid', () => {
  const normalCard = computePhysicalCardSizeMm('landscape', 100);
  assert.equal(normalCard.widthMm, 85.6);
  assert.equal(normalCard.heightMm, 54);

  const largeCard = computePhysicalCardSizeMm('landscape', 135);
  assert.equal(largeCard.widthMm, 115.6);

  const layout = computePrintSheetLayout('landscape', {
    paperSize: 'A4',
    customWidthMm: 210,
    customHeightMm: 297,
    paperOrientation: 'portrait',
    columns: 2,
    marginMm: 10,
    gapMm: 6,
    scalePercent: 100,
  });
  assert.equal(layout.effectiveColumns, 2);
  assert.equal(layout.rowsPerPage, 4);
  assert.equal(layout.cardsPerPage, 8);
});

test('validateSiswaPayload and validateBackupJson reject malformed payloads', () => {
  assert.ok(
    validateSiswaPayload({
      nisn: 'abc',
      namaSiswa: 'Rizki',
      idKelas: 'k1',
      kodeQr: 'QR-01',
      noWaOrtu: '6281234567',
    }) !== null
  );
  assert.equal(
    validateSiswaPayload({
      nisn: '0062345678',
      namaSiswa: 'Ahmad Rizki',
      idKelas: 'k1',
      kodeQr: 'QR-01',
      noWaOrtu: '628123456789',
    }),
    null
  );
  assert.equal(validateBackupJson({ foo: 'bar' }).valid, false);
});

test('filterLaporanRows filters accurately by kelas, metode, and status', () => {
  const kelasList: Kelas[] = [
    { id: 'k1', namaKelas: 'VI A', tingkat: '6', idWaliKelas: 'g1' },
    { id: 'k2', namaKelas: 'VI B', tingkat: '6', idWaliKelas: 'g2' },
  ];
  const siswaMulti: Siswa[] = [
    ...sampleStudents,
    {
      id: 's3',
      idUser: 'u-s3',
      idKelas: 'k2',
      nisn: '0062345680',
      namaSiswa: 'Budi Pratama',
      jenisKelamin: 'L',
      kodeQr: 'QR-SIPAS-003',
      noWaOrtu: '6281234567892',
    },
  ];
  const absensiList: AbsensiRecord[] = [
    { id: 'a1', idSiswa: 's1', idTa: 'ta-1', tanggal: '2026-12-01', status: 'Hadir', metodeAbsen: 'QR' },
    { id: 'a2', idSiswa: 's2', idTa: 'ta-1', tanggal: '2026-12-01', status: 'Sakit', metodeAbsen: 'Manual' },
    { id: 'a3', idSiswa: 's3', idTa: 'ta-1', tanggal: '2026-12-01', status: 'Terlambat', metodeAbsen: 'GPS' },
  ];

  const byKelas = filterLaporanRows({
    siswaList: siswaMulti,
    kelasList,
    absensiList,
    filterKelas: 'k2',
    filterTanggal: '2026-12-01',
    filterMetode: 'all',
    filterStatus: 'all',
  });
  assert.equal(byKelas.length, 1);
  assert.equal(byKelas[0].siswa.id, 's3');

  const byMetode = filterLaporanRows({
    siswaList: siswaMulti,
    kelasList,
    absensiList,
    filterKelas: 'all',
    filterTanggal: '2026-12-01',
    filterMetode: 'Manual',
    filterStatus: 'all',
  });
  assert.equal(byMetode.length, 1);
  assert.equal(byMetode[0].siswa.id, 's2');

  const byStatus = filterLaporanRows({
    siswaList: siswaMulti,
    kelasList,
    absensiList,
    filterKelas: 'all',
    filterTanggal: '2026-12-01',
    filterMetode: 'all',
    filterStatus: 'Terlambat',
  });
  assert.equal(byStatus.length, 1);
  assert.equal(byStatus[0].metode, 'GPS');
});

test('getBannerMediaList resolves multi-media, legacy url, and default banner accurately', () => {
  const defaultList = getBannerMediaList({});
  assert.equal(defaultList.length, 1);
  assert.equal(defaultList[0].url, DEFAULT_DASHBOARD_BANNER_URL);

  const legacyList = getBannerMediaList({ dashboardBannerUrl: 'data:image/jpeg;base64,abc' });
  assert.equal(legacyList.length, 1);
  assert.equal(legacyList[0].type, 'image');

  const multiList = getBannerMediaList({
    dashboardBannerUrl: 'data:image/jpeg;base64,old',
    dashboardBannerMedia: [
      { id: 'm1', type: 'image', url: 'data:image/png;base64,1' },
      { id: 'm2', type: 'video', url: 'blob:http://localhost/video' },
    ],
  });
  assert.equal(multiList.length, 2);
  assert.equal(multiList[1].type, 'video');
  const manyMedia = Array.from({ length: 14 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    type: (idx % 4 === 0 ? 'video' : 'image') as 'image' | 'video',
    url: `blob:http://localhost/media-${idx + 1}`,
    storageKey: `key-${idx + 1}`,
  }));
  const largeList = getBannerMediaList({ dashboardBannerMedia: manyMedia });
  assert.equal(largeList.length, 14);
  assert.equal(largeList.filter((m) => m.type === 'video').length, 4);

  const unresolvedOnly = getBannerMediaList({
    dashboardBannerMedia: [{ id: 'm-idb', type: 'image', url: 'idb://key-1', storageKey: 'key-1' }],
  });
  assert.equal(unresolvedOnly[0].url, DEFAULT_DASHBOARD_BANNER_URL);
});

test('serializeSipasStateForStorage compacts storageKey banner items to idb:// references and preserves appLogoUrl', () => {
  const baseState = createInitialSipasState();
  baseState.pengaturan.appLogoUrl = 'data:image/png;base64,logo123';
  baseState.pengaturan.dashboardBannerMedia = Array.from({ length: 12 }, (_, idx) => ({
    id: `b-${idx}`,
    type: idx % 3 === 0 ? 'video' : 'image',
    url: `blob:http://localhost/${idx}`,
    storageKey: `b-${idx}`,
  }));

  const serialized = serializeSipasStateForStorage(baseState);
  assert.equal(serialized.pengaturan.dashboardBannerMedia?.length, 12);
  assert.equal(serialized.pengaturan.dashboardBannerMedia?.[0].url, 'idb://b-0');
  assert.equal(serialized.pengaturan.dashboardBannerMedia?.[11].url, 'idb://b-11');
  assert.equal(serialized.pengaturan.appLogoUrl, 'data:image/png;base64,logo123');
  assert.equal(validateBackupJson(serialized).state?.pengaturan.appLogoUrl, 'data:image/png;base64,logo123');
});

test('groupStudentsByClass groups students by class and handles unassigned students', () => {
  const kelasList: Kelas[] = [
    { id: 'k1', namaKelas: 'VI A', tingkat: '6', idWaliKelas: 'g1' },
    { id: 'k2', namaKelas: 'VI B', tingkat: '6', idWaliKelas: 'g2' },
  ];
  const siswaMulti: Siswa[] = [
    ...sampleStudents,
    {
      id: 's3',
      idUser: 'u-s3',
      idKelas: 'k2',
      nisn: '0062345680',
      namaSiswa: 'Budi Pratama',
      jenisKelamin: 'L',
      kodeQr: 'QR-SIPAS-003',
      noWaOrtu: '6281234567892',
    },
    {
      id: 's4',
      idUser: 'u-s4',
      idKelas: 'k-missing',
      nisn: '0062345681',
      namaSiswa: 'Citra Lestari',
      jenisKelamin: 'P',
      kodeQr: 'QR-SIPAS-004',
      noWaOrtu: '6281234567893',
    },
  ];

  const groups = groupStudentsByClass(siswaMulti, kelasList);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].namaKelas, 'VI A');
  assert.equal(groups[0].students.length, 2);
  assert.equal(groups[1].namaKelas, 'VI B');
  assert.equal(groups[1].students.length, 1);
  assert.equal(groups[2].namaKelas, 'Lainnya');
  assert.equal(groups[2].students[0].id, 's4');
});

test('computeCardQrSizePx scales QR dimensions proportionally within safe bounds', () => {
  const normal = computeCardQrSizePx(100, 'landscape', 1);
  const enlarged = computeCardQrSizePx(150, 'landscape', 1);
  const clampedHigh = computeCardQrSizePx(300, 'landscape', 1);
  assert.ok(enlarged > normal);
  assert.equal(clampedHigh, computeCardQrSizePx(165, 'landscape', 1));
});

test('resolveStudentsForCardPrint selects single, kelas, or manual students accurately', () => {
  const initial = createInitialSipasState();
  const singleRes = resolveStudentsForCardPrint({
    mode: 'single',
    siswaList: initial.siswa,
    selectedStudentId: initial.siswa[1].id,
    selectedKelasId: initial.kelas[0].id,
    manualIds: [],
  });
  assert.equal(singleRes.length, 1);
  assert.equal(singleRes[0].id, initial.siswa[1].id);

  const kelasId = initial.kelas[1].id;
  const kelasRes = resolveStudentsForCardPrint({
    mode: 'kelas',
    siswaList: initial.siswa,
    selectedStudentId: initial.siswa[0].id,
    selectedKelasId: kelasId,
    manualIds: [],
  });
  assert.equal(
    kelasRes.length,
    initial.siswa.filter((s) => s.idKelas === kelasId).length
  );
  assert.ok(kelasRes.every((s) => s.idKelas === kelasId));

  const manualRes = resolveStudentsForCardPrint({
    mode: 'manual',
    siswaList: initial.siswa,
    selectedStudentId: initial.siswa[0].id,
    selectedKelasId: kelasId,
    manualIds: [initial.siswa[0].id, initial.siswa[3].id],
  });
  assert.deepEqual(
    manualRes.map((s) => s.id),
    [initial.siswa[0].id, initial.siswa[3].id]
  );
});

test('deleteKelasFromState, deleteGuruFromState, and deleteTahunAjaranFromState preserve referential safety', () => {
  const initial = createInitialSipasState();
  const targetKelasId = initial.kelas[0].id;
  const afterDeleteKelas = deleteKelasFromState(initial, targetKelasId);
  assert.equal(afterDeleteKelas.kelas.some((k) => k.id === targetKelasId), false);
  assert.ok(
    afterDeleteKelas.siswa
      .filter((s) => initial.siswa.some((orig) => orig.id === s.id && orig.idKelas === targetKelasId))
      .every((s) => s.idKelas === '')
  );

  const targetGuruId = initial.guru[0].id;
  const afterDeleteGuru = deleteGuruFromState(initial, targetGuruId);
  assert.equal(afterDeleteGuru.guru.some((g) => g.id === targetGuruId), false);
  assert.ok(afterDeleteGuru.kelas.every((k) => k.idWaliKelas !== targetGuruId));

  const activeTa = initial.tahunAjaran.find((t) => t.isActive)!;
  const blockedActive = deleteTahunAjaranFromState(initial, activeTa.id);
  assert.equal(blockedActive.ok, false);

  const stateWithArchive = {
    ...initial,
    tahunAjaran: [
      ...initial.tahunAjaran,
      { id: 'ta-archive', tahun: '2025/2026', semester: 'Genap' as const, isActive: false },
    ],
  };
  const deletedArchive = deleteTahunAjaranFromState(stateWithArchive, 'ta-archive');
  assert.equal(deletedArchive.ok, true);
  assert.equal(deletedArchive.nextState?.tahunAjaran.some((t) => t.id === 'ta-archive'), false);
});

test('filterJadwalByKelas, filterPengumumanByKelas, and filterObrolanOrangTua filter per kelas accurately', () => {
  const initial = createInitialSipasState();
  const jadwalK2 = filterJadwalByKelas(initial.jadwal, 'k2');
  assert.ok(jadwalK2.length > 0);
  assert.ok(jadwalK2.every((j) => j.idKelas === 'k2'));

  const annK1 = filterPengumumanByKelas(initial.pengumuman, 'k1');
  assert.equal(annK1.length, 2); // 'all' + 'k1'
  const annK2 = filterPengumumanByKelas(initial.pengumuman, 'k2');
  assert.equal(annK2.length, 1); // only 'all', excludes 'k1'

  const chatKelasK1 = filterObrolanOrangTua({
    messages: initial.obrolanOrangTua,
    scope: 'kelas',
    kelasId: 'k1',
    siswaId: 's1',
  });
  assert.equal(chatKelasK1.length, 1);
  assert.equal(chatKelasK1[0].idKelas, 'k1');
  assert.equal(chatKelasK1[0].idSiswa, '');

  const chatSiswaS1 = filterObrolanOrangTua({
    messages: initial.obrolanOrangTua,
    scope: 'siswa',
    kelasId: 'k1',
    siswaId: 's1',
  });
  assert.equal(chatSiswaS1.length, 2);
  assert.ok(chatSiswaS1.every((m) => m.idSiswa === 's1'));
});

test('buildCardPrintItems emits front, back, or paired front+back items in deterministic order', () => {
  const twoStudents = sampleStudents.slice(0, 2);
  const bothItems = buildCardPrintItems(twoStudents, 'both');
  assert.equal(bothItems.length, 4);
  assert.deepEqual(
    bothItems.map((i) => `${i.student.id}:${i.side}`),
    ['s1:front', 's1:back', 's2:front', 's2:back']
  );

  const frontOnly = buildCardPrintItems(twoStudents, 'front');
  assert.deepEqual(
    frontOnly.map((i) => `${i.student.id}:${i.side}`),
    ['s1:front', 's2:front']
  );

  const backOnly = buildCardPrintItems(twoStudents, 'back');
  assert.deepEqual(
    backOnly.map((i) => `${i.student.id}:${i.side}`),
    ['s1:back', 's2:back']
  );
});

test('resolveCardPhotoConfig and buildCardPhotoImageStyle clamp values and produce valid CSS transforms', () => {
  const defaults = resolveCardPhotoConfig(undefined);
  assert.equal(defaults.photoDisplayMode, 'cutout');
  assert.equal(defaults.photoScalePercent, 112);
  assert.equal(defaults.photoBrightness, 105);
  assert.equal(defaults.photoContrast, 112);
  assert.equal(defaults.qrRaisePx, 10);

  const clamped = resolveCardPhotoConfig({
    photoDisplayMode: 'original',
    photoCutoutTolerance: 99,
    photoScalePercent: 200,
    photoOffsetX: -50,
    photoOffsetY: 40,
    photoBrightness: 200,
    photoContrast: 40,
    qrRaisePx: 90,
  });
  assert.equal(clamped.photoDisplayMode, 'original');
  assert.equal(clamped.photoCutoutTolerance, 55);
  assert.equal(clamped.photoScalePercent, 150);
  assert.equal(clamped.photoOffsetX, -25);
  assert.equal(clamped.photoOffsetY, 25);
  assert.equal(clamped.photoBrightness, 135);
  assert.equal(clamped.photoContrast, 85);
  assert.equal(clamped.qrRaisePx, 16);

  const style = buildCardPhotoImageStyle(clamped);
  assert.equal(style.filter, 'brightness(135%) contrast(85%)');
  assert.equal(style.transform, 'translate(-25px, 25px) scale(1.50)');
});




