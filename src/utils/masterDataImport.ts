import type { Guru, Kelas, SipasState, Siswa, TahunAjaran } from '../types/sipas';
import { normalizeWhatsAppNumber } from './whatsapp.ts';

export type MasterDataEntity = 'siswa' | 'kelas' | 'guru' | 'tahun-ajaran';
export type ImportMode = 'merge' | 'replace';

export interface ParsedMasterImport<T> {
  entity: MasterDataEntity;
  rows: T[];
  errors: string[];
  autoCreatedClasses: string[];
}

export interface ImportedSiswaRow {
  nisn: string;
  namaSiswa: string;
  jenisKelamin: 'L' | 'P';
  kelasLabel: string;
  kodeQr: string;
  noWaOrtu: string;
  alamat: string;
}

export interface ImportedKelasRow {
  namaKelas: string;
  tingkat: string;
  waliLabel: string;
}

export interface ImportedGuruRow {
  nip: string;
  namaGuru: string;
  noHp: string;
}

export interface ImportedTahunAjaranRow {
  tahun: string;
  semester: 'Ganjil' | 'Genap';
  isActive: boolean;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLine =
    text
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .find((line) => line.trim().length > 0) ?? '';

  const counts: Record<',' | ';' | '\t', number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === ',' || ch === ';' || ch === '\t')) {
      counts[ch]++;
    }
  }

  if (counts['\t'] >= counts[';'] && counts['\t'] >= counts[','] && counts['\t'] > 0) return '\t';
  if (counts[';'] >= counts[','] && counts[';'] > 0) return ';';
  return ',';
}

export function parseDelimitedRecords(rawText: string): Record<string, string>[] {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];

  // Support JSON array uploads directly
  if (cleaned.startsWith('[') || cleaned.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(cleaned);
      const list: unknown[] | null = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { data?: unknown }).data)
          ? ((parsed as { data: unknown[] }).data)
          : null;
      if (list) {
        return list
          .filter(
            (item: unknown): item is Record<string, unknown> =>
              Boolean(item && typeof item === 'object' && !Array.isArray(item))
          )
          .map((item: Record<string, unknown>) => {
            const out: Record<string, string> = {};
            for (const [k, v] of Object.entries(item)) {
              out[normalizeHeaderKey(k)] = v === null || v === undefined ? '' : String(v).trim();
            }
            return out;
          });
      }
    } catch {
      // Fall through to CSV parser
    }
  }

  const delimiter = detectDelimiter(cleaned);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map(normalizeHeaderKey);
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (!h) return;
      record[h] = (cells[idx] ?? '').trim();
    });
    return record;
  });
}

function pickField(record: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = record[alias];
    if (val !== undefined && val.trim().length > 0) return val.trim();
  }
  return '';
}

function inferTingkatFromClassName(namaKelas: string): string {
  const upper = namaKelas.toUpperCase();
  if (/\bXII\b|\b12\b/.test(upper)) return '12';
  if (/\bXI\b|\b11\b/.test(upper)) return '11';
  if (/\bX\b|\b10\b/.test(upper)) return '10';
  if (/\bIX\b|\b9\b/.test(upper)) return '9';
  if (/\bVIII\b|\b8\b/.test(upper)) return '8';
  if (/\bVII\b|\b7\b/.test(upper)) return '7';
  if (/\bVI\b|\b6\b/.test(upper)) return '6';
  if (/\bV\b|\b5\b/.test(upper)) return '5';
  if (/\bIV\b|\b4\b/.test(upper)) return '4';
  if (/\bIII\b|\b3\b/.test(upper)) return '3';
  if (/\bII\b|\b2\b/.test(upper)) return '2';
  if (/\bI\b|\b1\b/.test(upper)) return '1';
  return '1';
}

