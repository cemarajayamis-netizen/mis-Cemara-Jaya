import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  JadwalPelajaran,
  ObrolanOrangTua,
  PengajuanTugas,
  Pengumuman,
  SipasState,
  Tugas,
} from '../types/sipas';
import { TODAY_ISO } from '../data/seedData';
import {
  filterJadwalByKelas,
  filterObrolanOrangTua,
  filterPengumumanByKelas,
} from '../utils/sipasLogic';
import {
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
  formatNilaiTugasWaMessage,
  formatObrolanWaMessage,
  formatPengumumanWaMessage,
  formatTugasInfoWaMessage,
  formatTugasSubmitWaMessage,
  getSafeWhatsAppGroupUrl,
} from '../utils/whatsapp';

interface PembelajaranViewProps {
  state: SipasState;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
}

type LearnTab = 'jadwal' | 'tugas' | 'pengumuman' | 'obrolan';

export const PembelajaranView: React.FC<PembelajaranViewProps> = ({ state, onUpdateState }) => {
  const [tab, setTab] = useState<LearnTab>('jadwal');

  // Jadwal filter & form
  const [filterJadwalKelas, setFilterJadwalKelas] = useState<string>('all');
  const [jdwKelas, setJdwKelas] = useState(state.kelas[0]?.id ?? '');
  const [jdwHari, setJdwHari] = useState<JadwalPelajaran['hari']>('Senin');
  const [jdwMulai, setJdwMulai] = useState('10:45');
  const [jdwSelesai, setJdwSelesai] = useState('12:00');
  const [jdwMapel, setJdwMapel] = useState('');
  const [jdwGuru, setJdwGuru] = useState(state.guru[0]?.namaGuru ?? '');
  const [jdwRuang, setJdwRuang] = useState('');

  // Tugas form
  const [tgsJudul, setTgsJudul] = useState('');
  const [tgsMapel, setTgsMapel] = useState('');
  const [tgsKelas, setTgsKelas] = useState(state.kelas[0]?.id ?? '');
  const [tgsTenggat, setTgsTenggat] = useState('2026-12-10');
  const [tgsDesc, setTgsDesc] = useState('');

  // Pengajuan / submit task
  const [submitNotes, setSubmitNotes] = useState<Record<string, string>>({});
  const [submitStudentIds, setSubmitStudentIds] = useState<Record<string, string>>({});

  // Pengumuman filter & form
  const [filterAnnKelas, setFilterAnnKelas] = useState<string>('all');
  const [annJudul, setAnnJudul] = useState('');
  const [annIsi, setAnnIsi] = useState('');
  const [annKelas, setAnnKelas] = useState<string>('all');
  const [annTarget, setAnnTarget] = useState<Pengumuman['targetRole']>('Semua');

  // Obrolan Orang Tua (per kelas & per siswa)
  const [chatScope, setChatScope] = useState<'kelas' | 'siswa'>('kelas');
  const [chatKelasId, setChatKelasId] = useState(state.kelas[0]?.id ?? '');
  const [chatSiswaId, setChatSiswaId] = useState(state.siswa[0]?.id ?? '');
  const [chatMessage, setChatMessage] = useState('');

  const canManage = state.activeRole === 'admin' || state.activeRole === 'guru';

  const effectiveJdwKelas = state.kelas.some((k) => k.id === jdwKelas)
    ? jdwKelas
    : (state.kelas[0]?.id ?? '');
  const effectiveChatKelasId = state.kelas.some((k) => k.id === chatKelasId)
    ? chatKelasId
    : (state.kelas[0]?.id ?? '');

  const studentsInChatClass = useMemo(
    () =>
      effectiveChatKelasId
        ? state.siswa.filter((s) => s.idKelas === effectiveChatKelasId)
        : state.siswa,
    [state.siswa, effectiveChatKelasId]
  );

  const effectiveChatSiswaId = studentsInChatClass.some((s) => s.id === chatSiswaId)
    ? chatSiswaId
    : (studentsInChatClass[0]?.id ?? state.siswa[0]?.id ?? '');

  const filteredJadwal = useMemo(
    () => filterJadwalByKelas(state.jadwal, filterJadwalKelas),
    [state.jadwal, filterJadwalKelas]
  );

  const filteredPengumuman = useMemo(
    () => filterPengumumanByKelas(state.pengumuman, filterAnnKelas),
    [state.pengumuman, filterAnnKelas]
  );

  const visibleChatMessages = useMemo(
    () =>
      filterObrolanOrangTua({
        messages: state.obrolanOrangTua,
        scope: chatScope,
        kelasId: effectiveChatKelasId,
        siswaId: effectiveChatSiswaId,
      }),
    [state.obrolanOrangTua, chatScope, effectiveChatKelasId, effectiveChatSiswaId]
  );

  const handleSelectJadwalFilter = (kelasId: string) => {
    setFilterJadwalKelas(kelasId);
    if (kelasId !== 'all') {
      setJdwKelas(kelasId);
    }
  };

  const handleSelectAnnFilter = (kelasId: string) => {
    setFilterAnnKelas(kelasId);
    setAnnKelas(kelasId);
  };

  const handleAddJadwal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jdwMapel.trim() || !effectiveJdwKelas) return;
    const kelasNama = state.kelas.find((k) => k.id === effectiveJdwKelas)?.namaKelas ?? '';
    const item: JadwalPelajaran = {
      id: `jdw-${Date.now()}`,
      idKelas: effectiveJdwKelas,
      hari: jdwHari,
      jamMulai: jdwMulai,
      jamSelesai: jdwSelesai,
      mataPelajaran: jdwMapel.trim(),
      namaGuru: jdwGuru || state.guru[0]?.namaGuru || 'Wali Kelas',
      ruang: jdwRuang.trim() || `Ruang ${kelasNama}`,
    };
    onUpdateState((prev) => ({ ...prev, jadwal: [...prev.jadwal, item] }));
    setJdwMapel('');
    setJdwRuang('');
  };

  const handleDeleteJadwal = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      jadwal: prev.jadwal.filter((j) => j.id !== id),
    }));
  };

  const handleAddTugas = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgsJudul.trim() || !tgsMapel.trim()) return;
    const item: Tugas = {
      id: `tgs-${Date.now()}`,
      idKelas: tgsKelas,
      judul: tgsJudul.trim(),
      mataPelajaran: tgsMapel.trim(),
      deskripsi: tgsDesc.trim() || 'Kerjakan sesuai instruksi guru.',
      tenggat: tgsTenggat,
      namaGuru: state.guru[0]?.namaGuru ?? 'Wali Kelas',
    };
    onUpdateState((prev) => ({ ...prev, tugas: [item, ...prev.tugas] }));
    setTgsJudul('');
    setTgsMapel('');
    setTgsDesc('');
  };

  const handleSubmitTugas = (idTugas: string, defaultSiswaId?: string) => {
    const note = (submitNotes[idTugas] ?? '').trim();
    if (!note) return;
    const siswaId = submitStudentIds[idTugas] || defaultSiswaId || state.siswa[0]?.id || 's1';
    const item: PengajuanTugas = {
      id: `pgj-${Date.now()}`,
      idTugas,
      idSiswa: siswaId,
      catatan: note,
      status: 'Dikumpulkan',
      waktuKumpul: `${TODAY_ISO} ${new Date().toTimeString().slice(0, 5)}`,
    };
    onUpdateState((prev) => ({ ...prev, pengajuan: [item, ...prev.pengajuan] }));
    setSubmitNotes((prev) => ({ ...prev, [idTugas]: '' }));
  };

  const handleGradePengajuan = (idPengajuan: string, nilai: number) => {
    onUpdateState((prev) => ({
      ...prev,
      pengajuan: prev.pengajuan.map((p) =>
        p.id === idPengajuan ? { ...p, status: 'Dinilai', nilai } : p
      ),
    }));
  };

  const handleAddPengumuman = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annJudul.trim() || !annIsi.trim()) return;
    const item: Pengumuman = {
      id: `ann-${Date.now()}`,
      idKelas: annKelas || 'all',
      judul: annJudul.trim(),
      isi: annIsi.trim(),
      targetRole: annTarget,
      penulis: state.pengguna.find((u) => u.role === state.activeRole)?.namaLengkap ?? 'Admin Sekolah',
      tanggal: TODAY_ISO,
    };
    onUpdateState((prev) => ({ ...prev, pengumuman: [item, ...prev.pengumuman] }));
    setAnnJudul('');
    setAnnIsi('');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;
    if (chatScope === 'kelas' && !effectiveChatKelasId) return;
    if (chatScope === 'siswa' && !effectiveChatSiswaId) return;

    const senderRole: ObrolanOrangTua['peranPengirim'] =
      state.activeRole === 'ortu' ? 'ortu' : state.activeRole === 'guru' ? 'guru' : 'admin';
    const senderName =
      state.pengguna.find((u) => u.role === state.activeRole)?.namaLengkap ?? 'Wali Kelas';
    const targetStudent = state.siswa.find((s) => s.id === effectiveChatSiswaId);

    const msg: ObrolanOrangTua = {
      id: `chat-${Date.now()}`,
      idSiswa: chatScope === 'kelas' ? '' : effectiveChatSiswaId,
      idKelas: chatScope === 'kelas' ? effectiveChatKelasId : (targetStudent?.idKelas ?? effectiveChatKelasId),
      pengirim: senderName,
      peranPengirim: senderRole,
      pesan: chatMessage.trim(),
      waktu: `${TODAY_ISO} ${new Date().toTimeString().slice(0, 5)}`,
    };
    onUpdateState((prev) => ({ ...prev, obrolanOrangTua: [...prev.obrolanOrangTua, msg] }));
    setChatMessage('');
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        {(
          [
            { id: 'jadwal', label: 'Jadwal Pelajaran', icon: <Calendar className="w-3.5 h-3.5" /> },
            { id: 'tugas', label: 'Tugas & Pengajuan', icon: <BookOpen className="w-3.5 h-3.5" /> },
            { id: 'pengumuman', label: 'Pengumuman', icon: <Megaphone className="w-3.5 h-3.5" /> },
            { id: 'obrolan', label: 'Obrolan Orang Tua', icon: <MessageSquare className="w-3.5 h-3.5" /> },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* JADWAL */}
      {tab === 'jadwal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Filter Jadwal per Kelas:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectJadwalFilter('all')}
                  aria-pressed={filterJadwalKelas === 'all'}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                    filterJadwalKelas === 'all'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Semua Kelas ({state.jadwal.length})
                </button>
                {state.kelas.map((k) => {
                  const count = state.jadwal.filter((j) => j.idKelas === k.id).length;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => handleSelectJadwalFilter(k.id)}
                      aria-pressed={filterJadwalKelas === k.id}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                        filterJadwalKelas === k.id
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {k.namaKelas} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Hari</th>
                      <th className="py-3 px-4">Jam</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Mata Pelajaran</th>
                      <th className="py-3 px-4">Pengampu</th>
                      <th className="py-3 px-4">Ruang</th>
                      {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredJadwal.map((j) => {
                      const kelas = state.kelas.find((k) => k.id === j.idKelas);
                      return (
                        <tr key={j.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-medium text-slate-900">{j.hari}</td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                            {j.jamMulai} – {j.jamSelesai}
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium">
                            {kelas?.namaKelas ?? '-'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {j.mataPelajaran}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{j.namaGuru}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">{j.ruang}</td>
                          {canManage && (
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteJadwal(j.id)}
                                aria-label={`Hapus jadwal ${j.mataPelajaran} ${kelas?.namaKelas ?? ''}`}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {filteredJadwal.length === 0 && (
                      <tr>
                        <td
                          colSpan={canManage ? 7 : 6}
                          className="py-8 text-center text-xs text-slate-500"
                        >
                          Belum ada jadwal pelajaran untuk kelas ini. Tambahkan jadwal melalui formulir di samping.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {canManage && (
            <form
              onSubmit={handleAddJadwal}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 h-fit"
            >
              <h3 className="text-base font-display font-semibold text-slate-900">
                Tambah Jadwal Pelajaran
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="jdw-kelas" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelas
                  </label>
                  <select
                    id="jdw-kelas"
                    value={effectiveJdwKelas}
                    onChange={(e) => setJdwKelas(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    {state.kelas.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.namaKelas}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="jdw-hari" className="block text-xs font-medium text-slate-700 mb-1">
                    Hari
                  </label>
                  <select
                    id="jdw-hari"
                    value={jdwHari}
                    onChange={(e) => setJdwHari(e.target.value as JadwalPelajaran['hari'])}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    {(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="jdw-mulai" className="block text-xs font-medium text-slate-700 mb-1">
                    Mulai
                  </label>
                  <input
                    id="jdw-mulai"
                    type="time"
                    value={jdwMulai}
                    onChange={(e) => setJdwMulai(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="jdw-selesai" className="block text-xs font-medium text-slate-700 mb-1">
                    Selesai
                  </label>
                  <input
                    id="jdw-selesai"
                    type="time"
                    value={jdwSelesai}
                    onChange={(e) => setJdwSelesai(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="jdw-mapel" className="block text-xs font-medium text-slate-700 mb-1">
                  Mata Pelajaran
                </label>
                <input
                  id="jdw-mapel"
                  type="text"
                  value={jdwMapel}
                  onChange={(e) => setJdwMapel(e.target.value)}
                  required
                  placeholder="Contoh: Bahasa Inggris"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="jdw-guru" className="block text-xs font-medium text-slate-700 mb-1">
                    Guru Pengampu
                  </label>
                  <select
                    id="jdw-guru"
                    value={jdwGuru}
                    onChange={(e) => setJdwGuru(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    {state.guru.map((g) => (
                      <option key={g.id} value={g.namaGuru}>
                        {g.namaGuru}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="jdw-ruang" className="block text-xs font-medium text-slate-700 mb-1">
                    Ruang Kelas
                  </label>
                  <input
                    id="jdw-ruang"
                    type="text"
                    value={jdwRuang}
                    onChange={(e) => setJdwRuang(e.target.value)}
                    placeholder={`Ruang ${state.kelas.find((k) => k.id === effectiveJdwKelas)?.namaKelas ?? ''}`}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Simpan Jadwal
              </button>
            </form>
          )}
        </div>
      )}

      {/* TUGAS & PENGAJUAN */}
      {tab === 'tugas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            {state.tugas.map((t) => {
              const kelas = state.kelas.find((k) => k.id === t.idKelas);
              const submissions = state.pengajuan.filter((p) => p.idTugas === t.id);
              const classStudents = state.siswa.filter((s) => s.idKelas === t.idKelas);
              const selectableStudents = classStudents.length > 0 ? classStudents : state.siswa;
              const activeSubmitSiswaId =
                submitStudentIds[t.id] && selectableStudents.some((s) => s.id === submitStudentIds[t.id])
                  ? submitStudentIds[t.id]
                  : (selectableStudents[0]?.id ?? '');
              const activeSubmitSiswa = selectableStudents.find((s) => s.id === activeSubmitSiswaId);
              const submitWaUrl = buildWhatsAppUrl(
                state.pengaturan.noWaSekolah,
                formatTugasSubmitWaMessage({
                  schoolName: state.pengaturan.namaSekolah,
                  kelasNama: kelas?.namaKelas,
                  mapel: t.mataPelajaran,
                  judul: t.judul,
                  tenggat: t.tenggat,
                  siswaNama: activeSubmitSiswa?.namaSiswa ?? 'Siswa',
                  catatan: submitNotes[t.id],
                })
              );
              const shareTaskWaUrl = buildWhatsAppShareUrl(
                formatTugasInfoWaMessage({
                  schoolName: state.pengaturan.namaSekolah,
                  kelasNama: kelas?.namaKelas,
                  mapel: t.mataPelajaran,
                  judul: t.judul,
                  tenggat: t.tenggat,
                  deskripsi: t.deskripsi,
                  namaGuru: t.namaGuru,
                })
              );
              const classGroupUrl = getSafeWhatsAppGroupUrl(
                state.pengaturan.waGroupLinksByKelas?.[t.idKelas]
              );

              return (
                <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span>{t.mataPelajaran}</span>
                        <span aria-hidden="true">·</span>
                        <span>Kelas {kelas?.namaKelas ?? '-'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Tenggat {t.tenggat}</span>
                      </div>
                      <h4 className="text-base font-display font-semibold text-slate-900">{t.judul}</h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-600">{t.namaGuru}</span>
                      {canManage && (
                        <a
                          href={shareTaskWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>Bagikan ke WA</span>
                        </a>
                      )}
                      {classGroupUrl && (
                        <a
                          href={classGroupUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                        >
                          <span>Grup WA</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600">{t.deskripsi}</p>

                  {/* Submission input */}
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label={`Pilih siswa untuk tugas ${t.judul}`}
                      value={activeSubmitSiswaId}
                      onChange={(e) =>
                        setSubmitStudentIds((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white sm:max-w-[160px]"
                    >
                      {selectableStudents.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.namaSiswa}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={submitNotes[t.id] ?? ''}
                      onChange={(e) =>
                        setSubmitNotes((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Tulis catatan pengumpulan tugas siswa..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubmitTugas(t.id, activeSubmitSiswaId)}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 whitespace-nowrap shrink-0"
                    >
                      Kumpulkan Tugas
                    </button>
                    {submitWaUrl && (
                      <a
                        href={submitWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Kirim via WA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {submissions.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <div className="text-xs font-semibold text-slate-700">
                        Pengajuan Masuk ({submissions.length})
                      </div>
                      <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
                        {submissions.map((sub) => {
                          const s = state.siswa.find((st) => st.id === sub.idSiswa);
                          const parentGradeWaUrl = buildWhatsAppUrl(
                            s?.noWaOrtu,
                            formatNilaiTugasWaMessage({
                              schoolName: state.pengaturan.namaSekolah,
                              siswaNama: s?.namaSiswa ?? 'Siswa',
                              judul: t.judul,
                              status: sub.status,
                              nilai: sub.nilai,
                              catatan: sub.catatan,
                            })
                          );
                          return (
                            <div
                              key={sub.id}
                              className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {s?.namaSiswa ?? 'Siswa'}
                                </span>
                                <span className="text-slate-500"> · {sub.catatan}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono-tabular text-slate-600">
                                  {sub.status === 'Dinilai' ? `Nilai: ${sub.nilai}` : 'Menunggu nilai'}
                                </span>
                                {canManage && sub.status !== 'Dinilai' && (
                                  <button
                                    type="button"
                                    onClick={() => handleGradePengajuan(sub.id, 90)}
                                    className="text-blue-700 font-semibold hover:underline"
                                  >
                                    Beri Nilai 90
                                  </button>
                                )}
                                {canManage && parentGradeWaUrl && (
                                  <a
                                    href={parentGradeWaUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>WA Ortu</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canManage && (
            <form
              onSubmit={handleAddTugas}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 h-fit"
            >
              <h3 className="text-base font-display font-semibold text-slate-900">Buat Tugas Baru</h3>
              <div>
                <label htmlFor="tgs-judul" className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Tugas
                </label>
                <input
                  id="tgs-judul"
                  type="text"
                  value={tgsJudul}
                  onChange={(e) => setTgsJudul(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tgs-mapel" className="block text-xs font-medium text-slate-700 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    id="tgs-mapel"
                    type="text"
                    value={tgsMapel}
                    onChange={(e) => setTgsMapel(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tgs-kelas" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelas
                  </label>
                  <select
                    id="tgs-kelas"
                    value={tgsKelas}
                    onChange={(e) => setTgsKelas(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    {state.kelas.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.namaKelas}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="tgs-tenggat" className="block text-xs font-medium text-slate-700 mb-1">
                  Tenggat
                </label>
                <input
                  id="tgs-tenggat"
                  type="date"
                  value={tgsTenggat}
                  onChange={(e) => setTgsTenggat(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="tgs-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Instruksi
                </label>
                <textarea
                  id="tgs-desc"
                  rows={3}
                  value={tgsDesc}
                  onChange={(e) => setTgsDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Terbitkan Tugas
              </button>
            </form>
          )}
        </div>
      )}

      {/* PENGUMUMAN */}
      {tab === 'pengumuman' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Filter Pengumuman per Kelas:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectAnnFilter('all')}
                  aria-pressed={filterAnnKelas === 'all'}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                    filterAnnKelas === 'all'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Semua Kelas
                </button>
                {state.kelas.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => handleSelectAnnFilter(k.id)}
                    aria-pressed={filterAnnKelas === k.id}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      filterAnnKelas === k.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {k.namaKelas}
                  </button>
                ))}
              </div>
            </div>

            {filteredPengumuman.map((ann) => {
              const targetKelas =
                ann.idKelas && ann.idKelas !== 'all'
                  ? state.kelas.find((k) => k.id === ann.idKelas)
                  : undefined;
              const targetLabel = targetKelas ? `Kelas ${targetKelas.namaKelas}` : 'Semua Kelas';
              const shareAnnUrl = buildWhatsAppShareUrl(
                formatPengumumanWaMessage({
                  schoolName: state.pengaturan.namaSekolah,
                  targetLabel,
                  judul: ann.judul,
                  isi: ann.isi,
                  penulis: ann.penulis,
                  tanggal: ann.tanggal,
                })
              );
              const classGroupUrl = targetKelas
                ? getSafeWhatsAppGroupUrl(state.pengaturan.waGroupLinksByKelas?.[targetKelas.id])
                : null;
              const askSchoolUrl = buildWhatsAppUrl(
                state.pengaturan.noWaSekolah,
                `[${state.pengaturan.namaSekolah}] Halo, saya ingin bertanya mengenai pengumuman "${ann.judul}" (${targetLabel}).`
              );
              return (
                <article key={ann.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        targetKelas
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {targetLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Target: {ann.targetRole}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{ann.tanggal}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ann.penulis}</span>
                  </div>
                  <h4 className="text-base font-display font-semibold text-slate-900">{ann.judul}</h4>
                  <p className="text-sm text-slate-600 leading-relaxed">{ann.isi}</p>
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <a
                      href={shareAnnUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Bagikan via WA</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {classGroupUrl && (
                      <a
                        href={classGroupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                      >
                        <span>Buka Grup WA {targetKelas?.namaKelas}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {!canManage && askSchoolUrl && (
                      <a
                        href={askSchoolUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                      >
                        <span>Tanya ke WA Sekolah</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
            {filteredPengumuman.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                Belum ada pengumuman untuk kelas ini.
              </div>
            )}
          </div>

          {canManage && (
            <form
              onSubmit={handleAddPengumuman}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 h-fit"
            >
              <h3 className="text-base font-display font-semibold text-slate-900">
                Buat Pengumuman
              </h3>
              <div>
                <label htmlFor="ann-judul" className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Pengumuman
                </label>
                <input
                  id="ann-judul"
                  type="text"
                  value={annJudul}
                  onChange={(e) => setAnnJudul(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ann-kelas" className="block text-xs font-medium text-slate-700 mb-1">
                    Target Kelas
                  </label>
                  <select
                    id="ann-kelas"
                    value={annKelas}
                    onChange={(e) => setAnnKelas(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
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
                  <label htmlFor="ann-target" className="block text-xs font-medium text-slate-700 mb-1">
                    Target Penerima
                  </label>
                  <select
                    id="ann-target"
                    value={annTarget}
                    onChange={(e) => setAnnTarget(e.target.value as Pengumuman['targetRole'])}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="Semua">Semua Warga</option>
                    <option value="Guru">Guru &amp; Wali</option>
                    <option value="Siswa">Siswa</option>
                    <option value="Ortu">Orang Tua</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="ann-isi" className="block text-xs font-medium text-slate-700 mb-1">
                  Isi Pengumuman
                </label>
                <textarea
                  id="ann-isi"
                  rows={4}
                  value={annIsi}
                  onChange={(e) => setAnnIsi(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Publikasikan Pengumuman
              </button>
            </form>
          )}
        </div>
      )}

      {/* OBROLAN ORANG TUA */}
      {tab === 'obrolan' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Obrolan Wali Kelas &amp; Orang Tua
              </h3>
              <p className="text-xs text-slate-500">
                Komunikasi langsung per kelas maupun per siswa terkait perkembangan kehadiran dan belajar
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setChatScope('kelas')}
                  aria-pressed={chatScope === 'kelas'}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    chatScope === 'kelas'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Kelas
                </button>
                <button
                  type="button"
                  onClick={() => setChatScope('siswa')}
                  aria-pressed={chatScope === 'siswa'}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    chatScope === 'siswa'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Siswa
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="chat-kelas-select" className="text-xs font-medium text-slate-600">
                  Kelas:
                </label>
                <select
                  id="chat-kelas-select"
                  value={effectiveChatKelasId}
                  onChange={(e) => setChatKelasId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                >
                  {state.kelas.map((k) => (
                    <option key={k.id} value={k.id}>
                      Kelas {k.namaKelas}
                    </option>
                  ))}
                </select>
              </div>

              {chatScope === 'siswa' && (
                <div className="flex items-center gap-1.5">
                  <label htmlFor="chat-siswa-select" className="text-xs font-medium text-slate-600">
                    Siswa:
                  </label>
                  <select
                    id="chat-siswa-select"
                    value={effectiveChatSiswaId}
                    onChange={(e) => setChatSiswaId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                  >
                    {studentsInChatClass.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.namaSiswa}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {(() => {
            const activeKelasObj = state.kelas.find((k) => k.id === effectiveChatKelasId);
            const activeSiswaObj = state.siswa.find((s) => s.id === effectiveChatSiswaId);
            const senderName =
              state.pengguna.find((u) => u.role === state.activeRole)?.namaLengkap ??
              (state.activeRole === 'ortu' ? 'Orang Tua / Wali' : 'Wali Kelas');
            const scopeLabel =
              chatScope === 'kelas'
                ? `Grup Orang Tua Kelas ${activeKelasObj?.namaKelas ?? '-'}`
                : `Percakapan Orang Tua · ${activeSiswaObj?.namaSiswa ?? '-'} (Kelas ${activeKelasObj?.namaKelas ?? '-'})`;
            const draftMsgText = formatObrolanWaMessage({
              schoolName: state.pengaturan.namaSekolah,
              scopeLabel,
              pengirim: senderName,
              pesan: chatMessage.trim() || visibleChatMessages[visibleChatMessages.length - 1]?.pesan,
            });
            const classGroupUrl = getSafeWhatsAppGroupUrl(
              state.pengaturan.waGroupLinksByKelas?.[effectiveChatKelasId]
            );
            const directParentUrl =
              chatScope === 'siswa'
                ? buildWhatsAppUrl(activeSiswaObj?.noWaOrtu, draftMsgText)
                : null;
            const directSchoolUrl = buildWhatsAppUrl(state.pengaturan.noWaSekolah, draftMsgText);
            const composerWaUrl = canManage
              ? chatScope === 'siswa'
                ? directParentUrl
                : buildWhatsAppShareUrl(draftMsgText)
              : directSchoolUrl;
            const composerWaLabel = canManage
              ? chatScope === 'siswa'
                ? 'Kirim ke WA Ortu'
                : 'Bagikan ke WA'
              : 'Kirim ke WA Sekolah';

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-700">
                      {chatScope === 'kelas'
                        ? `Saluran Grup Orang Tua · Kelas ${activeKelasObj?.namaKelas ?? '-'}`
                        : `Percakapan Orang Tua · ${activeSiswaObj?.namaSiswa ?? '-'} (Kelas ${activeKelasObj?.namaKelas ?? '-'})`}
                    </span>
                    {chatScope === 'siswa' && activeSiswaObj?.noWaOrtu && (
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        · WA Ortu: {activeSiswaObj.noWaOrtu}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {chatScope === 'kelas' && classGroupUrl && (
                      <a
                        href={classGroupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>Buka Grup WA Kelas</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {composerWaUrl && (
                      <a
                        href={composerWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>{composerWaLabel}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <span className="text-slate-500 font-mono-tabular">
                      {visibleChatMessages.length} pesan
                    </span>
                  </div>
                </div>

                {chatScope === 'kelas' && canManage && studentsInChatClass.length > 0 && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <summary className="text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      Hubungi langsung WA Orang Tua Kelas {activeKelasObj?.namaKelas ?? ''} ({studentsInChatClass.length} siswa)
                    </summary>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {studentsInChatClass.map((st) => {
                        const url = buildWhatsAppUrl(
                          st.noWaOrtu,
                          formatObrolanWaMessage({
                            schoolName: state.pengaturan.namaSekolah,
                            scopeLabel: `Info Kelas ${activeKelasObj?.namaKelas ?? ''} · Ananda ${st.namaSiswa}`,
                            pengirim: senderName,
                            pesan: chatMessage.trim() || visibleChatMessages[visibleChatMessages.length - 1]?.pesan,
                          })
                        );
                        if (!url) return null;
                        return (
                          <a
                            key={st.id}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50"
                          >
                            <MessageCircle className="w-3 h-3 text-emerald-700" />
                            <span>{st.namaSiswa}</span>
                          </a>
                        );
                      })}
                    </div>
                  </details>
                )}

                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {visibleChatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-xl border text-sm ${
                        m.peranPengirim === 'ortu'
                          ? 'bg-emerald-50/50 border-emerald-200 ml-0 sm:ml-10'
                          : 'bg-slate-50 border-slate-200 mr-0 sm:mr-10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                        <span className="font-semibold text-slate-800">{m.pengirim}</span>
                        <span className="font-mono-tabular">{m.waktu}</span>
                      </div>
                      <p className="text-slate-700">{m.pesan}</p>
                    </div>
                  ))}
                  {visibleChatMessages.length === 0 && (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      {chatScope === 'kelas'
                        ? 'Belum ada pesan untuk grup orang tua kelas ini. Mulai obrolan kelas di bawah.'
                        : 'Belum ada pesan untuk siswa ini. Mulai percakapan di bawah.'}
                    </p>
                  )}
                </div>

                <form onSubmit={handleSendChat} className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={chatMessage}
                    onChange={(e) => setChatMessage(e.target.value)}
                    placeholder={
                      chatScope === 'kelas'
                        ? `Tulis pesan untuk orang tua Kelas ${activeKelasObj?.namaKelas ?? ''}...`
                        : 'Tulis pesan untuk orang tua / wali siswa...'
                    }
                    aria-label="Tulis pesan obrolan orang tua"
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Kirim
                  </button>
                  {composerWaUrl && (
                    <a
                      href={composerWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Via WA</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </form>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};
