import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
  formatAbsensiWaMessage,
  formatIzinWaMessage,
  formatNilaiTugasWaMessage,
  formatObrolanWaMessage,
  formatPengumumanWaMessage,
  formatTugasSubmitWaMessage,
  getSafeWhatsAppGroupUrl,
  isValidWhatsAppGroupUrl,
  normalizeWhatsAppNumber,
} from './whatsapp.ts';

test('normalizeWhatsAppNumber converts local Indonesian formats and rejects invalid values', () => {
  assert.equal(normalizeWhatsAppNumber('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('81234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('006281234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppNumber('12345'), '');
  assert.equal(normalizeWhatsAppNumber(''), '');
  assert.equal(normalizeWhatsAppNumber(undefined), '');
});

test('isValidWhatsAppGroupUrl only permits https://chat.whatsapp.com invite links', () => {
  assert.equal(isValidWhatsAppGroupUrl(''), true);
  assert.equal(isValidWhatsAppGroupUrl('https://chat.whatsapp.com/AbCdEf12345'), true);
  assert.equal(getSafeWhatsAppGroupUrl('https://chat.whatsapp.com/AbCdEf12345'), 'https://chat.whatsapp.com/AbCdEf12345');
  assert.equal(isValidWhatsAppGroupUrl('http://chat.whatsapp.com/AbCdEf12345'), false);
  assert.equal(isValidWhatsAppGroupUrl('javascript:alert(1)'), false);
  assert.equal(isValidWhatsAppGroupUrl('https://example.com/invite'), false);
  assert.equal(getSafeWhatsAppGroupUrl('javascript:alert(1)'), null);
});

test('buildWhatsAppUrl and buildWhatsAppShareUrl encode messages cleanly', () => {
  const direct = buildWhatsAppUrl('081234567890', 'Halo Bapak/Ibu!');
  assert.equal(direct, 'https://wa.me/6281234567890?text=Halo%20Bapak%2FIbu!');

  const noMsg = buildWhatsAppUrl('081234567890');
  assert.equal(noMsg, 'https://wa.me/6281234567890');

  assert.equal(buildWhatsAppUrl('invalid', 'Halo'), null);

  const share = buildWhatsAppShareUrl('Pengumuman PAS');
  assert.equal(share, 'https://api.whatsapp.com/send?text=Pengumuman%20PAS');
});

test('WhatsApp message formatters include key Indonesian context fields', () => {
  const absMsg = formatAbsensiWaMessage({
    schoolName: 'MI Cemara Jaya',
    siswaNama: 'Ahmad Rizki',
    status: 'Hadir',
    tanggal: '2026-12-01',
    jam: '06:58',
  });
  assert.match(absMsg, /MI Cemara Jaya/);
  assert.match(absMsg, /Ahmad Rizki/);
  assert.match(absMsg, /Hadir/);
  assert.match(absMsg, /06:58 WIB/);

  const izinPending = formatIzinWaMessage({
    schoolName: 'MI Cemara Jaya',
    siswaNama: 'Aisyah Putri',
    kelasNama: 'VI B',
    jenis: 'Sakit',
    tanggal: '2026-12-01',
    alasan: 'Demam',
  });
  assert.match(izinPending, /Pengajuan Surat Sakit/);
  assert.match(izinPending, /VI B/);

  const izinApproved = formatIzinWaMessage({
    schoolName: 'MI Cemara Jaya',
    siswaNama: 'Aisyah Putri',
    kelasNama: 'VI B',
    jenis: 'Sakit',
    tanggal: '2026-12-01',
    alasan: 'Demam',
    statusVerifikasi: 'Disetujui',
  });
  assert.match(izinApproved, /Disetujui/);

  const tugasMsg = formatTugasSubmitWaMessage({
    schoolName: 'MI Cemara Jaya',
    kelasNama: 'VI A',
    mapel: 'Matematika',
    judul: 'Latihan Pecahan',
    tenggat: '2026-12-04',
    siswaNama: 'Ahmad Rizki',
    catatan: 'Sudah selesai',
  });
  assert.match(tugasMsg, /Pengumpulan Tugas/);
  assert.match(tugasMsg, /Latihan Pecahan/);

  const nilaiMsg = formatNilaiTugasWaMessage({
    schoolName: 'MI Cemara Jaya',
    siswaNama: 'Ahmad Rizki',
    judul: 'Latihan Pecahan',
    status: 'Dinilai',
    nilai: 92,
    catatan: 'Bagus',
  });
  assert.match(nilaiMsg, /92/);

  const annMsg = formatPengumumanWaMessage({
    schoolName: 'MI Cemara Jaya',
    targetLabel: 'Kelas VI A',
    judul: 'Try Out',
    isi: 'Hadir lebih awal',
    penulis: 'Bu Ratna',
    tanggal: '2026-12-01',
  });
  assert.match(annMsg, /Try Out/);
  assert.match(annMsg, /Bu Ratna/);

  const chatMsg = formatObrolanWaMessage({
    schoolName: 'MI Cemara Jaya',
    scopeLabel: 'Percakapan Ahmad Rizki',
    pengirim: 'Bu Ratna',
    pesan: 'Terima kasih',
  });
  assert.match(chatMsg, /Terima kasih/);
});
