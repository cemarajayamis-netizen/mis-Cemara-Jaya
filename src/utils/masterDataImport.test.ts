import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSipasState } from '../data/seedData.ts';
import {
  applyGuruImport,
  applyKelasImport,
  applySiswaImport,
  applyTahunAjaranImport,
  detectDelimiter,
  exportMasterEntityCsv,
  getMasterTemplateCsv,
  parseDelimitedRecords,
  parseGuruImport,
  parseKelasImport,
  parseSiswaImport,
  parseTahunAjaranImport,
} from './masterDataImport.ts';

test('detectDelimiter and parseDelimitedRecords support comma, semicolon, tab, quotes, and JSON', () => {
  assert.equal(detectDelimiter('nisn;nama_siswa;kelas\n1;Budi;VI A'), ';');
  assert.equal(detectDelimiter('nisn\tnama_siswa\tkelas\n1\tBudi\tVI A'), '\t');
  assert.equal(detectDelimiter('nisn,nama_siswa,kelas\n1,Budi,VI A'), ',');

  const semi = parseDelimitedRecords('\uFEFFNISN;Nama Siswa;Alamat\r\n001;"Siti, A.";"Jl. Melati; No. 2"');
  assert.equal(semi.length, 1);
  assert.equal(semi[0].nisn, '001');
  assert.equal(semi[0].nama_siswa, 'Siti, A.');
  assert.equal(semi[0].alamat, 'Jl. Melati; No. 2');

  const json = parseDelimitedRecords(JSON.stringify([{ nisn: '002', namaSiswa: 'Fadli' }]));
  assert.equal(json.length, 1);
  assert.equal(json[0].nisn, '002');
  assert.equal(json[0].nama_siswa, 'Fadli');
});

test('parseSiswaImport & applySiswaImport normalize WA, auto-create missing class, and support merge/replace', () => {
  const base = createInitialSipasState();
  const csv = [
    'nisn;nama_siswa;jk;kelas;kode_qr;no_wa_ortu;alamat',
    '0062345678;Ahmad Rizki Updated;L;VI A;;081299998888;Jl. Baru 1',
    '0099887766;Salma Putri;Perempuan;IV A;;081277776666;Jl. Baru 2',
    ';Tanpa NISN;L;VI A;;0812;',
  ].join('\n');

  const parsed = parseSiswaImport(csv, base.kelas);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.errors.length, 1);
  assert.deepEqual(parsed.autoCreatedClasses, ['IV A']);
  assert.equal(parsed.rows[0].noWaOrtu, '6281299998888');
  assert.equal(parsed.rows[1].jenisKelamin, 'P');

  const merged = applySiswaImport(base, parsed.rows, 'merge');
  assert.equal(merged.updated, 1);
  assert.equal(merged.added, 1);
  assert.equal(merged.createdClasses, 1);
  assert.equal(merged.nextState.siswa.length, base.siswa.length + 1);
  assert.equal(
    merged.nextState.siswa.find((s) => s.nisn === '0062345678')?.namaSiswa,
    'Ahmad Rizki Updated'
  );
  const newStudent = merged.nextState.siswa.find((s) => s.nisn === '0099887766');
  assert.ok(newStudent?.kodeQr.startsWith('QR-MCJ-'));
  const newKelas = merged.nextState.kelas.find((k) => k.namaKelas === 'IV A');
  assert.equal(newKelas?.tingkat, '4');
  assert.equal(newStudent?.idKelas, newKelas?.id);

  const replaced = applySiswaImport(base, parsed.rows, 'replace');
  assert.equal(replaced.nextState.siswa.length, 2);
});

test('Kelas, Guru, and Tahun Ajaran import/merge and template/export round-trip accurately', () => {
  const base = createInitialSipasState();

  const guruParsed = parseGuruImport('nip,nama_guru,no_hp\n19950101,Ustadz Ali,081355554444');
  const guruApplied = applyGuruImport(base, guruParsed.rows, 'merge');
  assert.equal(guruApplied.added, 1);
  assert.equal(guruApplied.nextState.guru.at(-1)?.noHp, '6281355554444');

  const kelasParsed = parseKelasImport('nama_kelas,tingkat,wali_kelas\nIII A,3,Ustadz Ali');
  const kelasApplied = applyKelasImport(guruApplied.nextState, kelasParsed.rows, 'merge');
  assert.equal(kelasApplied.added, 1);
  assert.equal(
    kelasApplied.nextState.kelas.find((k) => k.namaKelas === 'III A')?.idWaliKelas,
    guruApplied.nextState.guru.at(-1)?.id
  );

  const taParsed = parseTahunAjaranImport('tahun,semester,aktif\n2027/2028,Ganjil,Ya');
  const taApplied = applyTahunAjaranImport(base, taParsed.rows, 'merge');
  assert.equal(taApplied.added, 1);
  assert.equal(taApplied.nextState.tahunAjaran.filter((t) => t.isActive).length, 1);
  assert.equal(taApplied.nextState.tahunAjaran.find((t) => t.isActive)?.tahun, '2027/2028');

  const tpl = getMasterTemplateCsv('siswa');
  assert.ok(tpl.content.includes('nisn,nama_siswa'));

  const exported = exportMasterEntityCsv(base, 'siswa');
  const reparsed = parseSiswaImport(exported.content, base.kelas);
  assert.equal(reparsed.rows.length, base.siswa.length);
  assert.equal(reparsed.errors.length, 0);
});
