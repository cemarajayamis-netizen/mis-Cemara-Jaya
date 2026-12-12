import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FileUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { SipasState } from '../types/sipas';
import {
  applyGuruImport,
  applyKelasImport,
  applySiswaImport,
  applyTahunAjaranImport,
  exportMasterEntityCsv,
  getMasterTemplateCsv,
  parseGuruImport,
  parseKelasImport,
  parseSiswaImport,
  parseTahunAjaranImport,
  type ImportedGuruRow,
  type ImportedKelasRow,
  type ImportedSiswaRow,
  type ImportedTahunAjaranRow,
  type ImportMode,
  type MasterDataEntity,
  type ParsedMasterImport,
} from '../utils/masterDataImport';

interface MasterDataImportPanelProps {
  state: SipasState;
  isAdmin: boolean;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
}

type AnyParsed =
  | ParsedMasterImport<ImportedSiswaRow>
  | ParsedMasterImport<ImportedKelasRow>
  | ParsedMasterImport<ImportedGuruRow>
  | ParsedMasterImport<ImportedTahunAjaranRow>;

const ENTITY_META: Record<
  MasterDataEntity,
  { label: string; columnsHint: string; keyHint: string }
> = {
  siswa: {
    label: 'Data Siswa',
    columnsHint: 'nisn, nama_siswa, jenis_kelamin (L/P), kelas, kode_qr, no_wa_ortu, alamat',
    keyHint: 'NISN',
  },
  kelas: {
    label: 'Data Kelas',
    columnsHint: 'nama_kelas, tingkat, wali_kelas',
    keyHint: 'Nama Kelas',
  },
  guru: {
    label: 'Data Guru',
    columnsHint: 'nip, nama_guru, no_hp',
    keyHint: 'NIP / Nama Guru',
  },
  'tahun-ajaran': {
    label: 'Tahun Ajaran',
    columnsHint: 'tahun (mis. 2026/2027), semester (Ganjil/Genap), aktif (Ya/Tidak)',
    keyHint: 'Tahun & Semester',
  },
};