export function parseSiswaImport(
  rawText: string,
  existingKelas: Kelas[]
): ParsedMasterImport<ImportedSiswaRow> {
  const records = parseDelimitedRecords(rawText);
  if (records.length === 0) {
    return {
      entity: 'siswa',
      rows: [],
      errors: ['File kosong atau tidak memiliki baris header & data yang valid.'],
      autoCreatedClasses: [],
    };
  }

  const rows: ImportedSiswaRow[] = [];
  const errors: string[] = [];
  const autoClasses = new Set<string>();
  const existingKelasKeys = new Set(
    existingKelas.flatMap((k) => [k.id.toLowerCase(), k.namaKelas.trim().toLowerCase()])
  );

  records.forEach((rec, idx) => {
    const lineNo = idx + 2;
    const nisn = pickField(rec, ['nisn', 'nis', 'nomor_induk', 'no_induk']).replace(/\s+/g, '');
    const namaSiswa = pickField(rec, ['nama_siswa', 'nama', 'nama_lengkap', 'siswa']);
    const rawJk = pickField(rec, ['jenis_kelamin', 'jk', 'gender', 'kelamin']).toLowerCase();
    const kelasLabel = pickField(rec, ['kelas', 'nama_kelas', 'rombel', 'id_kelas']);
    const kodeQr = pickField(rec, ['kode_qr', 'qr', 'kodeqr', 'kode_kartu']);
    const rawWa = pickField(rec, ['no_wa_ortu', 'wa_ortu', 'no_wa', 'no_hp_ortu', 'no_hp', 'whatsapp', 'telepon']);
    const alamat = pickField(rec, ['alamat', 'address']);

    if (!nisn || !namaSiswa) {
      errors.push(`Baris ${lineNo}: NISN dan Nama Siswa wajib diisi.`);
      return;
    }

    const jenisKelamin: 'L' | 'P' =
      rawJk.startsWith('p') || rawJk.startsWith('f') || rawJk.includes('wanita') ? 'P' : 'L';
    const normalizedWa = normalizeWhatsAppNumber(rawWa) || rawWa.replace(/\D/g, '');

    if (kelasLabel && !existingKelasKeys.has(kelasLabel.toLowerCase())) {
      autoClasses.add(kelasLabel);
    }

    rows.push({
      nisn,
      namaSiswa,
      jenisKelamin,
      kelasLabel,
      kodeQr,
      noWaOrtu: normalizedWa,
      alamat,
    });
  });

  return {
    entity: 'siswa',
    rows,
    errors,
    autoCreatedClasses: Array.from(autoClasses),
  };
}

export function parseKelasImport(rawText: string): ParsedMasterImport<ImportedKelasRow> {
  const records = parseDelimitedRecords(rawText);
  if (records.length === 0) {
    return {
      entity: 'kelas',
      rows: [],
      errors: ['File kosong atau tidak memiliki baris header & data yang valid.'],
      autoCreatedClasses: [],
    };
  }

  const rows: ImportedKelasRow[] = [];
  const errors: string[] = [];

  records.forEach((rec, idx) => {
    const lineNo = idx + 2;
    const namaKelas = pickField(rec, ['nama_kelas', 'kelas', 'rombel', 'nama']);
    const tingkat =
      pickField(rec, ['tingkat', 'level', 'grade']) || inferTingkatFromClassName(namaKelas);
    const waliLabel = pickField(rec, ['wali_kelas', 'nama_wali', 'guru', 'nip_wali', 'id_wali_kelas']);

    if (!namaKelas) {
      errors.push(`Baris ${lineNo}: Nama Kelas wajib diisi.`);
      return;
    }

    rows.push({ namaKelas, tingkat, waliLabel });
  });

  return { entity: 'kelas', rows, errors, autoCreatedClasses: [] };
}

export function parseGuruImport(rawText: string): ParsedMasterImport<ImportedGuruRow> {
  const records = parseDelimitedRecords(rawText);
  if (records.length === 0) {
    return {
      entity: 'guru',
      rows: [],
      errors: ['File kosong atau tidak memiliki baris header & data yang valid.'],
      autoCreatedClasses: [],
    };
  }

  const rows: ImportedGuruRow[] = [];
  const errors: string[] = [];

  records.forEach((rec, idx) => {
    const lineNo = idx + 2;
    const nip = pickField(rec, ['nip', 'nuptk', 'id_guru', 'kode_guru']).replace(/\s+/g, '');
    const namaGuru = pickField(rec, ['nama_guru', 'nama', 'nama_lengkap', 'guru']);
    const rawHp = pickField(rec, ['no_hp', 'no_wa', 'hp', 'telepon', 'whatsapp']);

    if (!namaGuru) {
      errors.push(`Baris ${lineNo}: Nama Guru wajib diisi.`);
      return;
    }

    rows.push({
      nip: nip || `GURU-${String(idx + 1).padStart(4, '0')}`,
      namaGuru,
      noHp: normalizeWhatsAppNumber(rawHp) || rawHp.replace(/\D/g, ''),
    });
  });

  return { entity: 'guru', rows, errors, autoCreatedClasses: [] };
}

