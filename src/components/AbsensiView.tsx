import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  MessageCircle,
  QrCode,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AbsensiRecord,
  AttendanceMethod,
  PermintaanCuti,
  SipasState,
} from '../types/sipas';
import {
  autoMarkAlpaForDate,
  groupStudentsByClass,
  processQrScan,
} from '../utils/sipasLogic';
import {
  buildWhatsAppUrl,
  formatAbsensiWaMessage,
  formatIzinWaMessage,
  normalizeWhatsAppNumber,
} from '../utils/whatsapp';
import { TODAY_ISO } from '../data/seedData';
import { StatusInlineText } from './DashboardView';
import { GpsAttendanceCard } from './GpsAttendanceCard';

interface AbsensiViewProps {
  state: SipasState;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
}

type AbsensiSubTab = 'scan' | 'gps' | 'izin' | 'manual' | 'log-wa';

export const AbsensiView: React.FC<AbsensiViewProps> = ({ state, onUpdateState }) => {
  const [subTab, setSubTab] = useState<AbsensiSubTab>('scan');
  const [qrInput, setQrInput] = useState('');
  const [scanTime, setScanTime] = useState('07:08');
  const [scanDate, setScanDate] = useState(TODAY_ISO);
  const [scanMethod, setScanMethod] = useState<AttendanceMethod>('QR');
  const [quickScanKelas, setQuickScanKelas] = useState<string>('all');
  const [scanFeedback, setScanFeedback] = useState<{
    ok: boolean;
    text: string;
    waUrl?: string;
    waLabel?: string;
  } | null>(null);

  // Camera QR scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Leave request form state
  const [cutiSiswaId, setCutiSiswaId] = useState(state.siswa[0]?.id ?? '');
  const [cutiJenis, setCutiJenis] = useState<'Sakit' | 'Izin'>('Sakit');
  const [cutiTanggal, setCutiTanggal] = useState(TODAY_ISO);
  const [cutiAlasan, setCutiAlasan] = useState('');
  const [cutiBuktiUrl, setCutiBuktiUrl] = useState<string | undefined>(undefined);

  // Manual entry state
  const [manualSiswaId, setManualSiswaId] = useState(state.siswa[0]?.id ?? '');
  const [manualStatus, setManualStatus] = useState<AbsensiRecord['status']>('Hadir');
  const [manualKet, setManualKet] = useState('');

  const activeTaId = state.tahunAjaran.find((t) => t.isActive)?.id ?? state.tahunAjaran[0]?.id ?? 'ta-2026-1';
  const canVerifyLeave = state.activeRole === 'admin' || state.activeRole === 'guru';

  const studentsByClass = useMemo(
    () => groupStudentsByClass(state.siswa, state.kelas),
    [state.siswa, state.kelas]
  );

  const visibleClassGroups = useMemo(
    () =>
      quickScanKelas === 'all'
        ? studentsByClass
        : studentsByClass.filter((g) => g.kelasId === quickScanKelas),
    [studentsByClass, quickScanKelas]
  );

  // Camera QR polling loop
  useEffect(() => {
    if (!cameraActive) return;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let cancelled = false;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        timerId = window.setInterval(() => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || video.readyState < 2) return;
          canvas.width = video.videoWidth || 320;
          canvas.height = video.videoHeight || 240;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imgData.data, imgData.width, imgData.height);
          if (code?.data) {
            setQrInput(code.data);
            executeScan(code.data, 'QR');
            setCameraActive(false);
          }
        }, 350);
      } catch {
        setScanFeedback({
          ok: false,
          text: 'Kamera tidak tersedia atau izin ditolak. Gunakan unggah gambar QR atau input kode QR.',
        });
        setCameraActive(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive]);

  const executeScan = (kode: string, metode: AttendanceMethod) => {
    const outcome = processQrScan({
      kodeQr: kode,
      tanggal: scanDate,
      waktuHHmm: scanTime,
      metode,
      siswaList: state.siswa,
      absensiList: state.absensi,
      pengaturanJam: state.pengaturanJam,
      activeTaId,
      schoolName: state.pengaturan.namaSekolah,
    });

    if (!outcome.ok || !outcome.record) {
      setScanFeedback({ ok: false, text: outcome.error || 'Gagal memproses absensi.' });
      return;
    }

    onUpdateState((prev) => {
      const existsIdx = prev.absensi.findIndex((a) => a.id === outcome.record!.id);
      const nextAbsensi =
        existsIdx >= 0
          ? prev.absensi.map((a, idx) => (idx === existsIdx ? outcome.record! : a))
          : [outcome.record!, ...prev.absensi];
      return {
        ...prev,
        absensi: nextAbsensi,
        logPemberitahuan: outcome.notification
          ? [outcome.notification, ...prev.logPemberitahuan]
          : prev.logPemberitahuan,
      };
    });

    const parentWaUrl = buildWhatsAppUrl(
      outcome.student?.noWaOrtu,
      outcome.notification?.pesan ||
        formatAbsensiWaMessage({
          schoolName: state.pengaturan.namaSekolah,
          siswaNama: outcome.student?.namaSiswa ?? 'Siswa',
          status: outcome.action === 'checkout' ? 'Pulang' : outcome.record.status,
          tanggal: scanDate,
          jam: scanTime,
        })
    );

    setScanFeedback({
      ok: true,
      text:
        outcome.action === 'checkout'
          ? `${outcome.student?.namaSiswa} tercatat pulang pukul ${scanTime} WIB. Siap kirim notifikasi WA ke ${outcome.student?.noWaOrtu}.`
          : `${outcome.student?.namaSiswa} tercatat ${outcome.record.status} (${metode}) pukul ${scanTime} WIB. Siap kirim notifikasi WA ke ${outcome.student?.noWaOrtu}.`,
      waUrl: parentWaUrl ?? undefined,
      waLabel: 'Kirim WA Ortu',
    });
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeScan(qrInput, scanMethod);
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (decoded?.data) {
          setQrInput(decoded.data);
          executeScan(decoded.data, 'QR');
        } else {
          setScanFeedback({ ok: false, text: 'Tidak ditemukan QR Code pada gambar yang diunggah.' });
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleLeaveProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCutiBuktiUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cutiAlasan.trim() || !cutiSiswaId) return;
    const newLeave: PermintaanCuti = {
      id: `cuti-${Date.now()}`,
      idSiswa: cutiSiswaId,
      tanggal: cutiTanggal,
      jenis: cutiJenis,
      alasan: cutiAlasan.trim(),
      buktiUrl: cutiBuktiUrl,
      statusVerifikasi: 'Pending',
    };
    const pendingRec: AbsensiRecord = {
      id: `abs-${cutiTanggal}-${cutiSiswaId}`,
      idSiswa: cutiSiswaId,
      idTa: activeTaId,
      tanggal: cutiTanggal,
      status: 'Pending',
      metodeAbsen: 'Manual',
      keterangan: `Menunggu verifikasi ${cutiJenis}: ${cutiAlasan.trim()}`,
      fileSurat: cutiBuktiUrl,
    };
    onUpdateState((prev) => ({
      ...prev,
      permintaanCuti: [newLeave, ...prev.permintaanCuti],
      absensi: [pendingRec, ...prev.absensi.filter((a) => a.id !== pendingRec.id)],
    }));
    const submittedStudent = state.siswa.find((s) => s.id === cutiSiswaId);
    const submittedKelas = state.kelas.find((k) => k.id === submittedStudent?.idKelas);
    const schoolLeaveWaUrl = buildWhatsAppUrl(
      state.pengaturan.noWaSekolah,
      formatIzinWaMessage({
        schoolName: state.pengaturan.namaSekolah,
        siswaNama: submittedStudent?.namaSiswa ?? 'Siswa',
        kelasNama: submittedKelas?.namaKelas,
        jenis: cutiJenis,
        tanggal: cutiTanggal,
        alasan: cutiAlasan.trim(),
      })
    );
    setCutiAlasan('');
    setCutiBuktiUrl(undefined);
    setScanFeedback({
      ok: true,
      text: 'Pengajuan izin masuk antrean Pending untuk diverifikasi wali kelas.',
      waUrl: schoolLeaveWaUrl ?? undefined,
      waLabel: 'Konfirmasi ke WA Sekolah',
    });
  };

  const handleVerifyLeave = (leaveId: string, decision: 'Disetujui' | 'Ditolak') => {
    const leave = state.permintaanCuti.find((c) => c.id === leaveId);
    if (!leave) return;
    const student = state.siswa.find((s) => s.id === leave.idSiswa);
    const verifier = state.pengguna.find((u) => u.role === state.activeRole)?.namaLengkap ?? 'Wali Kelas';

    onUpdateState((prev) => {
      const updatedLeaves = prev.permintaanCuti.map((c) =>
        c.id === leaveId ? { ...c, statusVerifikasi: decision, diverifikasiOleh: verifier } : c
      );
      const absId = `abs-${leave.tanggal}-${leave.idSiswa}`;
      const existingAbs = prev.absensi.find((a) => a.id === absId);
      const updatedAbs: AbsensiRecord = {
        id: absId,
        idSiswa: leave.idSiswa,
        idTa: activeTaId,
        tanggal: leave.tanggal,
        status: decision === 'Disetujui' ? leave.jenis : 'Alpa',
        metodeAbsen: 'Manual',
        keterangan:
          decision === 'Disetujui'
            ? `Surat ${leave.jenis} disetujui oleh ${verifier}`
            : `Pengajuan ${leave.jenis} ditolak oleh ${verifier}`,
        fileSurat: leave.buktiUrl,
      };
      const nextAbsensi = existingAbs
        ? prev.absensi.map((a) => (a.id === absId ? updatedAbs : a))
        : [updatedAbs, ...prev.absensi];

      const notif = student
        ? [
            {
              id: `log-${Date.now()}`,
              idSiswa: student.id,
              tujuanWa: student.noWaOrtu,
              pesan: `[${prev.pengaturan.namaSekolah}] Pengajuan ${leave.jenis} ananda ${student.namaSiswa} (${leave.tanggal}) berstatus: ${decision}.`,
              kanal: 'WhatsApp' as const,
              statusKirim: 'Terkirim' as const,
              waktu: `${TODAY_ISO} ${new Date().toTimeString().slice(0, 5)}`,
            },
            ...prev.logPemberitahuan,
          ]
        : prev.logPemberitahuan;

      return {
        ...prev,
        permintaanCuti: updatedLeaves,
        absensi: nextAbsensi,
        logPemberitahuan: notif,
      };
    });

    if (student) {
      const kelas = state.kelas.find((k) => k.id === student.idKelas);
      const notifyParentUrl = buildWhatsAppUrl(
        student.noWaOrtu,
        formatIzinWaMessage({
          schoolName: state.pengaturan.namaSekolah,
          siswaNama: student.namaSiswa,
          kelasNama: kelas?.namaKelas,
          jenis: leave.jenis,
          tanggal: leave.tanggal,
          alasan: leave.alasan,
          statusVerifikasi: decision,
        })
      );
      setScanFeedback({
        ok: true,
        text: `Pengajuan ${leave.jenis} ${student.namaSiswa} berstatus ${decision}.`,
        waUrl: notifyParentUrl ?? undefined,
        waLabel: 'Kabari WA Ortu',
      });
    }
  };

  const handleAutoMarkAlpa = () => {
    const newRecords = autoMarkAlpaForDate({
      tanggal: scanDate,
      siswaList: state.siswa,
      absensiList: state.absensi,
      permintaanCuti: state.permintaanCuti,
      activeTaId,
    });
    if (newRecords.length === 0) {
      setScanFeedback({ ok: true, text: `Semua siswa sudah memiliki catatan absensi pada ${scanDate}.` });
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      absensi: [...newRecords, ...prev.absensi],
    }));
    setScanFeedback({
      ok: true,
      text: `${newRecords.length} siswa tanpa scan/izin pada ${scanDate} berhasil ditandai otomatis.`,
    });
  };

  const handleSaveManualAbsensi = (e: React.FormEvent) => {
    e.preventDefault();
    const absId = `abs-${scanDate}-${manualSiswaId}`;
    const rec: AbsensiRecord = {
      id: absId,
      idSiswa: manualSiswaId,
      idTa: activeTaId,
      tanggal: scanDate,
      jamMasuk: manualStatus === 'Hadir' || manualStatus === 'Terlambat' ? scanTime : undefined,
      status: manualStatus,
      metodeAbsen: 'Manual',
      keterangan: manualKet.trim() || `Input manual oleh ${state.activeRole}`,
    };
    onUpdateState((prev) => {
      const exists = prev.absensi.some((a) => a.id === absId);
      return {
        ...prev,
        absensi: exists
          ? prev.absensi.map((a) => (a.id === absId ? rec : a))
          : [rec, ...prev.absensi],
      };
    });
    const manualStudent = state.siswa.find((s) => s.id === manualSiswaId);
    const manualWaUrl = buildWhatsAppUrl(
      manualStudent?.noWaOrtu,
      formatAbsensiWaMessage({
        schoolName: state.pengaturan.namaSekolah,
        siswaNama: manualStudent?.namaSiswa ?? 'Siswa',
        status: manualStatus,
        tanggal: scanDate,
        jam: manualStatus === 'Hadir' || manualStatus === 'Terlambat' ? scanTime : undefined,
        keterangan: manualKet.trim() || undefined,
      })
    );
    setManualKet('');
    setScanFeedback({
      ok: true,
      text: 'Absensi manual berhasil disimpan.',
      waUrl: manualWaUrl ?? undefined,
      waLabel: 'Kirim WA Ortu',
    });
  };

  const todayRows = state.absensi.filter((a) => a.tanggal === scanDate);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'scan', label: 'Scan QR Code' },
              { id: 'gps', label: 'Absensi GPS Geofence' },
              { id: 'izin', label: `Verifikasi Izin (${state.permintaanCuti.filter((c) => c.statusVerifikasi === 'Pending').length})` },
              { id: 'manual', label: 'Absensi Manual & Cron Alpa' },
              { id: 'log-wa', label: `Log Notifikasi WA (${state.logPemberitahuan.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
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

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="absensi-date-filter" className="font-medium text-slate-600">
            Tanggal:
          </label>
          <input
            id="absensi-date-filter"
            type="date"
            value={scanDate}
            onChange={(e) => setScanDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 font-mono-tabular text-xs"
          />
        </div>
      </div>

      {scanFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-sm flex flex-wrap items-center justify-between gap-2.5 ${
            scanFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {scanFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 text-rose-700" />
            )}
            <span>{scanFeedback.text}</span>
          </div>
          {scanFeedback.waUrl && (
            <a
              href={scanFeedback.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{scanFeedback.waLabel || 'Kirim via WA'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* GPS GEOFENCE TAB */}
      {subTab === 'gps' && (
        <GpsAttendanceCard
          state={state}
          scanDate={scanDate}
          activeTaId={activeTaId}
          onUpdateState={onUpdateState}
          onFeedback={setScanFeedback}
        />
      )}

      {/* SCAN QR TAB */}
      {subTab === 'scan' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Alur A: Pemindai QR Code / RFID
              </h3>
              <p className="text-xs text-slate-500">
                Evaluasi otomatis Hadir vs Terlambat terhadap jadwal masuk harian
              </p>
            </div>
            <QrCode className="w-5 h-5 text-blue-700" />
          </div>

          <form onSubmit={handleScanSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="scan-time" className="block text-xs font-medium text-slate-700 mb-1">
                  Waktu Scan (WIB)
                </label>
                <input
                  id="scan-time"
                  type="time"
                  value={scanTime}
                  onChange={(e) => setScanTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="scan-method" className="block text-xs font-medium text-slate-700 mb-1">
                  Metode Absen
                </label>
                <select
                  id="scan-method"
                  value={scanMethod}
                  onChange={(e) => setScanMethod(e.target.value as AttendanceMethod)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="QR">QR Code / RFID</option>
                  <option value="Manual">Input Manual</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="qr-code-input" className="block text-xs font-medium text-slate-700 mb-1">
                Kode QR / NISN Siswa
              </label>
              <div className="flex gap-2">
                <input
                  id="qr-code-input"
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Contoh: QR-MCJ-001 atau 0062345678"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  Proses Absen
                </button>
              </div>
            </div>
          </form>

          {/* Camera & QR Image Upload */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCameraActive((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Camera className="w-4 h-4" />
              {cameraActive ? 'Hentikan Kamera' : 'Buka Kamera QR'}
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Pindai Gambar QR</span>
              <input type="file" accept="image/*" onChange={handleQrImageUpload} className="sr-only" />
            </label>
          </div>

          {cameraActive && (
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
              <video ref={videoRef} className="w-full h-52 object-cover" muted playsInline />
              <canvas ref={canvasRef} className="hidden" />
            </div>
          )}

          {/* Quick student scan buttons grouped per kelas */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Simulasi Cepat Scan Kartu Pelajar (Per Kelas)
                </p>
                <p className="text-[11px] text-slate-500">
                  Pilih kelas atau klik langsung nama siswa untuk memproses absensi tanggal {scanDate}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="quick-scan-kelas" className="text-xs font-medium text-slate-600">
                  Filter Kelas:
                </label>
                <select
                  id="quick-scan-kelas"
                  value={quickScanKelas}
                  onChange={(e) => setQuickScanKelas(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white"
                >
                  <option value="all">Semua Kelas ({state.siswa.length} siswa)</option>
                  {studentsByClass.map((grp) => (
                    <option key={grp.kelasId} value={grp.kelasId}>
                      Kelas {grp.namaKelas} ({grp.students.length})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3">
              {visibleClassGroups.map((group) => {
                const hadirCount = group.students.filter((st) => {
                  const rec = state.absensi.find(
                    (a) => a.idSiswa === st.id && a.tanggal === scanDate
                  );
                  return rec?.status === 'Hadir' || rec?.status === 'Terlambat';
                }).length;

                return (
                  <div
                    key={group.kelasId}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-display font-semibold text-slate-900">
                        Kelas {group.namaKelas}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {hadirCount}/{group.students.length} sudah scan
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {group.students.map((s) => {
                        const todayRec = state.absensi.find(
                          (a) => a.idSiswa === s.id && a.tanggal === scanDate
                        );
                        const statusLabel = todayRec?.status ?? 'Belum';
                        const statusColor =
                          statusLabel === 'Hadir'
                            ? 'text-emerald-700'
                            : statusLabel === 'Terlambat'
                              ? 'text-amber-700'
                              : statusLabel === 'Sakit' || statusLabel === 'Izin'
                                ? 'text-blue-700'
                                : statusLabel === 'Alpa'
                                  ? 'text-rose-700'
                                  : 'text-slate-500';
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setQrInput(s.kodeQr);
                              executeScan(s.kodeQr, scanMethod);
                            }}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-left transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {s.namaSiswa}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-slate-500">
                                {s.kodeQr}
                              </div>
                            </div>
                            <span className={`text-[11px] font-semibold shrink-0 ${statusColor}`}>
                              {statusLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VERIFIKASI IZIN TAB */}
      {subTab === 'izin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitLeave}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
          >
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Ajukan Surat Izin / Sakit
              </h3>
              <p className="text-xs text-slate-500">
                Pengajuan oleh siswa/orang tua masuk antrean Pending untuk validasi wali kelas
              </p>
            </div>
            <div>
              <label htmlFor="cuti-siswa" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Siswa
              </label>
              <select
                id="cuti-siswa"
                value={cutiSiswaId}
                onChange={(e) => setCutiSiswaId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {state.siswa.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.namaSiswa}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cuti-jenis" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis
                </label>
                <select
                  id="cuti-jenis"
                  value={cutiJenis}
                  onChange={(e) => setCutiJenis(e.target.value as 'Sakit' | 'Izin')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Sakit">Sakit</option>
                  <option value="Izin">Izin</option>
                </select>
              </div>
              <div>
                <label htmlFor="cuti-tgl" className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  id="cuti-tgl"
                  type="date"
                  value={cutiTanggal}
                  onChange={(e) => setCutiTanggal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cuti-alasan" className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan / Alasan
              </label>
              <textarea
                id="cuti-alasan"
                rows={3}
                value={cutiAlasan}
                onChange={(e) => setCutiAlasan(e.target.value)}
                required
                placeholder="Tuliskan keterangan izin atau sakit..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{cutiBuktiUrl ? 'Foto Surat Terlampir' : 'Unggah Foto Surat (Opsional)'}</span>
                <input type="file" accept="image/*" onChange={handleLeaveProofUpload} className="sr-only" />
              </label>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Kirim Pengajuan (Pending)
              </button>
              {(() => {
                const selectedStudent = state.siswa.find((s) => s.id === cutiSiswaId);
                const selectedKelas = state.kelas.find((k) => k.id === selectedStudent?.idKelas);
                const waUrl = buildWhatsAppUrl(
                  state.pengaturan.noWaSekolah,
                  formatIzinWaMessage({
                    schoolName: state.pengaturan.namaSekolah,
                    siswaNama: selectedStudent?.namaSiswa ?? 'Siswa',
                    kelasNama: selectedKelas?.namaKelas,
                    jenis: cutiJenis,
                    tanggal: cutiTanggal,
                    alasan: cutiAlasan.trim(),
                  })
                );
                if (!waUrl) return null;
                return (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WA Sekolah</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                );
              })()}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-semibold text-slate-900">
                Antrean Verifikasi Surat Izin
              </h3>
              <FileCheck2 className="w-5 h-5 text-emerald-700" />
            </div>

            <div className="divide-y divide-slate-100">
              {state.permintaanCuti.map((c) => {
                const s = state.siswa.find((st) => st.id === c.idSiswa);
                return (
                  <div key={c.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900 text-sm">
                          {s?.namaSiswa ?? 'Siswa'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{c.jenis}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{c.tanggal}</span>
                      </div>
                      <p className="text-xs text-slate-600">{c.alasan}</p>
                      <div className="text-xs font-medium text-slate-700">
                        Status: {c.statusVerifikasi}
                        {c.diverifikasiOleh ? ` (${c.diverifikasiOleh})` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canVerifyLeave && c.statusVerifikasi === 'Pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleVerifyLeave(c.id, 'Disetujui')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                          >
                            Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyLeave(c.id, 'Ditolak')}
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                          >
                            Tolak
                          </button>
                        </>
                      )}
                      {(() => {
                        const kelas = state.kelas.find((k) => k.id === s?.idKelas);
                        const targetPhone = canVerifyLeave
                          ? s?.noWaOrtu
                          : state.pengaturan.noWaSekolah;
                        const waUrl = buildWhatsAppUrl(
                          targetPhone,
                          formatIzinWaMessage({
                            schoolName: state.pengaturan.namaSekolah,
                            siswaNama: s?.namaSiswa ?? 'Siswa',
                            kelasNama: kelas?.namaKelas,
                            jenis: c.jenis,
                            tanggal: c.tanggal,
                            alasan: c.alasan,
                            statusVerifikasi: c.statusVerifikasi,
                          })
                        );
                        if (!waUrl) return null;
                        return (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{canVerifyLeave ? 'WA Ortu' : 'WA Sekolah'}</span>
                          </a>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MANUAL & AUTO ALPA TAB */}
      {subTab === 'manual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5 h-fit">
            <form onSubmit={handleSaveManualAbsensi} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-slate-900">
                  Input Absensi Manual
                </h3>
                <UserCheck className="w-5 h-5 text-blue-700" />
              </div>
              <div>
                <label htmlFor="manual-siswa" className="block text-xs font-medium text-slate-700 mb-1">
                  Siswa
                </label>
                <select
                  id="manual-siswa"
                  value={manualSiswaId}
                  onChange={(e) => setManualSiswaId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {state.siswa.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.namaSiswa}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Status Kehadiran
                </label>
                <select
                  id="manual-status"
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as AbsensiRecord['status'])}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Hadir">Hadir</option>
                  <option value="Terlambat">Terlambat</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Izin">Izin</option>
                  <option value="Alpa">Alpa</option>
                </select>
              </div>
              <div>
                <label htmlFor="manual-ket" className="block text-xs font-medium text-slate-700 mb-1">
                  Keterangan
                </label>
                <input
                  id="manual-ket"
                  type="text"
                  value={manualKet}
                  onChange={(e) => setManualKet(e.target.value)}
                  placeholder="Catatan wali kelas..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Simpan Absensi Manual
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Otomatisasi Akhir Hari (Cron Alpa)</span>
              </div>
              <p className="text-xs text-slate-500">
                Menandai siswa yang belum melakukan scan dan tidak memiliki izin disetujui pada tanggal {scanDate} sebagai Alpa.
              </p>
              <button
                type="button"
                onClick={handleAutoMarkAlpa}
                className="w-full px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-100 rounded-lg hover:bg-amber-200 transition-colors"
              >
                Jalankan Tandai Alpa Otomatis ({scanDate})
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-display font-semibold text-slate-900">
                Daftar Absensi Tanggal {scanDate}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">{todayRows.length} rekaman</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Siswa</th>
                    <th className="py-2.5 px-4">Masuk</th>
                    <th className="py-2.5 px-4">Pulang</th>
                    <th className="py-2.5 px-4">Metode</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">WA Ortu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todayRows.map((r) => {
                    const s = state.siswa.find((st) => st.id === r.idSiswa);
                    const waUrl = buildWhatsAppUrl(
                      s?.noWaOrtu,
                      formatAbsensiWaMessage({
                        schoolName: state.pengaturan.namaSekolah,
                        siswaNama: s?.namaSiswa ?? r.idSiswa,
                        status: r.status,
                        tanggal: r.tanggal,
                        jam: r.jamMasuk,
                        keterangan: r.keterangan,
                      })
                    );
                    return (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {s?.namaSiswa ?? r.idSiswa}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                          {r.jamMasuk ?? '-'}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                          {r.jamPulang ?? '-'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">{r.metodeAbsen}</td>
                        <td className="py-2.5 px-4">
                          <StatusInlineText status={r.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>Kirim</span>
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {todayRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                        Belum ada catatan absensi pada tanggal ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* LOG NOTIFIKASI WA GATEWAY */}
      {subTab === 'log-wa' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Log Notifikasi WhatsApp ({state.pengaturan.waGatewayProvider})
              </h3>
              <p className="text-xs text-slate-500">
                Klik <span className="font-semibold text-slate-700">Buka WA</span> untuk meneruskan langsung ke nomor WhatsApp orang tua
                {normalizeWhatsAppNumber(state.pengaturan.noWaSekolah) && (
                  <>
                    {' '}· WA Sekolah:{' '}
                    <span className="font-mono-tabular font-semibold text-emerald-700">
                      +{normalizeWhatsAppNumber(state.pengaturan.noWaSekolah)}
                    </span>
                  </>
                )}
              </p>
            </div>
            <MessageCircle className="w-5 h-5 text-emerald-700" />
          </div>
          <div className="divide-y divide-slate-100">
            {state.logPemberitahuan.map((lg) => {
              const directUrl = buildWhatsAppUrl(lg.tujuanWa, lg.pesan);
              return (
                <div key={lg.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-tabular font-semibold text-slate-800">
                        {lg.tujuanWa}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lg.kanal}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{lg.waktu}</span>
                    </div>
                    <p className="text-slate-700 text-xs">{lg.pesan}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                      {lg.statusKirim}
                    </span>
                    {directUrl && (
                      <a
                        href={directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>Buka WA</span>
                        <ExternalLink className="w-3 h-3" />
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
};
