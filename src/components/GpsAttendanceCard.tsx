import React, { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  Circle,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Info,
  MapPin,
  Navigation,
  RefreshCw,
  School,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { AbsensiRecord, AttendanceMethod, SipasState } from '../types/sipas';
import {
  calculateHaversineDistanceMeters,
  isWithinGeofence,
  processQrScan,
} from '../utils/sipasLogic';

interface GpsAttendanceCardProps {
  state: SipasState;
  scanDate: string;
  activeTaId: string;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
  onFeedback: (feedback: { ok: boolean; text: string }) => void;
}

export const GpsAttendanceCard: React.FC<GpsAttendanceCardProps> = ({
  state,
  scanDate,
  activeTaId,
  onUpdateState,
  onFeedback,
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    state.siswa[0]?.id ?? ''
  );
  const [gpsTime, setGpsTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });

  // Device Geolocation State
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Simulation mode for testing/demo
  const [isSimulatedAtSchool, setIsSimulatedAtSchool] = useState(false);

  const schoolLat = state.pengaturan.latSekolah;
  const schoolLng = state.pengaturan.lngSekolah;
  const schoolRadius = state.pengaturan.radiusMeter;

  // Real or simulated coordinates
  const effectiveCoords = useMemo(() => {
    if (isSimulatedAtSchool) {
      // Offset slightly (approx 25 meters from school center)
      return {
        lat: Number((schoolLat + 0.00018).toFixed(6)),
        lng: Number((schoolLng + 0.00015).toFixed(6)),
      };
    }
    return userCoords;
  }, [isSimulatedAtSchool, schoolLat, schoolLng, userCoords]);

  // Haversine distance and geofence evaluation
  const geofenceResult = useMemo(() => {
    if (!effectiveCoords) return null;
    return isWithinGeofence(
      effectiveCoords.lat,
      effectiveCoords.lng,
      schoolLat,
      schoolLng,
      schoolRadius
    );
  }, [effectiveCoords, schoolLat, schoolLng, schoolRadius]);

  // Request high-accuracy GPS position on mount
  const refreshGpsLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Perangkat peramban Anda tidak mendukung sensor Geolocation.');
      return;
    }
    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setUserCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setAccuracyMeters(Math.round(pos.coords.accuracy));
      },
      (err) => {
        setIsLocating(false);
        if (err.code === 1) {
          setGeoError('Izin akses lokasi GPS ditolak oleh peramban. Harap aktifkan izin lokasi.');
        } else if (err.code === 2) {
          setGeoError('Sinyal GPS tidak tersedia atau lemah. Silakan coba kembali.');
        } else {
          setGeoError('Batas waktu deteksi lokasi GPS habis. Silakan coba lagi.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    refreshGpsLocation();
    // Refresh time every minute
    const timeTimer = window.setInterval(() => {
      const now = new Date();
      setGpsTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      );
    }, 30000);
    return () => window.clearInterval(timeTimer);
  }, []);

  const selectedStudent = useMemo(
    () => state.siswa.find((s) => s.id === selectedStudentId),
    [state.siswa, selectedStudentId]
  );

  const todayStudentAbsensi = useMemo(
    () =>
      state.absensi.find(
        (a) => a.idSiswa === selectedStudentId && a.tanggal === scanDate
      ),
    [state.absensi, selectedStudentId, scanDate]
  );

  const handlePerformGpsAttendance = () => {
    if (!selectedStudent) {
      onFeedback({ ok: false, text: 'Pilih siswa terlebih dahulu.' });
      return;
    }
    if (!effectiveCoords) {
      onFeedback({
        ok: false,
        text: 'Lokasi GPS belum terdeteksi. Klik "Refresh Lokasi GPS" atau aktifkan GPS perangkat.',
      });
      return;
    }

    if (!geofenceResult?.inside && !isSimulatedAtSchool) {
      onFeedback({
        ok: false,
        text: `Gagal: Anda berjarak ${geofenceResult?.distanceMeters ?? '?'}m dari sekolah. Di luar radius kehadiran (maks. ${schoolRadius}m).`,
      });
      return;
    }

    const outcome = processQrScan({
      kodeQr: selectedStudent.kodeQr,
      tanggal: scanDate,
      waktuHHmm: gpsTime,
      metode: 'GPS',
      siswaList: state.siswa,
      absensiList: state.absensi,
      pengaturanJam: state.pengaturanJam,
      activeTaId,
      schoolName: state.pengaturan.namaSekolah,
      lat: effectiveCoords.lat,
      lng: effectiveCoords.lng,
    });

    if (!outcome.ok || !outcome.record) {
      onFeedback({ ok: false, text: outcome.error || 'Gagal memproses absensi GPS.' });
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

    onFeedback({
      ok: true,
      text:
        outcome.action === 'checkout'
          ? `Absensi Pulang (GPS) berhasil: ${selectedStudent.namaSiswa} pukul ${gpsTime} WIB (${geofenceResult?.distanceMeters ?? 0}m dari titik sekolah). Notifikasi WA terkirim!`
          : `Absensi Masuk (GPS) berhasil: ${selectedStudent.namaSiswa} tercatat ${outcome.record.status} pukul ${gpsTime} WIB (${geofenceResult?.distanceMeters ?? 0}m dari titik sekolah). Notifikasi WA terkirim!`,
    });
  };

  // List of today's GPS attendances
  const todayGpsRows = useMemo(
    () =>
      state.absensi.filter(
        (a) => a.tanggal === scanDate && a.metodeAbsen === 'GPS'
      ),
    [state.absensi, scanDate]
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-700" />
              <span>Absensi Mandiri GPS &amp; Peta Geofence Sekolah</span>
            </h3>
            <p className="text-xs text-slate-500">
              Verifikasi kehadiran siswa berdasarkan radius koordinat GPS sekolah secara real-time via Google Maps Platform
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshGpsLocation}
              disabled={isLocating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin text-blue-600' : ''}`} />
              <span>{isLocating ? 'Mencari GPS...' : 'Refresh Titik GPS'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSimulatedAtSchool((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                isSimulatedAtSchool
                  ? 'bg-amber-100 border border-amber-300 text-amber-900'
                  : 'bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
              title="Gunakan simulasi lokasi di dalam sekolah saat pengujian dari luar area sekolah"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{isSimulatedAtSchool ? 'Simulasi Aktif: Di Sekolah' : 'Simulasi Lokasi Sekolah'}</span>
            </button>
          </div>
        </div>

        {geoError && !isSimulatedAtSchool && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <div className="flex-1">
              <strong>Kendala GPS:</strong> {geoError}
            </div>
            <button
              type="button"
              onClick={() => setIsSimulatedAtSchool(true)}
              className="px-2.5 py-1 text-xs font-semibold bg-rose-600 text-white rounded-md hover:bg-rose-700 shrink-0"
            >
              Gunakan Simulasi
            </button>
          </div>
        )}

        {isSimulatedAtSchool && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Mode Simulasi Aktif: Perangkat ditempatkan ~25 meter di dalam gerbang sekolah untuk pengujian fitur absensi.
            </span>
          </div>
        )}

        {/* Geofence Status Header Banner */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-8">
            {effectiveCoords && geofenceResult ? (
              <div
                className={`p-4 rounded-xl border flex items-start gap-3.5 ${
                  geofenceResult.inside
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                {geofenceResult.inside ? (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-semibold text-sm">
                    {geofenceResult.inside
                      ? 'Dalam Radius Geofence Sekolah (Valid)'
                      : 'Di Luar Radius Geofence Sekolah (Tidak Valid)'}
                  </div>
                  <p className="text-xs opacity-90">
                    Jarak posisi Anda saat ini:{' '}
                    <strong className="font-mono-tabular">
                      {geofenceResult.distanceMeters.toLocaleString()} meter
                    </strong>{' '}
                    dari titik sekolah. Batas radius kehadiran yang diizinkan:{' '}
                    <strong className="font-mono-tabular">{schoolRadius} meter</strong>.
                    {accuracyMeters && !isSimulatedAtSchool
                      ? ` (Akurasi GPS ± ${accuracyMeters} m)`
                      : ''}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs flex items-center gap-3">
                <Navigation className="w-5 h-5 text-blue-600 animate-pulse shrink-0" />
                <div>
                  <strong>Mendeteksi titik GPS perangkat...</strong> Pastikan izin lokasi diberikan agar sistem dapat memvalidasi jarak ke sekolah.
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>Sekolah:</span>
              <strong className="text-slate-900 truncate max-w-[160px]">{state.pengaturan.namaSekolah}</strong>
            </div>
            <div className="flex items-center justify-between text-slate-600 font-mono-tabular">
              <span>Koordinat Pusat:</span>
              <span>{schoolLat.toFixed(4)}, {schoolLng.toFixed(4)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600 font-mono-tabular">
              <span>Batas Radius:</span>
              <span className="font-semibold text-blue-700">{schoolRadius} Meter</span>
            </div>
          </div>
        </div>

        {/* Map & Absensi Action Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive Google Map with School & User GPS Markers */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-700" />
                <span>Peta Interaktif Geofence (Google Maps Platform)</span>
              </span>
              <span className="text-[11px] text-slate-500">
                Lingkaran biru = Area batas absensi {schoolRadius}m
              </span>
            </div>

            <div className="relative w-full h-80 sm:h-96 rounded-xl overflow-hidden border border-slate-300 shadow-xs bg-slate-100">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                center={
                  effectiveCoords
                    ? {
                        lat: (schoolLat + effectiveCoords.lat) / 2,
                        lng: (schoolLng + effectiveCoords.lng) / 2,
                      }
                    : { lat: schoolLat, lng: schoolLng }
                }
                zoom={effectiveCoords && geofenceResult && geofenceResult.distanceMeters > 500 ? 14 : 16}
                gestureHandling="greedy"
                disableDefaultUI={false}
                style={{ width: '100%', height: '100%' }}
              >
                {/* School Location Marker */}
                <AdvancedMarker
                  position={{ lat: schoolLat, lng: schoolLng }}
                  title={state.pengaturan.namaSekolah}
                >
                  <Pin
                    background="#0A2540"
                    borderColor="#0B63CE"
                    glyphColor="#FFFFFF"
                    scale={1.15}
                  >
                    <School className="w-4 h-4 text-white" />
                  </Pin>
                </AdvancedMarker>

                {/* Geofence Circle Overlay */}
                <Circle
                  center={{ lat: schoolLat, lng: schoolLng }}
                  radius={schoolRadius}
                  strokeColor="#0B63CE"
                  strokeOpacity={0.85}
                  strokeWeight={2}
                  fillColor="#3B82F6"
                  fillOpacity={0.16}
                />

                {/* User GPS Position Marker */}
                {effectiveCoords && (
                  <AdvancedMarker
                    position={effectiveCoords}
                    title="Lokasi Anda"
                  >
                    <div className="relative flex items-center justify-center">
                      <span
                        className={`absolute w-9 h-9 rounded-full ${
                          geofenceResult?.inside ? 'bg-emerald-500/35 animate-ping' : 'bg-rose-500/35 animate-ping'
                        }`}
                      />
                      <Pin
                        background={geofenceResult?.inside ? '#059669' : '#E11D48'}
                        borderColor="#FFFFFF"
                        glyphColor="#FFFFFF"
                        scale={1.1}
                      >
                        <Navigation className="w-3.5 h-3.5 text-white" />
                      </Pin>
                    </div>
                  </AdvancedMarker>
                )}
              </GoogleMap>

              {/* Floating Legend / Quick Status */}
              <div className="absolute top-2.5 left-2.5 z-10 bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-slate-200/90 shadow-xs text-[11px] space-y-0.5 max-w-[85%]">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                  <School className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">{state.pengaturan.namaSekolah}</span>
                </div>
                {effectiveCoords && (
                  <div className="text-[11px] font-mono-tabular text-slate-600 flex items-center gap-2">
                    <span>Jarak: <strong className={geofenceResult?.inside ? 'text-emerald-700' : 'text-rose-700'}>{geofenceResult?.distanceMeters}m</strong></span>
                    <span>·</span>
                    <span>Status: {geofenceResult?.inside ? '✅ Di Dalam' : '❌ Di Luar'}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Action Box: Select Student & Submit GPS Attendance */}
          <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-700" />
                  <span>Proses Absensi GPS</span>
                </h4>
                <p className="text-xs text-slate-500">
                  Tanggal: <strong className="font-mono-tabular text-slate-800">{scanDate}</strong> · Jam:{' '}
                  <strong className="font-mono-tabular text-slate-800">{gpsTime} WIB</strong>
                </p>
              </div>

              <div>
                <label htmlFor="gps-select-siswa" className="block text-xs font-medium text-slate-700 mb-1">
                  Pilih Siswa
                </label>
                <select
                  id="gps-select-siswa"
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-blue-600"
                >
                  {state.siswa.map((s) => {
                    const kelas = state.kelas.find((k) => k.id === s.idKelas);
                    return (
                      <option key={s.id} value={s.id}>
                        {s.namaSiswa} ({kelas?.namaKelas ?? '-'}) — {s.nisn}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Status Absensi Hari Ini untuk Siswa Terpilih */}
              <div className="p-3.5 rounded-lg border border-slate-200 bg-white space-y-2 text-xs">
                <div className="font-semibold text-slate-800 flex items-center justify-between">
                  <span>Status Kehadiran Hari Ini:</span>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                      todayStudentAbsensi?.status === 'Hadir'
                        ? 'bg-emerald-100 text-emerald-800'
                        : todayStudentAbsensi?.status === 'Terlambat'
                          ? 'bg-amber-100 text-amber-800'
                          : todayStudentAbsensi?.status === 'Izin' || todayStudentAbsensi?.status === 'Sakit'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {todayStudentAbsensi?.status ?? 'Belum Absen'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-slate-600 font-mono-tabular pt-1 border-t border-slate-100 text-[11px]">
                  <div>
                    Masuk:{' '}
                    <strong className="text-slate-900">
                      {todayStudentAbsensi?.jamMasuk ?? '-'}
                    </strong>
                  </div>
                  <div>
                    Pulang:{' '}
                    <strong className="text-slate-900">
                      {todayStudentAbsensi?.jamPulang ?? '-'}
                    </strong>
                  </div>
                </div>

                {todayStudentAbsensi?.metodeAbsen && (
                  <div className="text-[11px] text-slate-500">
                    Metode: {todayStudentAbsensi.metodeAbsen}
                    {todayStudentAbsensi.lat && (
                      <span> · Koordinat: {todayStudentAbsensi.lat}, {todayStudentAbsensi.lng}</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Attendance Execution Button */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={handlePerformGpsAttendance}
                disabled={!effectiveCoords || (!geofenceResult?.inside && !isSimulatedAtSchool)}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm ${
                  effectiveCoords && (geofenceResult?.inside || isSimulatedAtSchool)
                    ? 'bg-blue-700 hover:bg-blue-800 text-white'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {todayStudentAbsensi?.jamMasuk && !todayStudentAbsensi.jamPulang
                    ? `Catat Absensi Pulang GPS (${gpsTime} WIB)`
                    : `Catat Absensi Masuk GPS (${gpsTime} WIB)`}
                </span>
              </button>

              <p className="text-[11px] text-center text-slate-500">
                Absensi GPS otomatis mencatat koordinat dan mengirimkan notifikasi WhatsApp Gateway ke orang tua siswa.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* GPS Records Table for Selected Date */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Riwayat Absensi Metode GPS Tanggal {scanDate}
            </h3>
            <p className="text-xs text-slate-500">
              Daftar siswa yang telah melakukan absensi menggunakan koordinat Geofence GPS
            </p>
          </div>
          <span className="text-xs font-semibold text-blue-700 font-mono-tabular">
            {todayGpsRows.length} siswa hadir via GPS
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Siswa</th>
                <th className="py-2.5 px-4">Jam Masuk</th>
                <th className="py-2.5 px-4">Jam Pulang</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Koordinat GPS</th>
                <th className="py-2.5 px-4 text-right">Peta Google</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayGpsRows.map((rec) => {
                const s = state.siswa.find((st) => st.id === rec.idSiswa);
                const latVal = rec.lat ?? schoolLat;
                const lngVal = rec.lng ?? schoolLng;
                const distance = calculateHaversineDistanceMeters(
                  latVal,
                  lngVal,
                  schoolLat,
                  schoolLng
                );
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div>{s?.namaSiswa ?? rec.idSiswa}</div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">{s?.nisn}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-700">
                      {rec.jamMasuk ?? '-'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-700">
                      {rec.jamPulang ?? '-'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          rec.status === 'Hadir' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {rec.status === 'Hadir' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{rec.status}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                      <div>
                        {latVal.toFixed(5)}, {lngVal.toFixed(5)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {distance} m dari gerbang
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <a
                        href={`https://www.google.com/maps?q=${latVal},${lngVal}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                      >
                        <span>Lihat Titik</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                );
              })}
              {todayGpsRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    Belum ada siswa yang melakukan absensi melalui metode GPS pada tanggal {scanDate}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