export function parseTahunAjaranImport(rawText: string): ParsedMasterImport<ImportedTahunAjaranRow> {
  const records = parseDelimitedRecords(rawText);
  if (records.length === 0) {
    return {
      entity: 'tahun-ajaran',
      rows: [],
      errors: ['File kosong atau tidak memiliki baris header & data yang valid.'],
      autoCreatedClasses: [],
    };
  }

  const rows: ImportedTahunAjaranRow[] = [];
  const errors: string[] = [];

  records.forEach((rec, idx) => {
    const lineNo = idx + 2;
    const tahun = pickField(rec, ['tahun', 'tahun_ajaran', 'ta']);
    const rawSem = pickField(rec, ['semester', 'sem']).toLowerCase();
    const rawAktif = pickField(rec, ['aktif', 'is_active', 'status']).toLowerCase();

    if (!tahun) {
      errors.push(`Baris ${lineNo}: Tahun Ajaran wajib diisi (contoh: 2026/2027).`);
      return;
    }

    const semester: 'Ganjil' | 'Genap' = rawSem.includes('genap') || rawSem === '2' ? 'Genap' : 'Ganjil';
    const isActive = ['ya', 'yes', 'true', '1', 'aktif', 'active'].includes(rawAktif);
    rows.push({ tahun, semester, isActive });
  });

  return { entity: 'tahun-ajaran', rows, errors, autoCreatedClasses: [] };
}