function triggerTextDownload(filename: string, content: string, mime = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MasterDataImportPanel: React.FC<MasterDataImportPanelProps> = ({
  state,
  isAdmin,
  onUpdateState,
}) => {
  const [entity, setEntity] = useState<MasterDataEntity>('siswa');
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [preview, setPreview] = useState<AnyParsed | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClearEntity, setConfirmClearEntity] = useState<MasterDataEntity | null>(null);

  const counts: Record<MasterDataEntity, number> = {
    siswa: state.siswa.length,
    kelas: state.kelas.length,
    guru: state.guru.length,
    'tahun-ajaran': state.tahunAjaran.length,
  };

  const resetPreview = () => {
    setPreview(null);
    setSourceLabel('');
    setConfirmClearEntity(null);
  };

  const handleSelectEntity = (next: MasterDataEntity) => {
    setEntity(next);
    resetPreview();
    setFeedback(null);
  };

  const runParse = (rawText: string, targetEntity: MasterDataEntity, label: string) => {
    setFeedback(null);
    let parsed: AnyParsed;
    if (targetEntity === 'siswa') {
      parsed = parseSiswaImport(rawText, state.kelas);
    } else if (targetEntity === 'kelas') {
      parsed = parseKelasImport(rawText);
    } else if (targetEntity === 'guru') {
      parsed = parseGuruImport(rawText);
    } else {
      parsed = parseTahunAjaranImport(rawText);
    }
    setPreview(parsed);
    setSourceLabel(label);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      runParse(String(reader.result || ''), entity, file.name);
    };
    reader.onerror = () => {
      setFeedback({ ok: false, text: 'Gagal membaca file yang dipilih.' });
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) {
      setFeedback({ ok: false, text: 'Tempel data dari Excel / Google Sheets terlebih dahulu.' });
      return;
    }
    runParse(pasteText, entity, 'Data tempel (clipboard)');
  };

  const handleDownloadTemplate = () => {
    const tpl = getMasterTemplateCsv(entity);
    triggerTextDownload(tpl.filename, tpl.content);
    setFeedback({
      ok: true,
      text: `Template ${ENTITY_META[entity].label} (${tpl.filename}) berhasil diunduh. Buka di Excel / Google Sheets, isi data, lalu simpan sebagai CSV.`,
    });
  };

  const handleExportCurrent = () => {
    const exp = exportMasterEntityCsv(state, entity);
    triggerTextDownload(exp.filename, exp.content);
    setFeedback({
      ok: true,
      text: `${counts[entity]} baris ${ENTITY_META[entity].label} berhasil diekspor ke ${exp.filename}.`,
    });
  };

  const handleApplyImport = () => {
    if (!isAdmin || !preview || preview.rows.length === 0) return;

    if (preview.entity === 'siswa') {
      const rows = preview.rows as ImportedSiswaRow[];
      const result = applySiswaImport(state, rows, importMode);
      onUpdateState(() => result.nextState);
      const classNote =
        result.createdClasses > 0 ? ` · ${result.createdClasses} kelas baru dibuat otomatis` : '';
      setFeedback({
        ok: true,
        text: `Impor Data Siswa selesai (${importMode === 'replace' ? 'Ganti Semua' : 'Gabung'}): ${result.added} ditambahkan, ${result.updated} diperbarui${classNote}.`,
      });
    } else if (preview.entity === 'kelas') {
      const rows = preview.rows as ImportedKelasRow[];
      const result = applyKelasImport(state, rows, importMode);
      onUpdateState(() => result.nextState);
      setFeedback({
        ok: true,
        text: `Impor Data Kelas selesai: ${result.added} ditambahkan, ${result.updated} diperbarui.`,
      });
    } else if (preview.entity === 'guru') {
      const rows = preview.rows as ImportedGuruRow[];
      const result = applyGuruImport(state, rows, importMode);
      onUpdateState(() => result.nextState);
      setFeedback({
        ok: true,
        text: `Impor Data Guru selesai: ${result.added} ditambahkan, ${result.updated} diperbarui.`,
      });
    } else {
      const rows = preview.rows as ImportedTahunAjaranRow[];
      const result = applyTahunAjaranImport(state, rows, importMode);
      onUpdateState(() => result.nextState);
      setFeedback({
        ok: true,
        text: `Impor Tahun Ajaran selesai: ${result.added} ditambahkan, ${result.updated} diperbarui.`,
      });
    }

    setPasteText('');
    setShowPasteBox(false);
    resetPreview();
  };

  const handleClearEntity = (target: MasterDataEntity) => {
    if (!isAdmin) return;
    if (target === 'siswa') {
      onUpdateState((prev) => ({ ...prev, siswa: [] }));
      setFeedback({ ok: true, text: 'Seluruh Data Siswa telah dikosongkan. Anda dapat mengunggah data baru.' });
    } else if (target === 'kelas') {
      onUpdateState((prev) => ({
        ...prev,
        kelas: [],
        siswa: prev.siswa.map((s) => ({ ...s, idKelas: '' })),
      }));
      setFeedback({ ok: true, text: 'Seluruh Data Kelas telah dikosongkan.' });
    } else if (target === 'guru') {
      onUpdateState((prev) => ({
        ...prev,
        guru: [],
        kelas: prev.kelas.map((k) => ({ ...k, idWaliKelas: '' })),
      }));
      setFeedback({ ok: true, text: 'Seluruh Data Guru telah dikosongkan.' });
    }
    setConfirmClearEntity(null);
  };

  const meta = ENTITY_META[entity];

  return (
    <section
      id="pengaturan-impor-master"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Impor &amp; Kelola Data Master &amp; Siswa
            </h3>
            <p className="text-xs text-slate-500">
              Unggah data sekolah yang sudah ada (CSV dari Excel/Google Sheets, TSV, atau JSON), unduh template, atau ekspor data untuk diedit massal
            </p>
          </div>
        </div>
        {!isAdmin && (
          <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
            Impor khusus Admin
          </span>
        )}
      </div>

      {/* Category summary selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {(['siswa', 'kelas', 'guru', 'tahun-ajaran'] as const).map((key) => {
          const active = entity === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectEntity(key)}
              aria-pressed={active}
              className={`p-3 rounded-lg border text-left transition-colors ${
                active
                  ? 'bg-blue-50 border-blue-600 text-blue-950'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="text-xs font-semibold">{ENTITY_META[key].label}</div>
              <div className="text-lg font-display font-bold tabular-nums mt-0.5">
                {counts[key]}
                <span className="text-[11px] font-normal text-slate-500 ml-1">baris</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Mode & actions */}
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900">
              Kelola {meta.label}
            </div>
            <p className="text-[11px] text-slate-600">
              Kolom didukung: <code className="font-mono-tabular text-slate-800">{meta.columnsHint}</code>
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            <button
              type="button"
              disabled={!isAdmin}
              onClick={() => setImportMode('merge')}
              aria-pressed={importMode === 'merge'}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-50 ${
                importMode === 'merge'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gabung &amp; Perbarui
            </button>
            <button
              type="button"
              disabled={!isAdmin}
              onClick={() => setImportMode('replace')}
              aria-pressed={importMode === 'replace'}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-50 ${
                importMode === 'replace'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ganti Semua
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          {importMode === 'merge'
            ? `Mode Gabung: menambah baris baru dan memperbarui baris yang cocok berdasarkan ${meta.keyHint}. Data lain tetap aman.`
            : `Mode Ganti Semua: mengganti seluruh ${meta.label} saat ini dengan isi file yang diunggah.`}
          {entity === 'siswa' && ' Kelas baru pada file otomatis ditambahkan, nomor WA dinormalisasi ke 628..., dan kode QR kosong dibuat otomatis.'}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg ${
              isAdmin
                ? 'bg-blue-700 hover:bg-blue-800 cursor-pointer'
                : 'bg-slate-400 cursor-not-allowed'
            }`}
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Unggah CSV / JSON ({meta.label})</span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json"
              disabled={!isAdmin}
              aria-label={`Unggah file ${meta.label}`}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>{showPasteBox ? 'Tutup Tempel Tabel' : 'Tempel dari Excel'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Template CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportCurrent}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV ({counts[entity]})</span>
          </button>

          {isAdmin && entity !== 'tahun-ajaran' && counts[entity] > 0 && (
            confirmClearEntity === entity ? (
              <div className="inline-flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => handleClearEntity(entity)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
                >
                  Ya, Kosongkan {meta.label}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearEntity(null)}
                  className="px-2 py-1.5 text-xs text-slate-600 hover:underline"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearEntity(entity)}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-rose-700 border border-rose-200 bg-white rounded-lg hover:bg-rose-50 sm:ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan</span>
              </button>
            )
          )}
        </div>

        {showPasteBox && isAdmin && (
          <div className="pt-2 space-y-2 border-t border-slate-200">
            <label htmlFor="paste-master-csv" className="block text-xs font-medium text-slate-700">
              Salin baris (termasuk judul kolom) dari Microsoft Excel / Google Sheets lalu tempel di sini:
            </label>
            <textarea
              id="paste-master-csv"
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Contoh:\n${meta.columnsHint.split(', ').join('\t')}`}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono-tabular"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleParsePaste}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Periksa &amp; Pratinjau Data
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteText('');
                  setShowPasteBox(false);
                }}
                className="px-3 py-1.5 text-xs text-slate-600 hover:underline"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Preview box */}
      {preview && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Pratinjau Impor {ENTITY_META[preview.entity].label} — {sourceLabel}
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                <span className="font-semibold text-emerald-700">{preview.rows.length} baris valid</span>
                {preview.errors.length > 0 && (
                  <span className="text-rose-700 font-semibold"> · {preview.errors.length} dilewati</span>
                )}
                {preview.autoCreatedClasses.length > 0 && (
                  <span className="text-blue-800">
                    {' '}· Kelas baru otomatis: {preview.autoCreatedClasses.join(', ')}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetPreview}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!isAdmin || preview.rows.length === 0}
                onClick={handleApplyImport}
                className={`px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 ${
                  importMode === 'replace'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {importMode === 'replace'
                  ? `Ganti Semua dengan ${preview.rows.length} Baris`
                  : `Terapkan ${preview.rows.length} Baris`}
              </button>
            </div>
          </div>

          {preview.errors.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-0.5">
              <div className="font-semibold inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                <span>Baris yang dilewati:</span>
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {preview.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
                {preview.errors.length > 5 && (
                  <li>...dan {preview.errors.length - 5} baris lainnya.</li>
                )}
              </ul>
            </div>
          )}

          {preview.rows.length > 0 && (
            <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    {preview.entity === 'siswa' && (
                      <>
                        <th className="py-2 px-3">NISN</th>
                        <th className="py-2 px-3">Nama Siswa</th>
                        <th className="py-2 px-3">JK</th>
                        <th className="py-2 px-3">Kelas</th>
                        <th className="py-2 px-3">No. WA Ortu</th>
                      </>
                    )}
                    {preview.entity === 'kelas' && (
                      <>
                        <th className="py-2 px-3">Nama Kelas</th>
                        <th className="py-2 px-3">Tingkat</th>
                        <th className="py-2 px-3">Wali Kelas</th>
                      </>
                    )}
                    {preview.entity === 'guru' && (
                      <>
                        <th className="py-2 px-3">NIP</th>
                        <th className="py-2 px-3">Nama Guru</th>
                        <th className="py-2 px-3">No. HP / WA</th>
                      </>
                    )}
                    {preview.entity === 'tahun-ajaran' && (
                      <>
                        <th className="py-2 px-3">Tahun Ajaran</th>
                        <th className="py-2 px-3">Semester</th>
                        <th className="py-2 px-3">Aktif</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.entity === 'siswa' &&
                    (preview.rows as ImportedSiswaRow[]).slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-mono-tabular">{r.nisn}</td>
                        <td className="py-1.5 px-3 font-medium text-slate-900">{r.namaSiswa}</td>
                        <td className="py-1.5 px-3">{r.jenisKelamin}</td>
                        <td className="py-1.5 px-3">{r.kelasLabel || '-'}</td>
                        <td className="py-1.5 px-3 font-mono-tabular">{r.noWaOrtu || '-'}</td>
                      </tr>
                    ))}
                  {preview.entity === 'kelas' &&
                    (preview.rows as ImportedKelasRow[]).slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-medium text-slate-900">{r.namaKelas}</td>
                        <td className="py-1.5 px-3">{r.tingkat}</td>
                        <td className="py-1.5 px-3">{r.waliLabel || '-'}</td>
                      </tr>
                    ))}
                  {preview.entity === 'guru' &&
                    (preview.rows as ImportedGuruRow[]).slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-mono-tabular">{r.nip}</td>
                        <td className="py-1.5 px-3 font-medium text-slate-900">{r.namaGuru}</td>
                        <td className="py-1.5 px-3 font-mono-tabular">{r.noHp || '-'}</td>
                      </tr>
                    ))}
                  {preview.entity === 'tahun-ajaran' &&
                    (preview.rows as ImportedTahunAjaranRow[]).slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-mono-tabular font-medium text-slate-900">{r.tahun}</td>
                        <td className="py-1.5 px-3">{r.semester}</td>
                        <td className="py-1.5 px-3">{r.isActive ? 'Ya' : 'Tidak'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {preview.rows.length > 5 && (
                <div className="px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-100">
                  Menampilkan 5 dari {preview.rows.length} baris valid.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </section>
  );
};
