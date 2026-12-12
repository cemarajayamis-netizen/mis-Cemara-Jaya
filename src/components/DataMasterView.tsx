import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { Guru, Kelas, SipasState, Siswa, TahunAjaran } from '../types/sipas';
import { removePhotoBackground } from '../utils/photoCutout';
import {
  deleteGuruFromState,
  deleteKelasFromState,
  deleteTahunAjaranFromState,
  validateSiswaPayload,
} from '../utils/sipasLogic';

interface DataMasterViewProps {
  state: SipasState;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
}

type MasterTab = 'siswa' | 'kelas' | 'guru' | 'tahun-ajaran';

export const DataMasterView: React.FC<DataMasterViewProps> = ({ state, onUpdateState }) => {
  const [subTab, setSubTab] = useState<MasterTab>('siswa');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKelas, setFilterKelas] = useState<string>('all');
  const [masterFeedback, setMasterFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Student modal/form state
  const [showSiswaForm, setShowSiswaForm] = useState(false);
  const [editingSiswaId, setEditingSiswaId] = useState<string | null>(null);
  const [confirmDeleteSiswaId, setConfirmDeleteSiswaId] = useState<string | null>(null);
  const [nisn, setNisn] = useState('');
  const [namaSiswa, setNamaSiswa] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState<'L' | 'P'>('L');
  const [idKelas, setIdKelas] = useState(state.kelas[0]?.id ?? '');
  const [kodeQr, setKodeQr] = useState('');
  const [noWaOrtu, setNoWaOrtu] = useState('');
  const [alamat, setAlamat] = useState('');
  const [fotoUrl, setFotoUrl] = useState<string | undefined>(undefined);
  const [fotoCutoutUrl, setFotoCutoutUrl] = useState<string | undefined>(undefined);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Class form state
  const [editingKelasId, setEditingKelasId] = useState<string | null>(null);
  const [confirmDeleteKelasId, setConfirmDeleteKelasId] = useState<string | null>(null);
  const [newNamaKelas, setNewNamaKelas] = useState('');
  const [newTingkat, setNewTingkat] = useState('6');
  const [newWaliId, setNewWaliId] = useState(state.guru[0]?.id ?? '');

  // Guru form state
  const [editingGuruId, setEditingGuruId] = useState<string | null>(null);
  const [confirmDeleteGuruId, setConfirmDeleteGuruId] = useState<string | null>(null);
  const [newNip, setNewNip] = useState('');
  const [newNamaGuru, setNewNamaGuru] = useState('');
  const [newNoHp, setNewNoHp] = useState('');

  // Tahun Ajaran form state
  const [editingTaId, setEditingTaId] = useState<string | null>(null);
  const [confirmDeleteTaId, setConfirmDeleteTaId] = useState<string | null>(null);
  const [newTahun, setNewTahun] = useState('2026/2027');
  const [newSemester, setNewSemester] = useState<'Ganjil' | 'Genap'>('Genap');

  const isReadOnly = state.activeRole === 'kepsek' || state.activeRole === 'siswa' || state.activeRole === 'ortu';

  const filteredSiswa = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.siswa.filter((s) => {
      if (filterKelas !== 'all' && s.idKelas !== filterKelas) return false;
      if (!q) return true;
      return (
        s.namaSiswa.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.kodeQr.toLowerCase().includes(q)
      );
    });
  }, [state.siswa, searchQuery, filterKelas]);

  const openAddSiswa = () => {
    setEditingSiswaId(null);
    setNisn(`0062345${String(686 + state.siswa.length).padStart(3, '0')}`);
    setNamaSiswa('');
    setJenisKelamin('L');
    setIdKelas(state.kelas[0]?.id ?? '');
    setKodeQr(`QR-MCJ-${String(state.siswa.length + 1).padStart(3, '0')}`);
    setNoWaOrtu('6281234567890');
    setAlamat('');
    setFotoUrl(undefined);
    setFotoCutoutUrl(undefined);
    setFormError(null);
    setShowSiswaForm(true);
  };

  const openEditSiswa = (s: Siswa) => {
    setEditingSiswaId(s.id);
    setNisn(s.nisn);
    setNamaSiswa(s.namaSiswa);
    setJenisKelamin(s.jenisKelamin);
    setIdKelas(s.idKelas);
    setKodeQr(s.kodeQr);
    setNoWaOrtu(s.noWaOrtu);
    setAlamat(s.alamat ?? '');
    setFotoUrl(s.fotoUrl);
    setFotoCutoutUrl(s.fotoCutoutUrl);
    setFormError(null);
    setShowSiswaForm(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingPhoto(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setFotoUrl(dataUrl);
      const cutout = await removePhotoBackground(dataUrl);
      setFotoCutoutUrl(cutout);
      setIsProcessingPhoto(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSiswa = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateSiswaPayload({ nisn, namaSiswa, idKelas, kodeQr, noWaOrtu });
    if (err) {
      setFormError(err);
      return;
    }

    onUpdateState((prev) => {
      if (editingSiswaId) {
        return {
          ...prev,
          siswa: prev.siswa.map((item) =>
            item.id === editingSiswaId
              ? {
                  ...item,
                  nisn: nisn.trim(),
                  namaSiswa: namaSiswa.trim(),
                  jenisKelamin,
                  idKelas,
                  kodeQr: kodeQr.trim(),
                  noWaOrtu: noWaOrtu.trim(),
                  alamat: alamat.trim(),
                  fotoUrl,
                  fotoCutoutUrl,
                }
              : item
          ),
        };
      }
      const newId = `s-${Date.now()}`;
      const newStudent: Siswa = {
        id: newId,
        idUser: `u-${newId}`,
        idKelas,
        nisn: nisn.trim(),
        namaSiswa: namaSiswa.trim(),
        jenisKelamin,
        kodeQr: kodeQr.trim(),
        noWaOrtu: noWaOrtu.trim(),
        alamat: alamat.trim(),
        fotoUrl,
        fotoCutoutUrl,
      };
      return { ...prev, siswa: [newStudent, ...prev.siswa] };
    });

    setShowSiswaForm(false);
  };

  const handleDeleteSiswa = (id: string, nama: string) => {
    onUpdateState((prev) => ({
      ...prev,
      siswa: prev.siswa.filter((s) => s.id !== id),
    }));
    setConfirmDeleteSiswaId(null);
    if (editingSiswaId === id) {
      setShowSiswaForm(false);
      setEditingSiswaId(null);
    }
    setMasterFeedback({ ok: true, text: `Data siswa "${nama}" berhasil dihapus.` });
  };

  const resetKelasForm = () => {
    setEditingKelasId(null);
    setNewNamaKelas('');
    setNewTingkat('6');
    setNewWaliId(state.guru[0]?.id ?? '');
  };

  const openEditKelas = (k: Kelas) => {
    setEditingKelasId(k.id);
    setNewNamaKelas(k.namaKelas);
    setNewTingkat(k.tingkat);
    setNewWaliId(k.idWaliKelas);
    setConfirmDeleteKelasId(null);
    setMasterFeedback(null);
  };

  const handleSaveKelas = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNamaKelas.trim()) return;
    if (editingKelasId) {
      onUpdateState((prev) => ({
        ...prev,
        kelas: prev.kelas.map((k) =>
          k.id === editingKelasId
            ? {
                ...k,
                namaKelas: newNamaKelas.trim(),
                tingkat: newTingkat.trim() || '6',
                idWaliKelas: newWaliId,
              }
            : k
        ),
      }));
      setMasterFeedback({ ok: true, text: `Data kelas "${newNamaKelas.trim()}" berhasil diperbarui.` });
      resetKelasForm();
      return;
    }

    const item: Kelas = {
      id: `k-${Date.now()}`,
      namaKelas: newNamaKelas.trim(),
      tingkat: newTingkat.trim() || '6',
      idWaliKelas: newWaliId,
    };
    onUpdateState((prev) => ({ ...prev, kelas: [...prev.kelas, item] }));
    setMasterFeedback({ ok: true, text: `Kelas "${item.namaKelas}" berhasil ditambahkan.` });
    resetKelasForm();
  };

  const handleDeleteKelas = (k: Kelas) => {
    onUpdateState((prev) => deleteKelasFromState(prev, k.id));
    setConfirmDeleteKelasId(null);
    if (editingKelasId === k.id) {
      resetKelasForm();
    }
    setMasterFeedback({ ok: true, text: `Kelas "${k.namaKelas}" berhasil dihapus.` });
  };

  const resetGuruForm = () => {
    setEditingGuruId(null);
    setNewNip('');
    setNewNamaGuru('');
    setNewNoHp('');
  };

  const openEditGuru = (g: Guru) => {
    setEditingGuruId(g.id);
    setNewNip(g.nip);
    setNewNamaGuru(g.namaGuru);
    setNewNoHp(g.noHp);
    setConfirmDeleteGuruId(null);
    setMasterFeedback(null);
  };

  const handleSaveGuru = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNamaGuru.trim() || !newNip.trim()) return;
    if (editingGuruId) {
      onUpdateState((prev) => ({
        ...prev,
        guru: prev.guru.map((g) =>
          g.id === editingGuruId
            ? {
                ...g,
                nip: newNip.trim(),
                namaGuru: newNamaGuru.trim(),
                noHp: newNoHp.trim() || '6281200000000',
              }
            : g
        ),
      }));
      setMasterFeedback({ ok: true, text: `Data guru "${newNamaGuru.trim()}" berhasil diperbarui.` });
      resetGuruForm();
      return;
    }

    const item: Guru = {
      id: `g-${Date.now()}`,
      idUser: `u-g-${Date.now()}`,
      nip: newNip.trim(),
      namaGuru: newNamaGuru.trim(),
      noHp: newNoHp.trim() || '6281200000000',
    };
    onUpdateState((prev) => ({ ...prev, guru: [...prev.guru, item] }));
    setMasterFeedback({ ok: true, text: `Guru "${item.namaGuru}" berhasil ditambahkan.` });
    resetGuruForm();
  };

  const handleDeleteGuru = (g: Guru) => {
    onUpdateState((prev) => deleteGuruFromState(prev, g.id));
    setConfirmDeleteGuruId(null);
    if (editingGuruId === g.id) {
      resetGuruForm();
    }
    setMasterFeedback({ ok: true, text: `Data guru "${g.namaGuru}" berhasil dihapus.` });
  };

  const resetTaForm = () => {
    setEditingTaId(null);
    setNewTahun('2026/2027');
    setNewSemester('Genap');
  };

  const openEditTa = (ta: TahunAjaran) => {
    setEditingTaId(ta.id);
    setNewTahun(ta.tahun);
    setNewSemester(ta.semester);
    setConfirmDeleteTaId(null);
    setMasterFeedback(null);
  };

  const handleSaveTahunAjaran = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTahun.trim()) return;
    if (editingTaId) {
      onUpdateState((prev) => ({
        ...prev,
        tahunAjaran: prev.tahunAjaran.map((t) =>
          t.id === editingTaId
            ? { ...t, tahun: newTahun.trim(), semester: newSemester }
            : t
        ),
      }));
      setMasterFeedback({
        ok: true,
        text: `Tahun ajaran ${newTahun.trim()} (${newSemester}) berhasil diperbarui.`,
      });
      resetTaForm();
      return;
    }

    const item: TahunAjaran = {
      id: `ta-${Date.now()}`,
      tahun: newTahun.trim(),
      semester: newSemester,
      isActive: false,
    };
    onUpdateState((prev) => ({ ...prev, tahunAjaran: [...prev.tahunAjaran, item] }));
    setMasterFeedback({
      ok: true,
      text: `Tahun ajaran ${item.tahun} (${item.semester}) berhasil ditambahkan.`,
    });
    resetTaForm();
  };

  const handleDeleteTahunAjaran = (ta: TahunAjaran) => {
    const result = deleteTahunAjaranFromState(state, ta.id);
    if (!result.ok || !result.nextState) {
      setConfirmDeleteTaId(null);
      setMasterFeedback({ ok: false, text: result.error || 'Gagal menghapus tahun ajaran.' });
      return;
    }
    onUpdateState((prev) => {
      const res = deleteTahunAjaranFromState(prev, ta.id);
      return res.ok && res.nextState ? res.nextState : prev;
    });
    setConfirmDeleteTaId(null);
    if (editingTaId === ta.id) {
      resetTaForm();
    }
    setMasterFeedback({
      ok: true,
      text: `Tahun ajaran ${ta.tahun} (${ta.semester}) berhasil dihapus.`,
    });
  };

  const handleActivateTa = (taId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      tahunAjaran: prev.tahunAjaran.map((t) => ({ ...t, isActive: t.id === taId })),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'siswa', label: `Siswa (${state.siswa.length})` },
              { id: 'kelas', label: `Kelas (${state.kelas.length})` },
              { id: 'guru', label: `Guru (${state.guru.length})` },
              { id: 'tahun-ajaran', label: `Tahun Ajaran (${state.tahunAjaran.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setMasterFeedback(null);
                setConfirmDeleteSiswaId(null);
                setConfirmDeleteKelasId(null);
                setConfirmDeleteGuruId(null);
                setConfirmDeleteTaId(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'siswa' && !isReadOnly && (
          <button
            type="button"
            onClick={openAddSiswa}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa
          </button>
        )}
      </div>

      {masterFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            masterFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {masterFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 text-rose-700" />
            )}
            <span>{masterFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setMasterFeedback(null)}
            className="text-xs font-semibold opacity-75 hover:opacity-100 shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* SISWA TAB */}
      {subTab === 'siswa' && (
        <div className="space-y-4">
          {showSiswaForm && (
            <form
              onSubmit={handleSaveSiswa}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-display font-semibold text-slate-900">
                  {editingSiswaId ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSiswaForm(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Tutup
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="siswa-nisn" className="block text-xs font-medium text-slate-700 mb-1">
                    NISN
                  </label>
                  <input
                    id="siswa-nisn"
                    type="text"
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="siswa-nama" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Lengkap Siswa
                  </label>
                  <input
                    id="siswa-nama"
                    type="text"
                    value={namaSiswa}
                    onChange={(e) => setNamaSiswa(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="siswa-kelas" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelas
                  </label>
                  <select
                    id="siswa-kelas"
                    value={idKelas}
                    onChange={(e) => setIdKelas(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {state.kelas.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.namaKelas}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="siswa-jk" className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Kelamin
                  </label>
                  <select
                    id="siswa-jk"
                    value={jenisKelamin}
                    onChange={(e) => setJenisKelamin(e.target.value as 'L' | 'P')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="siswa-qr" className="block text-xs font-medium text-slate-700 mb-1">
                    Kode QR Unik
                  </label>
                  <input
                    id="siswa-qr"
                    type="text"
                    value={kodeQr}
                    onChange={(e) => setKodeQr(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="siswa-wa" className="block text-xs font-medium text-slate-700 mb-1">
                    No. WhatsApp Orang Tua
                  </label>
                  <input
                    id="siswa-wa"
                    type="text"
                    value={noWaOrtu}
                    onChange={(e) => setNoWaOrtu(e.target.value)}
                    required
                    placeholder="62812..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Foto Siswa (Otomatis Hapus Latar Belakang / Cut-Out)
                  </label>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{isProcessingPhoto ? 'Memproses Cut-Out...' : 'Unggah Foto Siswa'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Latar foto otomatis dihapus saat diunggah agar menyatu dengan desain kartu pelajar.
                  </p>
                </div>

                {(fotoCutoutUrl || fotoUrl) && (
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-20 rounded-lg border border-slate-200 bg-gradient-to-br from-teal-600 to-blue-700 flex items-end justify-center overflow-hidden">
                      <img
                        src={fotoCutoutUrl || fotoUrl}
                        alt="Pratinjau foto cut-out"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="text-xs text-emerald-700 flex items-center gap-1.5 font-medium">
                      <Sparkles className="w-4 h-4" />
                      Cut-out transparan siap dicetak
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSiswaForm(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  {editingSiswaId ? 'Simpan Perubahan' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          )}

          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama siswa, NISN, atau kode QR..."
                aria-label="Cari siswa"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="filter-kelas-select" className="text-xs font-medium text-slate-600">
                Kelas:
              </label>
              <select
                id="filter-kelas-select"
                value={filterKelas}
                onChange={(e) => setFilterKelas(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">Semua Kelas</option>
                {state.kelas.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.namaKelas}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Student Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Foto</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">NISN</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Kode QR</th>
                    <th className="py-3 px-4">WA Orang Tua</th>
                    {!isReadOnly && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSiswa.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                        Tidak ada siswa yang sesuai dengan pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredSiswa.map((s) => {
                      const kelas = state.kelas.find((k) => k.id === s.idKelas);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-teal-600 to-blue-600 overflow-hidden flex items-end justify-center">
                              {s.fotoCutoutUrl || s.fotoUrl ? (
                                <img
                                  src={s.fotoCutoutUrl || s.fotoUrl}
                                  alt={s.namaSiswa}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <span className="text-xs font-bold text-white pb-2">
                                  {s.namaSiswa.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900">{s.namaSiswa}</div>
                            <div className="text-xs text-slate-500">
                              {s.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-700">
                            {s.nisn}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">{kelas?.namaKelas ?? '-'}</td>
                          <td className="py-2.5 px-4 font-mono-tabular text-xs text-blue-700 font-medium">
                            {s.kodeQr}
                          </td>
                          <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                            {s.noWaOrtu}
                          </td>
                          {!isReadOnly && (
                            <td className="py-2.5 px-4 text-right">
                              {confirmDeleteSiswaId === s.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSiswa(s.id, s.namaSiswa)}
                                    aria-label={`Konfirmasi hapus ${s.namaSiswa}`}
                                    className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                                  >
                                    Hapus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSiswaId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-slate-100"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditSiswa(s)}
                                    aria-label={`Ubah ${s.namaSiswa}`}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSiswaId(s.id)}
                                    aria-label={`Hapus ${s.namaSiswa}`}
                                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* KELAS TAB */}
      {subTab === 'kelas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Kelas</th>
                    <th className="py-3 px-4">Tingkat</th>
                    <th className="py-3 px-4">Wali Kelas</th>
                    <th className="py-3 px-4 text-right">Jumlah Siswa</th>
                    {!isReadOnly && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.kelas.length === 0 ? (
                    <tr>
                      <td colSpan={isReadOnly ? 4 : 5} className="py-8 text-center text-sm text-slate-500">
                        Belum ada data kelas. Tambahkan kelas melalui formulir di samping.
                      </td>
                    </tr>
                  ) : (
                    state.kelas.map((k) => {
                      const wali = state.guru.find((g) => g.id === k.idWaliKelas);
                      const count = state.siswa.filter((s) => s.idKelas === k.id).length;
                      return (
                        <tr key={k.id} className={editingKelasId === k.id ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'}>
                          <td className="py-3 px-4 font-semibold text-slate-900">{k.namaKelas}</td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums">Tingkat {k.tingkat}</td>
                          <td className="py-3 px-4 text-slate-700">{wali?.namaGuru ?? '-'}</td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-800">{count}</td>
                          {!isReadOnly && (
                            <td className="py-3 px-4 text-right">
                              {confirmDeleteKelasId === k.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteKelas(k)}
                                    aria-label={`Konfirmasi hapus Kelas ${k.namaKelas}`}
                                    className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                                  >
                                    Hapus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKelasId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-slate-100"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditKelas(k)}
                                    aria-label={`Ubah Kelas ${k.namaKelas}`}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKelasId(k.id)}
                                    aria-label={`Hapus Kelas ${k.namaKelas}`}
                                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {!isReadOnly && (
            <form
              onSubmit={handleSaveKelas}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-slate-900">
                  {editingKelasId ? 'Ubah Kelas' : 'Tambah Kelas'}
                </h3>
                {editingKelasId && (
                  <button
                    type="button"
                    onClick={resetKelasForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div>
                <label htmlFor="new-kelas-nama" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Kelas
                </label>
                <input
                  id="new-kelas-nama"
                  type="text"
                  value={newNamaKelas}
                  onChange={(e) => setNewNamaKelas(e.target.value)}
                  placeholder="Contoh: V B"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-kelas-tingkat" className="block text-xs font-medium text-slate-700 mb-1">
                  Tingkat
                </label>
                <input
                  id="new-kelas-tingkat"
                  type="text"
                  value={newTingkat}
                  onChange={(e) => setNewTingkat(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-kelas-wali" className="block text-xs font-medium text-slate-700 mb-1">
                  Wali Kelas
                </label>
                <select
                  id="new-kelas-wali"
                  value={newWaliId}
                  onChange={(e) => setNewWaliId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- Belum Ditentukan --</option>
                  {state.guru.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.namaGuru}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                {editingKelasId && (
                  <button
                    type="button"
                    onClick={resetKelasForm}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  {editingKelasId ? 'Simpan Perubahan Kelas' : 'Simpan Kelas'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* GURU TAB */}
      {subTab === 'guru' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Guru</th>
                    <th className="py-3 px-4">NIP</th>
                    <th className="py-3 px-4">No. HP / WA</th>
                    {!isReadOnly && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.guru.length === 0 ? (
                    <tr>
                      <td colSpan={isReadOnly ? 3 : 4} className="py-8 text-center text-sm text-slate-500">
                        Belum ada data guru. Tambahkan guru melalui formulir di samping.
                      </td>
                    </tr>
                  ) : (
                    state.guru.map((g) => (
                      <tr key={g.id} className={editingGuruId === g.id ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'}>
                        <td className="py-3 px-4 font-semibold text-slate-900">{g.namaGuru}</td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">{g.nip}</td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700">{g.noHp}</td>
                        {!isReadOnly && (
                          <td className="py-3 px-4 text-right">
                            {confirmDeleteGuruId === g.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGuru(g)}
                                  aria-label={`Konfirmasi hapus Guru ${g.namaGuru}`}
                                  className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteGuruId(null)}
                                  className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-slate-100"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditGuru(g)}
                                  aria-label={`Ubah Guru ${g.namaGuru}`}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteGuruId(g.id)}
                                  aria-label={`Hapus Guru ${g.namaGuru}`}
                                  className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {!isReadOnly && (
            <form
              onSubmit={handleSaveGuru}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-slate-900">
                  {editingGuruId ? 'Ubah Guru' : 'Tambah Guru'}
                </h3>
                {editingGuruId && (
                  <button
                    type="button"
                    onClick={resetGuruForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div>
                <label htmlFor="new-guru-nip" className="block text-xs font-medium text-slate-700 mb-1">
                  NIP
                </label>
                <input
                  id="new-guru-nip"
                  type="text"
                  value={newNip}
                  onChange={(e) => setNewNip(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="new-guru-nama" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap &amp; Gelar
                </label>
                <input
                  id="new-guru-nama"
                  type="text"
                  value={newNamaGuru}
                  onChange={(e) => setNewNamaGuru(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-guru-hp" className="block text-xs font-medium text-slate-700 mb-1">
                  No. HP
                </label>
                <input
                  id="new-guru-hp"
                  type="text"
                  value={newNoHp}
                  onChange={(e) => setNewNoHp(e.target.value)}
                  placeholder="62812..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div className="flex items-center gap-2">
                {editingGuruId && (
                  <button
                    type="button"
                    onClick={resetGuruForm}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  {editingGuruId ? 'Simpan Perubahan Guru' : 'Simpan Guru'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAHUN AJARAN TAB */}
      {subTab === 'tahun-ajaran' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Tahun Ajaran</th>
                    <th className="py-3 px-4">Semester</th>
                    <th className="py-3 px-4">Status</th>
                    {!isReadOnly && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.tahunAjaran.map((ta) => (
                    <tr key={ta.id} className={editingTaId === ta.id ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'}>
                      <td className="py-3 px-4 font-semibold text-slate-900 tabular-nums">{ta.tahun}</td>
                      <td className="py-3 px-4 text-slate-700">{ta.semester}</td>
                      <td className="py-3 px-4">
                        {ta.isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Aktif
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Arsip</span>
                        )}
                      </td>
                      {!isReadOnly && (
                        <td className="py-3 px-4 text-right">
                          {confirmDeleteTaId === ta.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteTahunAjaran(ta)}
                                aria-label={`Konfirmasi hapus Tahun Ajaran ${ta.tahun} ${ta.semester}`}
                                className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTaId(null)}
                                className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-slate-100"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {!ta.isActive && (
                                <button
                                  type="button"
                                  onClick={() => handleActivateTa(ta.id)}
                                  className="px-2 py-1 text-xs font-semibold text-blue-700 hover:underline mr-1"
                                >
                                  Aktifkan
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditTa(ta)}
                                aria-label={`Ubah Tahun Ajaran ${ta.tahun} ${ta.semester}`}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (ta.isActive || state.tahunAjaran.length <= 1) {
                                    handleDeleteTahunAjaran(ta);
                                  } else {
                                    setConfirmDeleteTaId(ta.id);
                                  }
                                }}
                                aria-label={`Hapus Tahun Ajaran ${ta.tahun} ${ta.semester}`}
                                className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {!isReadOnly && (
            <form
              onSubmit={handleSaveTahunAjaran}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-slate-900">
                  {editingTaId ? 'Ubah Tahun Ajaran' : 'Tambah Tahun Ajaran'}
                </h3>
                {editingTaId && (
                  <button
                    type="button"
                    onClick={resetTaForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div>
                <label htmlFor="new-ta-tahun" className="block text-xs font-medium text-slate-700 mb-1">
                  Tahun
                </label>
                <input
                  id="new-ta-tahun"
                  type="text"
                  value={newTahun}
                  onChange={(e) => setNewTahun(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="new-ta-sem" className="block text-xs font-medium text-slate-700 mb-1">
                  Semester
                </label>
                <select
                  id="new-ta-sem"
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value as 'Ganjil' | 'Genap')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                {editingTaId && (
                  <button
                    type="button"
                    onClick={resetTaForm}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  {editingTaId ? 'Simpan Perubahan Tahun Ajaran' : 'Simpan Tahun Ajaran'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