export function applySiswaImport(
  prev: SipasState,
  rows: ImportedSiswaRow[],
  mode: ImportMode
): { nextState: SipasState; added: number; updated: number; createdClasses: number } {
  const nextKelas: Kelas[] = [...prev.kelas];
  let createdClasses = 0;

  const resolveKelasId = (label: string): string => {
    const trimmed = label.trim();
    if (!trimmed) return nextKelas[0]?.id ?? '';
    const found = nextKelas.find(
      (k) =>
        k.id.toLowerCase() === trimmed.toLowerCase() ||
        k.namaKelas.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (found) return found.id;
    const newId = `k-imp-${Date.now()}-${nextKelas.length + 1}`;
    nextKelas.push({
      id: newId,
      namaKelas: trimmed,
      tingkat: inferTingkatFromClassName(trimmed),
      idWaliKelas: prev.guru[0]?.id ?? '',
    });
    createdClasses++;
    return newId;
  };

  const baseList: Siswa[] = mode === 'replace' ? [] : [...prev.siswa];
  let added = 0;
  let updated = 0;
  let qrCounter = baseList.length + 1;

  const usedQr = new Set(baseList.map((s) => s.kodeQr.toUpperCase()));
  const nextQrCode = (): string => {
    let candidate = `QR-MCJ-${String(qrCounter++).padStart(3, '0')}`;
    while (usedQr.has(candidate.toUpperCase())) {
      candidate = `QR-MCJ-${String(qrCounter++).padStart(3, '0')}`;
    }
    usedQr.add(candidate.toUpperCase());
    return candidate;
  };

  rows.forEach((row, idx) => {
    const idKelas = resolveKelasId(row.kelasLabel);
    const existingIdx = baseList.findIndex(
      (s) => s.nisn.trim().toLowerCase() === row.nisn.trim().toLowerCase()
    );

    if (existingIdx >= 0) {
      const current = baseList[existingIdx];
      baseList[existingIdx] = {
        ...current,
        namaSiswa: row.namaSiswa,
        jenisKelamin: row.jenisKelamin,
        idKelas: row.kelasLabel ? idKelas : current.idKelas,
        kodeQr: row.kodeQr || current.kodeQr,
        noWaOrtu: row.noWaOrtu || current.noWaOrtu,
        alamat: row.alamat || current.alamat,
      };
      updated++;
    } else {
      const newId = `s-imp-${Date.now()}-${idx + 1}`;
      const qr = row.kodeQr ? row.kodeQr : nextQrCode();
      usedQr.add(qr.toUpperCase());
      baseList.push({
        id: newId,
        idUser: `u-${newId}`,
        idKelas,
        nisn: row.nisn,
        namaSiswa: row.namaSiswa,
        jenisKelamin: row.jenisKelamin,
        kodeQr: qr,
        noWaOrtu: row.noWaOrtu || '628000000000',
        alamat: row.alamat || undefined,
      });
      added++;
    }
  });

  return {
    nextState: {
      ...prev,
      kelas: nextKelas,
      siswa: baseList,
    },
    added,
    updated,
    createdClasses,
  };
}

export function applyKelasImport(
  prev: SipasState,
  rows: ImportedKelasRow[],
  mode: ImportMode
): { nextState: SipasState; added: number; updated: number } {
  const baseList: Kelas[] = mode === 'replace' ? [] : [...prev.kelas];
  let added = 0;
  let updated = 0;

  const resolveWaliId = (label: string): string => {
    const trimmed = label.trim().toLowerCase();
    if (!trimmed) return '';
    const found = prev.guru.find(
      (g) =>
        g.id.toLowerCase() === trimmed ||
        g.nip.toLowerCase() === trimmed ||
        g.namaGuru.toLowerCase() === trimmed ||
        g.namaGuru.toLowerCase().includes(trimmed)
    );
    return found?.id ?? '';
  };

  rows.forEach((row, idx) => {
    const existingIdx = baseList.findIndex(
      (k) => k.namaKelas.trim().toLowerCase() === row.namaKelas.trim().toLowerCase()
    );
    const idWaliKelas = resolveWaliId(row.waliLabel);

    if (existingIdx >= 0) {
      const current = baseList[existingIdx];
      baseList[existingIdx] = {
        ...current,
        tingkat: row.tingkat || current.tingkat,
        idWaliKelas: row.waliLabel ? idWaliKelas || current.idWaliKelas : current.idWaliKelas,
      };
      updated++;
    } else {
      baseList.push({
        id: `k-imp-${Date.now()}-${idx + 1}`,
        namaKelas: row.namaKelas,
        tingkat: row.tingkat,
        idWaliKelas,
      });
      added++;
    }
  });

  return {
    nextState: { ...prev, kelas: baseList },
    added,
    updated,
  };
}

export function applyGuruImport(
  prev: SipasState,
  rows: ImportedGuruRow[],
  mode: ImportMode
): { nextState: SipasState; added: number; updated: number } {
  const baseList: Guru[] = mode === 'replace' ? [] : [...prev.guru];
  let added = 0;
  let updated = 0;

  rows.forEach((row, idx) => {
    const existingIdx = baseList.findIndex(
      (g) =>
        g.nip.trim().toLowerCase() === row.nip.trim().toLowerCase() ||
        g.namaGuru.trim().toLowerCase() === row.namaGuru.trim().toLowerCase()
    );

    if (existingIdx >= 0) {
      const current = baseList[existingIdx];
      baseList[existingIdx] = {
        ...current,
        nip: row.nip || current.nip,
        namaGuru: row.namaGuru,
        noHp: row.noHp || current.noHp,
      };
      updated++;
    } else {
      const newId = `g-imp-${Date.now()}-${idx + 1}`;
      baseList.push({
        id: newId,
        idUser: `u-${newId}`,
        nip: row.nip,
        namaGuru: row.namaGuru,
        noHp: row.noHp || '',
      });
      added++;
    }
  });

  return {
    nextState: { ...prev, guru: baseList },
    added,
    updated,
  };
}

export function applyTahunAjaranImport(
  prev: SipasState,
  rows: ImportedTahunAjaranRow[],
  mode: ImportMode
): { nextState: SipasState; added: number; updated: number } {
  const baseList: TahunAjaran[] = mode === 'replace' ? [] : [...prev.tahunAjaran];
  let added = 0;
  let updated = 0;
  let hasExplicitActive = false;

  rows.forEach((row, idx) => {
    if (row.isActive) hasExplicitActive = true;
    const existingIdx = baseList.findIndex(
      (t) =>
        t.tahun.trim().toLowerCase() === row.tahun.trim().toLowerCase() &&
        t.semester === row.semester
    );

    if (existingIdx >= 0) {
      baseList[existingIdx] = {
        ...baseList[existingIdx],
        isActive: row.isActive,
      };
      updated++;
    } else {
      baseList.push({
        id: `ta-imp-${Date.now()}-${idx + 1}`,
        tahun: row.tahun,
        semester: row.semester,
        isActive: row.isActive,
      });
      added++;
    }
  });

  // Ensure exactly one active Tahun Ajaran if list is non-empty
  if (baseList.length > 0) {
    if (hasExplicitActive) {
      let activeIndex = -1;
      for (let i = baseList.length - 1; i >= 0; i--) {
        if (baseList[i].isActive) {
          activeIndex = i;
          break;
        }
      }
      baseList.forEach((t, i) => {
        t.isActive = i === activeIndex;
      });
    } else if (!baseList.some((t) => t.isActive)) {
      baseList[0].isActive = true;
    }
  }

  return {
    nextState: { ...prev, tahunAjaran: baseList },
    added,
    updated,
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers: string[], rows: string[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function getMasterTemplateCsv(entity: MasterDataEntity): { filename: string; content: string } {
  switch (entity) {
    case 'siswa':
      return {
        filename: 'template_data_siswa_sipas.csv',
        content: buildCsvContent(
          ['nisn', 'nama_siswa', 'jenis_kelamin', 'kelas', 'kode_qr', 'no_wa_ortu', 'alamat'],
          [
            ['0062345701', 'Bintang Pratama', 'L', 'VI A', 'QR-MCJ-101', '081234567901', 'Jl. Melati No. 10'],
            ['0062345702', 'Citra Kirana', 'P', 'VI B', '', '081234567902', 'Jl. Mawar No. 15'],
          ]
        ),
      };
    case 'kelas':
      return {
        filename: 'template_data_kelas_sipas.csv',
        content: buildCsvContent(
          ['nama_kelas', 'tingkat', 'wali_kelas'],
          [
            ['I A', '1', 'Ratna Sari Dewi, S.Pd'],
            ['II A', '2', 'Budi Santoso, M.Pd'],
          ]
        ),
      };
    case 'guru':
      return {
        filename: 'template_data_guru_sipas.csv',
        content: buildCsvContent(
          ['nip', 'nama_guru', 'no_hp'],
          [
            ['198801012014021001', 'Ahmad Fauzi, S.Pd', '081299990001'],
            ['199105152019032005', 'Dewi Lestari, S.Pd.I', '081299990002'],
          ]
        ),
      };
    case 'tahun-ajaran':
      return {
        filename: 'template_tahun_ajaran_sipas.csv',
        content: buildCsvContent(
          ['tahun', 'semester', 'aktif'],
          [
            ['2026/2027', 'Ganjil', 'Ya'],
            ['2026/2027', 'Genap', 'Tidak'],
          ]
        ),
      };
  }
}

export function exportMasterEntityCsv(
  state: SipasState,
  entity: MasterDataEntity
): { filename: string; content: string } {
  const dateTag = new Date().toISOString().slice(0, 10);
  switch (entity) {
    case 'siswa':
      return {
        filename: `data_siswa_${dateTag}.csv`,
        content: buildCsvContent(
          ['nisn', 'nama_siswa', 'jenis_kelamin', 'kelas', 'kode_qr', 'no_wa_ortu', 'alamat'],
          state.siswa.map((s) => [
            s.nisn,
            s.namaSiswa,
            s.jenisKelamin,
            state.kelas.find((k) => k.id === s.idKelas)?.namaKelas ?? '',
            s.kodeQr,
            s.noWaOrtu,
            s.alamat ?? '',
          ])
        ),
      };
    case 'kelas':
      return {
        filename: `data_kelas_${dateTag}.csv`,
        content: buildCsvContent(
          ['nama_kelas', 'tingkat', 'wali_kelas'],
          state.kelas.map((k) => [
            k.namaKelas,
            k.tingkat,
            state.guru.find((g) => g.id === k.idWaliKelas)?.namaGuru ?? '',
          ])
        ),
      };
    case 'guru':
      return {
        filename: `data_guru_${dateTag}.csv`,
        content: buildCsvContent(
          ['nip', 'nama_guru', 'no_hp'],
          state.guru.map((g) => [g.nip, g.namaGuru, g.noHp])
        ),
      };
    case 'tahun-ajaran':
      return {
        filename: `tahun_ajaran_${dateTag}.csv`,
        content: buildCsvContent(
          ['tahun', 'semester', 'aktif'],
          state.tahunAjaran.map((t) => [t.tahun, t.semester, t.isActive ? 'Ya' : 'Tidak'])
        ),
      };
  }
}
