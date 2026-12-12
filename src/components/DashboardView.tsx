import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FileBarChart2,
  FileText,
  MapPin,
  Megaphone,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type { SipasState } from '../types/sipas';
import type { NavTabId } from './Sidebar';
import { computeAttendanceMetrics, getBannerMediaList } from '../utils/sipasLogic';
import { TODAY_ISO } from '../data/seedData';

interface DashboardViewProps {
  state: SipasState;
  allowedTabs?: readonly NavTabId[];
  onNavigate: (tab: NavTabId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state, allowedTabs, onNavigate }) => {
  const canOpen = (tab: NavTabId) => !allowedTabs || allowedTabs.includes(tab);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const [bannerIndex, setBannerIndex] = useState(0);
  const metrics = useMemo(
    () => computeAttendanceMetrics(state.siswa, state.absensi, TODAY_ISO),
    [state.siswa, state.absensi]
  );

  // Build 7-day trend array ending on TODAY_ISO
  const sevenDayTrend = useMemo(() => {
    const out: {
      dateIso: string;
      label: string;
      hadir: number;
      terlambat: number;
      izinSakit: number;
      alpa: number;
    }[] = [];
    const base = new Date(`${TODAY_ISO}T08:00:00`);
    const monthShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(base);
      d.setDate(base.getDate() - offset);
      const iso = d.toISOString().slice(0, 10);
      const dayMetrics = computeAttendanceMetrics(state.siswa, state.absensi, iso);
      out.push({
        dateIso: iso,
        label: `${d.getDate()} ${monthShort[d.getMonth()]}`,
        hadir: dayMetrics.hadir,
        terlambat: dayMetrics.terlambat,
        izinSakit: dayMetrics.sakit + dayMetrics.izin,
        alpa: dayMetrics.alpa,
      });
    }
    return out;
  }, [state.siswa, state.absensi]);

  const maxBarValue = Math.max(
    1,
    ...sevenDayTrend.map((d) => Math.max(d.hadir, d.terlambat, d.izinSakit, d.alpa))
  );

  const recentStudents = state.siswa.slice(0, 6).map((s, idx) => {
    const kelas = state.kelas.find((k) => k.id === s.idKelas);
    const todayRec = state.absensi.find(
      (a) => a.idSiswa === s.id && a.tanggal === TODAY_ISO
    );
    return {
      no: idx + 1,
      siswa: s,
      namaKelas: kelas?.namaKelas ?? '-',
      status: todayRec?.status ?? 'Belum Absen',
      jamMasuk: todayRec?.jamMasuk ?? '-',
      metode: todayRec?.metodeAbsen ?? '-',
    };
  });

  // Donut chart geometry (r = 54, circumference = 2 * pi * 54 ≈ 339.29)
  const totalForDonut = Math.max(1, metrics.totalSiswa);
  const r = 54;
  const C = 2 * Math.PI * r;
  const segHadir = (metrics.hadir / totalForDonut) * C;
  const segTerlambat = (metrics.terlambat / totalForDonut) * C;
  const segIzinSakit = ((metrics.sakit + metrics.izin) / totalForDonut) * C;
  const segAlpa = ((metrics.alpa + metrics.belumAbsen) / totalForDonut) * C;

  const bannerItems = useMemo(
    () => getBannerMediaList(state.pengaturan),
    [state.pengaturan]
  );
  const safeBannerIndex = bannerItems.length > 0 ? bannerIndex % bannerItems.length : 0;
  const activeBanner = bannerItems[safeBannerIndex];

  useEffect(() => {
    if (bannerIndex >= bannerItems.length) {
      setBannerIndex(0);
    }
  }, [bannerItems.length, bannerIndex]);

  useEffect(() => {
    if (bannerItems.length <= 1 || !activeBanner) return;
    if (activeBanner.type === 'image') {
      const timer = window.setInterval(() => {
        setBannerIndex((prev) => (prev + 1) % bannerItems.length);
      }, 5000);
      return () => window.clearInterval(timer);
    }
    // Safety fallback for video in case metadata or onEnded doesn't fire
    const fallbackTimer = window.setTimeout(() => {
      setBannerIndex((prev) => (prev + 1) % bannerItems.length);
    }, 30000);
    return () => window.clearTimeout(fallbackTimer);
  }, [bannerItems.length, activeBanner]);

  const runningText =
    state.pengaturan.dashboardRunningText?.trim() ||
    `Selamat datang di SIPAS ${state.pengaturan.namaSekolah} · Gunakan Kartu Pelajar QR untuk pemindaian absensi harian.`;

  return (
    <div className="space-y-6">
      {/* Full-Width Adaptive Banner Carousel (Photo/Video) + Always-Running Text */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="relative w-full h-64 sm:h-96 lg:h-[480px] xl:h-[540px] bg-slate-900 overflow-hidden group">
          {/* Media scales to fill the expanded banner space edge-to-edge */}
          {activeBanner.type === 'video' ? (
            <video
              key={activeBanner.id}
              src={activeBanner.url}
              autoPlay
              muted
              playsInline
              loop={bannerItems.length === 1}
              onEnded={() => {
                if (bannerItems.length > 1) {
                  setBannerIndex((prev) => (prev + 1) % bannerItems.length);
                }
              }}
              className="w-full h-full object-cover object-center block"
            />
          ) : (
            <img
              key={activeBanner.id}
              src={activeBanner.url}
              alt={activeBanner.name || `Banner ${state.pengaturan.namaSekolah}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-fill block transition-opacity duration-500"
            />
          )}

          {/* Multi-media navigation controls when > 1 photo/video */}
          {bannerItems.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Banner sebelumnya"
                onClick={() =>
                  setBannerIndex((prev) => (prev - 1 + bannerItems.length) % bannerItems.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-900/60 text-white hover:bg-slate-900/80 flex items-center justify-center transition-opacity"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Banner berikutnya"
                onClick={() => setBannerIndex((prev) => (prev + 1) % bannerItems.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-900/60 text-white hover:bg-slate-900/80 flex items-center justify-center transition-opacity"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/65 backdrop-blur-xs max-w-[90%]">
                {bannerItems.length <= 10 ? (
                  bannerItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={`Tampilkan banner ${idx + 1}`}
                      onClick={() => setBannerIndex(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === safeBannerIndex ? 'w-5 bg-white' : 'w-2 bg-white/55 hover:bg-white/80'
                      }`}
                    />
                  ))
                ) : (
                  <span className="text-[11px] font-semibold text-white tabular-nums px-1">
                    {safeBannerIndex + 1} / {bannerItems.length}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Always-Running Text directly under the banner */}
        <div
          aria-label="Informasi berjalan sekolah"
          className="bg-slate-900 text-white px-4 py-2.5 flex items-center gap-3 overflow-hidden border-t border-slate-800"
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0">
            <Megaphone className="w-3.5 h-3.5" />
            Info Sekolah
          </span>
          <div className="flex-1 overflow-hidden whitespace-nowrap">
            <div className="sipas-marquee-track text-xs sm:text-sm font-medium text-slate-100">
              <div className="flex items-center shrink-0">
                <span className="pr-14">{runningText}</span>
                <span className="pr-14">{runningText}</span>
              </div>
              <div aria-hidden="true" className="flex items-center shrink-0">
                <span className="pr-14">{runningText}</span>
                <span className="pr-14">{runningText}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Ringkasan Kehadiran Hari Ini" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Total Siswa Terdaftar</p>
            <p className="text-3xl font-display font-bold text-slate-900 tabular-nums">
              {metrics.totalSiswa}
            </p>
            <p className="text-xs text-slate-500">
              {state.kelas.length} rombongan belajar aktif
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Hadir Hari Ini</p>
            <p className="text-3xl font-display font-bold text-emerald-700 tabular-nums">
              {metrics.hadirEfektif}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.persentaseHadir}% kehadiran · {metrics.terlambat} terlambat
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Izin &amp; Sakit</p>
            <p className="text-3xl font-display font-bold text-amber-700 tabular-nums">
              {metrics.sakit + metrics.izin}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.sakit} sakit · {metrics.izin} izin
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Alpa / Belum Absen</p>
            <p className="text-3xl font-display font-bold text-rose-700 tabular-nums">
              {metrics.alpa + metrics.belumAbsen}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.alpa} alpa · {metrics.belumAbsen} belum scan
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* Charts Row: 7-Day Attendance & Status Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 7-Day Grouped Bar Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Grafik Kehadiran 7 Hari Terakhir
              </h3>
              <p className="text-xs text-slate-500">
                {selectedDayIndex !== null
                  ? `${sevenDayTrend[selectedDayIndex].label}: ${sevenDayTrend[selectedDayIndex].hadir} hadir, ${sevenDayTrend[selectedDayIndex].terlambat} terlambat, ${sevenDayTrend[selectedDayIndex].izinSakit} izin/sakit, ${sevenDayTrend[selectedDayIndex].alpa} alpa`
                  : 'Arahkan kursor atau klik batang tanggal untuk melihat rincian'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Hadir
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Terlambat
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" /> Izin/Sakit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Alpa
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 pt-4 pb-1 items-end h-52 border-b border-slate-100">
            {sevenDayTrend.map((day, idx) => {
              const hPct = Math.round((day.hadir / maxBarValue) * 100);
              const tPct = Math.round((day.terlambat / maxBarValue) * 100);
              const iPct = Math.round((day.izinSakit / maxBarValue) * 100);
              const aPct = Math.round((day.alpa / maxBarValue) * 100);
              return (
                <button
                  key={day.dateIso}
                  type="button"
                  onMouseEnter={() => setSelectedDayIndex(idx)}
                  onClick={() => setSelectedDayIndex(idx)}
                  className={`flex flex-col items-center gap-2 h-full justify-end p-1.5 rounded-lg transition-colors ${
                    selectedDayIndex === idx ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-full flex items-end justify-center gap-1 h-36">
                    <div
                      className="w-2.5 bg-blue-600 rounded-t transition-all"
                      style={{ height: `${Math.max(4, hPct)}%` }}
                      title={`Hadir: ${day.hadir}`}
                    />
                    <div
                      className="w-2.5 bg-emerald-500 rounded-t transition-all"
                      style={{ height: `${Math.max(day.terlambat > 0 ? 8 : 2, tPct)}%` }}
                      title={`Terlambat: ${day.terlambat}`}
                    />
                    <div
                      className="w-2.5 bg-amber-500 rounded-t transition-all"
                      style={{ height: `${Math.max(day.izinSakit > 0 ? 8 : 2, iPct)}%` }}
                      title={`Izin/Sakit: ${day.izinSakit}`}
                    />
                    <div
                      className="w-2.5 bg-rose-500 rounded-t transition-all"
                      style={{ height: `${Math.max(day.alpa > 0 ? 8 : 2, aPct)}%` }}
                      title={`Alpa: ${day.alpa}`}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600 tabular-nums whitespace-nowrap">
                    {day.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Kehadiran Donut */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Status Kehadiran Hari Ini
            </h3>
            <p className="text-xs text-slate-500">
              Proporsi kehadiran berdasarkan seluruh siswa terdaftar
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="16"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="16"
                  strokeDasharray={`${segHadir} ${C}`}
                  strokeDashoffset={0}
                />
                <circle
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke="#0B63CE"
                  strokeWidth="16"
                  strokeDasharray={`${segTerlambat} ${C}`}
                  strokeDashoffset={-segHadir}
                />
                <circle
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke="#D97706"
                  strokeWidth="16"
                  strokeDasharray={`${segIzinSakit} ${C}`}
                  strokeDashoffset={-(segHadir + segTerlambat)}
                />
                <circle
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke="#E11D48"
                  strokeWidth="16"
                  strokeDasharray={`${segAlpa} ${C}`}
                  strokeDashoffset={-(segHadir + segTerlambat + segIzinSakit)}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-display font-bold text-slate-900 tabular-nums">
                  {metrics.persentaseHadir}%
                </span>
                <span className="text-[11px] text-slate-500">Hadir</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                  Hadir Tepat Waktu
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">{metrics.hadir}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                  Terlambat
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">{metrics.terlambat}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-600" />
                  Izin / Sakit
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {metrics.izin + metrics.sakit}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-600" />
                  Alpa / Belum Scan
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {metrics.alpa + metrics.belumAbsen}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Gateway WA: {state.pengaturan.waGatewayProvider}</span>
            <span>{state.logPemberitahuan.length} notifikasi terkirim</span>
          </div>
        </div>
      </section>

      {/* Bottom Row: Recent Student Attendance Table & Quick Menu */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Data Kehadiran Siswa Terbaru
              </h3>
              <p className="text-xs text-slate-500">Pembaruan langsung hari ini ({TODAY_ISO})</p>
            </div>
            {canOpen('absensi') && (
              <button
                type="button"
                onClick={() => onNavigate('absensi')}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Kelola Semua Absensi
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">No</th>
                  <th className="py-2.5 px-4">Nama Siswa</th>
                  <th className="py-2.5 px-4">NISN</th>
                  <th className="py-2.5 px-4">Kelas</th>
                  <th className="py-2.5 px-4">Jam</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentStudents.map((row) => (
                  <tr key={row.siswa.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 text-slate-500 tabular-nums">{row.no}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.siswa.namaSiswa}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">{row.siswa.nisn}</td>
                    <td className="py-2.5 px-4 text-slate-700">{row.namaKelas}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">{row.jamMasuk}</td>
                    <td className="py-2.5 px-4">
                      <StatusInlineText status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Menu Cepat */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">Menu Cepat</h3>
            <p className="text-xs text-slate-500">Akses langsung fitur utama sekolah</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {canOpen('data-master') && (
              <button
                type="button"
                onClick={() => onNavigate('data-master')}
                className="flex flex-col items-start gap-2.5 p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Data Siswa</div>
                  <div className="text-xs text-slate-500">Master &amp; foto cut-out</div>
                </div>
              </button>
            )}

            {canOpen('absensi') && (
              <button
                type="button"
                onClick={() => onNavigate('absensi')}
                className="flex flex-col items-start gap-2.5 p-4 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Absensi</div>
                  <div className="text-xs text-slate-500">Scan QR &amp; GPS</div>
                </div>
              </button>
            )}

            {canOpen('kartu-siswa') && (
              <button
                type="button"
                onClick={() => onNavigate('kartu-siswa')}
                className="flex flex-col items-start gap-2.5 p-4 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-amber-600 text-white flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Kartu Siswa</div>
                  <div className="text-xs text-slate-500">
                    {state.activeRole === 'siswa' ? 'Lihat & cetak kartu' : 'Cetak CR-80 / A4'}
                  </div>
                </div>
              </button>
            )}

            {canOpen('laporan') && (
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="flex flex-col items-start gap-2.5 p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                  <FileBarChart2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Laporan</div>
                  <div className="text-xs text-slate-500">Ekspor &amp; Sheets</div>
                </div>
              </button>
            )}
          </div>

          {canOpen('pembelajaran') && (
            <button
              type="button"
              onClick={() => onNavigate('pembelajaran')}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors text-sm font-medium text-slate-800"
            >
              <span className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-700" />
                <span>Jadwal, Tugas &amp; Obrolan Orang Tua</span>
              </span>
              <span className="text-xs text-slate-500 tabular-nums">{state.tugas.length} tugas</span>
            </button>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-slate-700">
              <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="font-medium truncate max-w-[170px]">
                Geofence: {state.pengaturan.radiusMeter}m
              </span>
            </div>
            {canOpen('absensi') && (
              <button
                type="button"
                onClick={() => onNavigate('absensi')}
                className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
              >
                Absensi GPS →
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export const StatusInlineText: React.FC<{ status: string }> = ({ status }) => {
  if (status === 'Hadir') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Hadir
      </span>
    );
  }
  if (status === 'Terlambat') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        Terlambat
      </span>
    );
  }
  if (status === 'Sakit' || status === 'Izin') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <FileText className="w-3.5 h-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  if (status === 'Alpa') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        Alpa
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      {status}
    </span>
  );
};
