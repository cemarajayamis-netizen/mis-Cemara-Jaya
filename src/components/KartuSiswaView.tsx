import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckSquare,
  CreditCard,
  Image as ImageIcon,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Sliders,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type {
  CardOrientation,
  CardPhotoDisplayMode,
  CardPrintSideMode,
  CardThemeId,
  PaperOrientation,
  PaperSizeId,
  SipasState,
  Siswa,
} from '../types/sipas';
import {
  buildCardPhotoImageStyle,
  buildCardPrintItems,
  type CardPrintMode,
  computeCardQrSizePx,
  computePhysicalCardSizeMm,
  computePrintSheetLayout,
  groupStudentsByClass,
  resolveCardPhotoConfig,
  resolveStudentsForCardPrint,
} from '../utils/sipasLogic';
import { removePhotoBackground } from '../utils/photoCutout';

interface KartuSiswaViewProps {
  state: SipasState;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
}

const SCALE_PRESETS = [
  { label: 'Kecil 75%', value: 75 },
  { label: 'Ringkas 90%', value: 90 },
  { label: 'Normal 100%', value: 100 },
  { label: 'Sedang 115%', value: 115 },
  { label: 'Besar 135%', value: 135 },
];

const QR_SIZE_PRESETS = [
  { label: 'Normal 100%', value: 100 },
  { label: 'Besar 140%', value: 140 },
  { label: 'Ekstra 165%', value: 165 },
];

export const KartuSiswaView: React.FC<KartuSiswaViewProps> = ({ state, onUpdateState }) => {
  const [selectedStudentId, setSelectedStudentId] = useState(state.siswa[0]?.id ?? '');
  const [printMode, setPrintMode] = useState<CardPrintMode>('kelas');
  const [selectedPrintKelasId, setSelectedPrintKelasId] = useState(state.kelas[0]?.id ?? '');
  const [selectedPrintIds, setSelectedPrintIds] = useState<string[]>(
    state.siswa.slice(0, 4).map((s) => s.id)
  );
  const [manualSearch, setManualSearch] = useState('');
  const [manualFilterKelasId, setManualFilterKelasId] = useState<string>('all');
  const [activePanel, setActivePanel] = useState<'desain' | 'kertas'>('kertas');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [signatureQrMap, setSignatureQrMap] = useState<Record<string, string>>({});
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);

  const isAdmin = state.activeRole === 'admin';
  const { cardDesign, printSettings } = state.pengaturan;
  const qrSizePercent = cardDesign.qrSizePercent ?? 140;
  const photoConfig = resolveCardPhotoConfig(cardDesign);
  const printSides: CardPrintSideMode = printSettings.printSides ?? 'both';
  const effectiveSchoolName =
    cardDesign.customSchoolName?.trim() || state.pengaturan.namaSekolah;
  const effectiveSchoolAddress =
    cardDesign.customSchoolAddress?.trim() || state.pengaturan.alamatSekolah;

  // Generate Attendance QR & Principal Digital Signature QR Data URLs for all students
  useEffect(() => {
    let active = true;
    const buildQrs = async () => {
      const next: Record<string, string> = {};
      const nextSig: Record<string, string> = {};
      for (const s of state.siswa) {
        try {
          next[s.id] = await QRCode.toDataURL(s.kodeQr, {
            width: 360,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0F172A', light: '#FFFFFF' },
          });
        } catch {
          next[s.id] = '';
        }
        try {
          const sigPayload = `TTD-KEPSEK|${effectiveSchoolName}|${cardDesign.kepalaSekolah}|NIP:${cardDesign.nipKepalaSekolah}|${s.kodeQr}`;
          nextSig[s.id] = await QRCode.toDataURL(sigPayload, {
            width: 240,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0F172A', light: '#FFFFFF' },
          });
        } catch {
          nextSig[s.id] = '';
        }
      }
      if (active) {
        setQrMap(next);
        setSignatureQrMap(nextSig);
      }
    };
    void buildQrs();
    return () => {
      active = false;
    };
  }, [state.siswa, effectiveSchoolName, cardDesign.kepalaSekolah, cardDesign.nipKepalaSekolah]);

  // Automatically remove background if any student has fotoUrl without fotoCutoutUrl
  useEffect(() => {
    const needsCutout = state.siswa.filter((s) => s.fotoUrl && !s.fotoCutoutUrl);
    if (needsCutout.length === 0) return;
    let active = true;
    const processPending = async () => {
      for (const s of needsCutout) {
        if (!s.fotoUrl) continue;
        const cutout = await removePhotoBackground(s.fotoUrl, photoConfig.photoCutoutTolerance);
        if (!active) return;
        onUpdateState((prev) => ({
          ...prev,
          siswa: prev.siswa.map((item) =>
            item.id === s.id && !item.fotoCutoutUrl ? { ...item, fotoCutoutUrl: cutout } : item
          ),
        }));
      }
    };
    void processPending();
    return () => {
      active = false;
    };
  }, [state.siswa, onUpdateState, photoConfig.photoCutoutTolerance]);

  const selectedStudent =
    state.siswa.find((s) => s.id === selectedStudentId) ?? state.siswa[0];

  const cardSizeMm = useMemo(
    () => computePhysicalCardSizeMm(cardDesign.orientation, printSettings.scalePercent),
    [cardDesign.orientation, printSettings.scalePercent]
  );

  const sheetLayout = useMemo(
    () => computePrintSheetLayout(cardDesign.orientation, printSettings),
    [cardDesign.orientation, printSettings]
  );

  const updateCardDesign = (patch: Partial<typeof cardDesign>) => {
    onUpdateState((prev) => ({
      ...prev,
      pengaturan: {
        ...prev.pengaturan,
        cardDesign: { ...prev.pengaturan.cardDesign, ...patch },
      },
    }));
  };

  const updatePrintSettings = (patch: Partial<typeof printSettings>) => {
    onUpdateState((prev) => ({
      ...prev,
      pengaturan: {
        ...prev.pengaturan,
        printSettings: { ...prev.pengaturan.printSettings, ...patch },
      },
    }));
  };

  const handleUploadCustomBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateCardDesign({ theme: 'custom', customBgUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadCardLogo = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoUrl' | 'logoSecondaryUrl' = 'logoUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 240;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          updateCardDesign({ [field]: raw });
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        updateCardDesign({ [field]: canvas.toDataURL('image/png') });
      };
      img.onerror = () => updateCardDesign({ [field]: raw });
      img.src = raw;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadStudentCutout = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedStudent) return;
    setIsProcessingPhoto(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result || '');
      const cutout = await removePhotoBackground(raw, photoConfig.photoCutoutTolerance);
      onUpdateState((prev) => ({
        ...prev,
        siswa: prev.siswa.map((s) =>
          s.id === selectedStudent.id ? { ...s, fotoUrl: raw, fotoCutoutUrl: cutout } : s
        ),
      }));
      setIsProcessingPhoto(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleReprocessCutout = async (targetIds: string[]) => {
    if (!isAdmin || targetIds.length === 0) return;
    const targets = state.siswa.filter((s) => targetIds.includes(s.id) && Boolean(s.fotoUrl));
    if (targets.length === 0) return;
    setIsProcessingPhoto(true);
    const updates: Record<string, string> = {};
    for (const student of targets) {
      if (!student.fotoUrl) continue;
      updates[student.id] = await removePhotoBackground(
        student.fotoUrl,
        photoConfig.photoCutoutTolerance
      );
    }
    onUpdateState((prev) => ({
      ...prev,
      siswa: prev.siswa.map((s) =>
        updates[s.id] ? { ...s, fotoCutoutUrl: updates[s.id] } : s
      ),
    }));
    setIsProcessingPhoto(false);
  };

  const handleResetPhotoSettings = () => {
    if (!isAdmin) return;
    updateCardDesign({
      photoDisplayMode: 'cutout',
      photoCutoutTolerance: 24,
      photoScalePercent: 112,
      photoOffsetX: 0,
      photoOffsetY: 0,
      photoBrightness: 105,
      photoContrast: 112,
    });
  };

  const effectivePrintKelasId = state.kelas.some((k) => k.id === selectedPrintKelasId)
    ? selectedPrintKelasId
    : (state.kelas[0]?.id ?? '');

  const togglePrintStudent = (id: string) => {
    setSelectedPrintIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const studentsToPrint = useMemo(
    () =>
      resolveStudentsForCardPrint({
        mode: printMode,
        siswaList: state.siswa,
        selectedStudentId: selectedStudent?.id ?? '',
        selectedKelasId: effectivePrintKelasId,
        manualIds: selectedPrintIds,
      }),
    [printMode, state.siswa, selectedStudent?.id, effectivePrintKelasId, selectedPrintIds]
  );

  const filteredManualStudents = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return state.siswa.filter((s) => {
      if (manualFilterKelasId !== 'all' && s.idKelas !== manualFilterKelasId) return false;
      if (!q) return true;
      return (
        s.namaSiswa.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.kodeQr.toLowerCase().includes(q)
      );
    });
  }, [state.siswa, manualSearch, manualFilterKelasId]);

  const manualGroupedStudents = useMemo(
    () => groupStudentsByClass(filteredManualStudents, state.kelas),
    [filteredManualStudents, state.kelas]
  );

  const printItems = useMemo(
    () => buildCardPrintItems(studentsToPrint, printSides),
    [studentsToPrint, printSides]
  );

  const printSideLabel =
    printSides === 'both'
      ? 'Depan & Belakang'
      : printSides === 'front'
        ? 'Depan Saja'
        : 'Belakang Saja';

  const selectedPrintKelas = state.kelas.find((k) => k.id === effectivePrintKelasId);

  const printTargetSummary = useMemo(() => {
    if (printMode === 'kelas') {
      return `Per Kelas: ${selectedPrintKelas?.namaKelas ?? '-'} (${studentsToPrint.length} siswa)`;
    }
    if (printMode === 'single') {
      return `Per Siswa: ${selectedStudent?.namaSiswa ?? '-'} (${studentsToPrint.length} siswa)`;
    }
    return `Pilihan Manual (${studentsToPrint.length} siswa)`;
  }, [printMode, selectedPrintKelas?.namaKelas, selectedStudent?.namaSiswa, studentsToPrint.length]);

  const handleSelectPrintKelas = (kelasId: string) => {
    setSelectedPrintKelasId(kelasId);
    const firstInClass = state.siswa.find((s) => s.idKelas === kelasId);
    if (firstInClass) {
      setSelectedStudentId(firstInClass.id);
    }
  };

  if (state.activeRole === 'siswa') {
    const selectedKelasName =
      state.kelas.find((k) => k.id === selectedStudent?.idKelas)?.namaKelas ?? '-';
    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="kartu-student-portal-select"
                className="block text-[11px] font-medium text-slate-500 mb-0.5"
              >
                Pilih Kartu Siswa (Nama / NISN)
              </label>
              <select
                id="kartu-student-portal-select"
                value={selectedStudent?.id ?? ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {state.siswa.map((s) => {
                  const kls = state.kelas.find((k) => k.id === s.idKelas)?.namaKelas ?? '-';
                  return (
                    <option key={s.id} value={s.id}>
                      {s.namaSiswa} — {kls} ({s.nisn})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {selectedStudent && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Kartu Saya</span>
            </button>
          )}
        </div>

        {selectedStudent ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col items-center gap-6">
            <div className="flex flex-wrap items-center justify-center gap-8">
              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 no-print">
                  Tampak Depan
                </span>
                <StudentIdCardFace
                  side="front"
                  student={selectedStudent}
                  kelasName={selectedKelasName}
                  schoolName={effectiveSchoolName}
                  schoolAddress={effectiveSchoolAddress}
                  qrDataUrl={qrMap[selectedStudent.id] || ''}
                  signatureQrDataUrl={signatureQrMap[selectedStudent.id] || ''}
                  design={cardDesign}
                  scalePercent={115}
                />
              </div>

              <div className="flex flex-col items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 no-print">
                  Tampak Belakang
                </span>
                <StudentIdCardFace
                  side="back"
                  student={selectedStudent}
                  kelasName={selectedKelasName}
                  schoolName={effectiveSchoolName}
                  schoolAddress={effectiveSchoolAddress}
                  qrDataUrl={qrMap[selectedStudent.id] || ''}
                  signatureQrDataUrl={signatureQrMap[selectedStudent.id] || ''}
                  design={cardDesign}
                  scalePercent={115}
                />
              </div>
            </div>

            <div className="w-full max-w-2xl border-t border-slate-100 pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs no-print">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] text-slate-500">Nama Siswa</div>
                <div className="font-semibold text-slate-900 truncate mt-0.5">
                  {selectedStudent.namaSiswa}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] text-slate-500">NISN</div>
                <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                  {selectedStudent.nisn}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] text-slate-500">Kelas</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedKelasName}</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] text-slate-500">Kode QR</div>
                <div className="font-mono-tabular font-semibold text-blue-700 mt-0.5">
                  {selectedStudent.kodeQr}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Data siswa belum tersedia.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="kartu-student-select" className="block text-[11px] font-medium text-slate-500">
              Siswa Pratinjau
            </label>
            <select
              id="kartu-student-select"
              value={selectedStudent?.id ?? ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900"
            >
              {state.siswa.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.namaSiswa} ({s.nisn})
                </option>
              ))}
            </select>
          </div>

          {selectedStudent && (
            <label className="inline-flex items-center gap-1.5 px-3 py-2 mt-3 sm:mt-0 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{isProcessingPhoto ? 'Menghapus Latar...' : 'Unggah Foto Cut-Out'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadStudentCutout}
                className="sr-only"
              />
            </label>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-2 mt-3 sm:mt-0 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{cardDesign.logoUrl ? 'Ganti Logo Kartu' : 'Unggah Logo Kartu'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadCardLogo(e, 'logoUrl')}
              className="sr-only"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right">
            <div className="text-[11px] font-semibold text-slate-700">
              {printTargetSummary} · {printSideLabel}
            </div>
            <div className="text-[11px] text-slate-500 font-mono-tabular">
              Ukuran Fisik: {cardSizeMm.widthMm} × {cardSizeMm.heightMm} mm ({printSettings.scalePercent}%)
            </div>
          </div>
          <button
            type="button"
            disabled={printItems.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Cetak Kartu ({printItems.length} sisi)
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 no-print">
        {/* Left: Live Card Preview */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-display font-semibold text-slate-900">
                Pratinjau Kartu Pelajar Cut-Out
              </h3>
              <p className="text-xs text-slate-500">
                Latar foto dihapus otomatis agar menyatu langsung dengan desain kartu dan QR Code absensi siap pindai
              </p>
            </div>
            <CreditCard className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          </div>

          {selectedStudent && (
            <div className="flex flex-wrap items-center justify-center gap-6 py-2">
              <StudentIdCardFace
                side="front"
                student={selectedStudent}
                kelasName={state.kelas.find((k) => k.id === selectedStudent.idKelas)?.namaKelas ?? '-'}
                schoolName={effectiveSchoolName}
                schoolAddress={effectiveSchoolAddress}
                qrDataUrl={qrMap[selectedStudent.id] || ''}
                signatureQrDataUrl={signatureQrMap[selectedStudent.id] || ''}
                design={cardDesign}
                scalePercent={printSettings.scalePercent}
              />
              <StudentIdCardFace
                side="back"
                student={selectedStudent}
                kelasName={state.kelas.find((k) => k.id === selectedStudent.idKelas)?.namaKelas ?? '-'}
                schoolName={effectiveSchoolName}
                schoolAddress={effectiveSchoolAddress}
                qrDataUrl={qrMap[selectedStudent.id] || ''}
                signatureQrDataUrl={signatureQrMap[selectedStudent.id] || ''}
                design={cardDesign}
                scalePercent={printSettings.scalePercent}
              />
            </div>
          )}

          {/* Quick QR Code Enlargement & Position Bar directly below preview */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <QrCode className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="font-semibold text-slate-800">
                  Ukuran QR Code Absensi:
                </span>
                <span className="font-mono-tabular font-bold text-blue-700">
                  {qrSizePercent}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                <input
                  type="range"
                  aria-label="Ukuran QR Code Absensi"
                  min={80}
                  max={165}
                  step={5}
                  value={qrSizePercent}
                  onChange={(e) => updateCardDesign({ qrSizePercent: Number(e.target.value) })}
                  className="w-32 accent-blue-700"
                />
                <div className="flex items-center gap-1">
                  {QR_SIZE_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => updateCardDesign({ qrSizePercent: preset.value })}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        qrSizePercent === preset.value
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  Posisi Naik QR Code:
                </span>
                <span className="font-mono-tabular font-bold text-blue-700">
                  +{photoConfig.qrRaisePx} px
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  aria-label="Posisi Naik QR Code"
                  min={0}
                  max={16}
                  step={1}
                  value={photoConfig.qrRaisePx}
                  onChange={(e) => updateCardDesign({ qrRaisePx: Number(e.target.value) })}
                  className="w-32 accent-blue-700"
                />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActivePanel('desain')}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                  >
                    Atur Foto (Admin)
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Print batch selection: Per Kelas, Per Siswa, or Manual Multi-Select */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-slate-800">
                  Target Data Cetak Kartu ({studentsToPrint.length} kartu siap cetak)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Pilih cetak seluruh siswa dalam satu kelas, satu siswa terpilih, atau centang data tertentu
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPrintMode('kelas')}
                aria-pressed={printMode === 'kelas'}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                  printMode === 'kelas'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Per Kelas
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('single')}
                aria-pressed={printMode === 'single'}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                  printMode === 'single'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <UserIcon className="w-3.5 h-3.5" />
                Per Siswa (1 Data)
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('manual')}
                aria-pressed={printMode === 'manual'}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                  printMode === 'manual'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Pilih Data Manual
              </button>
            </div>

            {printMode === 'kelas' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex-1 min-w-[200px]">
                    <label
                      htmlFor="kartu-print-kelas-select"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Pilih Kelas untuk Dicetak
                    </label>
                    <select
                      id="kartu-print-kelas-select"
                      value={effectivePrintKelasId}
                      onChange={(e) => handleSelectPrintKelas(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      {state.kelas.length === 0 ? (
                        <option value="">Belum ada kelas tersedia</option>
                      ) : (
                        state.kelas.map((k) => {
                          const count = state.siswa.filter((s) => s.idKelas === k.id).length;
                          return (
                            <option key={k.id} value={k.id}>
                              Kelas {k.namaKelas} ({count} siswa)
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>
                </div>

                {state.kelas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {state.kelas.map((k) => {
                      const count = state.siswa.filter((s) => s.idKelas === k.id).length;
                      const active = effectivePrintKelasId === k.id;
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => handleSelectPrintKelas(k.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            active
                              ? 'bg-blue-50 border-blue-400 text-blue-800 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {k.namaKelas} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}

                {studentsToPrint.length > 0 ? (
                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-700">Siswa tercakup:</span>
                    {studentsToPrint.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedStudentId(s.id)}
                        className={`px-2 py-0.5 rounded border text-[11px] transition-colors ${
                          selectedStudent?.id === s.id
                            ? 'bg-white border-blue-400 text-blue-800 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {s.namaSiswa}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-700">
                    Belum ada siswa pada kelas ini. Tambahkan atau pindahkan siswa di menu Data Siswa.
                  </p>
                )}
              </div>
            )}

            {printMode === 'single' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label
                  htmlFor="kartu-print-single-select"
                  className="block text-[11px] font-medium text-slate-600"
                >
                  Siswa yang Akan Dicetak (1 Kartu)
                </label>
                <select
                  id="kartu-print-single-select"
                  value={selectedStudent?.id ?? ''}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {state.siswa.map((s) => {
                    const kelasName = state.kelas.find((k) => k.id === s.idKelas)?.namaKelas ?? '-';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.namaSiswa} — Kelas {kelasName} ({s.nisn})
                      </option>
                    );
                  })}
                </select>
                {selectedStudent && (
                  <p className="text-[11px] text-slate-600">
                    Hanya kartu milik <span className="font-semibold text-slate-800">{selectedStudent.namaSiswa}</span> yang ditampilkan di lembar cetak.
                  </p>
                )}
              </div>
            )}

            {printMode === 'manual' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[170px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Cari siswa untuk dicetak"
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Cari nama / NISN / QR..."
                      className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <select
                    aria-label="Filter kelas pilihan cetak"
                    value={manualFilterKelasId}
                    onChange={(e) => setManualFilterKelasId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="all">Semua Kelas</option>
                    {state.kelas.map((k) => (
                      <option key={k.id} value={k.id}>
                        Kelas {k.namaKelas}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700">
                    Terpilih {studentsToPrint.length} dari {state.siswa.length} siswa
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {selectedStudent && (
                      <button
                        type="button"
                        onClick={() => setSelectedPrintIds([selectedStudent.id])}
                        className="text-teal-700 font-semibold hover:underline"
                      >
                        Hanya {selectedStudent.namaSiswa.split(' ')[0]}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const visibleIds = filteredManualStudents.map((s) => s.id);
                        setSelectedPrintIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      }}
                      className="text-blue-700 font-semibold hover:underline"
                    >
                      {manualFilterKelasId === 'all' && !manualSearch.trim()
                        ? 'Pilih Semua'
                        : 'Pilih Hasil Filter'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPrintIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                  {manualGroupedStudents.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Tidak ada siswa yang cocok dengan filter pencarian.
                    </p>
                  ) : (
                    manualGroupedStudents.map((group) => (
                      <div key={group.kelasId} className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Kelas {group.namaKelas} ({group.students.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {group.students.map((s) => {
                            const checked = selectedPrintIds.includes(s.id);
                            return (
                              <label
                                key={s.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePrintStudent(s.id)}
                                  className="rounded border-slate-300"
                                />
                                <span>{s.namaSiswa}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Kertas & Ukuran + Desain Kartu Panel */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full">
            <button
              type="button"
              onClick={() => setActivePanel('kertas')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activePanel === 'kertas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Kertas &amp; Ukuran
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('desain')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activePanel === 'desain' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Desain Kartu
            </button>
          </div>

          {activePanel === 'kertas' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="paper-size-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Kertas
                  </label>
                  <select
                    id="paper-size-select"
                    value={printSettings.paperSize}
                    onChange={(e) => updatePrintSettings({ paperSize: e.target.value as PaperSizeId })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="F4">F4 / Folio (215 × 330 mm)</option>
                    <option value="Letter">Surat / Letter (215.9 × 279.4 mm)</option>
                    <option value="CR80">PVC CR-80 (85.6 × 53.98 mm)</option>
                    <option value="Custom">Ukuran Kustom (mm)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="paper-orient-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Orientasi Kertas
                  </label>
                  <select
                    id="paper-orient-select"
                    value={printSettings.paperOrientation}
                    onChange={(e) =>
                      updatePrintSettings({ paperOrientation: e.target.value as PaperOrientation })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="portrait">Potret (Berdiri)</option>
                    <option value="landscape">Lanskap (Mendatar)</option>
                  </select>
                </div>
              </div>

              {printSettings.paperSize === 'Custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="custom-w-mm" className="block text-xs font-medium text-slate-700 mb-1">
                      Lebar Kustom (mm)
                    </label>
                    <input
                      id="custom-w-mm"
                      type="number"
                      min={50}
                      max={600}
                      value={printSettings.customWidthMm}
                      onChange={(e) => updatePrintSettings({ customWidthMm: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="custom-h-mm" className="block text-xs font-medium text-slate-700 mb-1">
                      Tinggi Kustom (mm)
                    </label>
                    <input
                      id="custom-h-mm"
                      type="number"
                      min={50}
                      max={600}
                      value={printSettings.customHeightMm}
                      onChange={(e) => updatePrintSettings({ customHeightMm: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="print-cols" className="block text-xs font-medium text-slate-700 mb-1">
                    Kolom Cetak
                  </label>
                  <input
                    id="print-cols"
                    type="number"
                    min={1}
                    max={4}
                    value={printSettings.columns}
                    onChange={(e) => updatePrintSettings({ columns: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="print-margin" className="block text-xs font-medium text-slate-700 mb-1">
                    Margin (mm)
                  </label>
                  <input
                    id="print-margin"
                    type="number"
                    min={0}
                    max={40}
                    value={printSettings.marginMm}
                    onChange={(e) => updatePrintSettings({ marginMm: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="print-gap" className="block text-xs font-medium text-slate-700 mb-1">
                    Jarak Kartu (mm)
                  </label>
                  <input
                    id="print-gap"
                    type="number"
                    min={0}
                    max={30}
                    value={printSettings.gapMm}
                    onChange={(e) => updatePrintSettings({ gapMm: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="card-scale-range" className="font-semibold text-slate-800">
                    Skala Besar/Kecil Kartu Cetak (60%–150%)
                  </label>
                  <span className="font-mono-tabular font-semibold text-blue-700">
                    {printSettings.scalePercent}%
                  </span>
                </div>
                <input
                  id="card-scale-range"
                  type="range"
                  min={60}
                  max={150}
                  step={5}
                  value={printSettings.scalePercent}
                  onChange={(e) => updatePrintSettings({ scalePercent: Number(e.target.value) })}
                  className="w-full accent-blue-700"
                />
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {SCALE_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => updatePrintSettings({ scalePercent: p.value })}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-medium border text-center transition-colors ${
                        printSettings.scalePercent === p.value
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <span className="block text-xs font-semibold text-slate-800">
                  Tampilan Sisi Kartu Cetak
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'both', label: 'Depan & Belakang' },
                      { id: 'front', label: 'Depan Saja' },
                      { id: 'back', label: 'Belakang Saja' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrintSettings({ printSides: opt.id })}
                      aria-pressed={printSides === opt.id}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-semibold border transition-colors ${
                        printSides === opt.id
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1 text-slate-700">
                <div className="flex justify-between">
                  <span>Ukuran Kertas:</span>
                  <span className="font-mono-tabular font-semibold">
                    {sheetLayout.paperWidthMm} × {sheetLayout.paperHeightMm} mm
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Ukuran Fisik Kartu:</span>
                  <span className="font-mono-tabular font-semibold">
                    {sheetLayout.cardWidthMm} × {sheetLayout.cardHeightMm} mm
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Kapasitas per Lembar:</span>
                  <span className="font-mono-tabular font-semibold">
                    {sheetLayout.effectiveColumns} kolom × {sheetLayout.rowsPerPage} baris ({sheetLayout.cardsPerPage} kartu)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total Dicetak:</span>
                  <span className="font-mono-tabular font-semibold text-blue-700">
                    {studentsToPrint.length} siswa · {printItems.length} sisi kartu
                  </span>
                </div>
              </div>
            </div>
          )}

          {activePanel === 'desain' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-orient-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Orientasi Kartu
                  </label>
                  <select
                    id="card-orient-select"
                    value={cardDesign.orientation}
                    onChange={(e) =>
                      updateCardDesign({ orientation: e.target.value as CardOrientation })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="landscape">Lanskap CR-80</option>
                    <option value="portrait">Potret (Heksagonal)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="card-theme-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Latar Belakang Kartu
                  </label>
                  <select
                    id="card-theme-select"
                    value={cardDesign.theme}
                    onChange={(e) => updateCardDesign({ theme: e.target.value as CardThemeId })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="teal-wave">Gelombang Teal</option>
                    <option value="blue-wave">Gelombang Biru</option>
                    <option value="emerald-gold">Hijau Zamrud &amp; Emas</option>
                    <option value="custom">Gambar Unggahan Sendiri</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label htmlFor="card-header-color" className="block text-xs font-medium text-slate-700 mb-1">
                    Warna Header Kartu
                  </label>
                  <input
                    id="card-header-color"
                    type="color"
                    value={cardDesign.headerColor}
                    onChange={(e) => updateCardDesign({ headerColor: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 p-1 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Latar Sendiri</span>
                    <input type="file" accept="image/*" onChange={handleUploadCustomBg} className="sr-only" />
                  </label>
                </div>
              </div>

              {/* Dual School Logo Upload inside Desain Kartu */}
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
                <span className="block text-xs font-semibold text-slate-800">
                  Logo pada Header Kartu (Dapat Diunggah)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Primary Logo (Left) */}
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Logo Utama (Kiri)
                      </span>
                      {cardDesign.logoUrl && (
                        <button
                          type="button"
                          onClick={() => updateCardDesign({ logoUrl: undefined })}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                        {cardDesign.logoUrl ? (
                          <img
                            src={cardDesign.logoUrl}
                            alt="Logo Utama Kartu"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{cardDesign.logoUrl ? 'Ganti Logo' : 'Unggah Logo Sekolah'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleUploadCardLogo(e, 'logoUrl')}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Secondary Logo (Right) */}
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Logo Kedua (Kanan)
                      </span>
                      {cardDesign.logoSecondaryUrl && (
                        <button
                          type="button"
                          onClick={() => updateCardDesign({ logoSecondaryUrl: undefined })}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                        {cardDesign.logoSecondaryUrl ? (
                          <img
                            src={cardDesign.logoSecondaryUrl}
                            alt="Logo Kedua Kartu"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{cardDesign.logoSecondaryUrl ? 'Ganti Logo' : 'Unggah Logo Kedua'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleUploadCardLogo(e, 'logoSecondaryUrl')}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Admin Student Photo Clarity & Position Controls */}
              <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-900">
                      Pengaturan Foto Siswa (Admin)
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Atur mode cut-out/foto asli, kecerahan, kontras, zoom, dan posisi foto agar jelas
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleResetPhotoSettings}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Reset Foto
                    </button>
                  )}
                </div>

                {!isAdmin ? (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-2">
                    Pengaturan foto lanjutan hanya dapat diubah oleh peran Admin / Tata Usaha.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-700 mb-1">
                        Mode Tampilan Foto Siswa
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'cutout', label: 'Cut-Out (Tanpa Latar)' },
                            { id: 'original', label: 'Foto Asli (Bingkai Jelas)' },
                          ] as { id: CardPhotoDisplayMode; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateCardDesign({ photoDisplayMode: opt.id })}
                            aria-pressed={photoConfig.photoDisplayMode === opt.id}
                            className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border transition-colors ${
                              photoConfig.photoDisplayMode === opt.id
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-zoom" className="font-medium text-slate-700">
                            Zoom Foto
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoScalePercent}%
                          </span>
                        </div>
                        <input
                          id="admin-photo-zoom"
                          type="range"
                          min={80}
                          max={150}
                          step={2}
                          value={photoConfig.photoScalePercent}
                          onChange={(e) =>
                            updateCardDesign({ photoScalePercent: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-tolerance" className="font-medium text-slate-700">
                            Toleransi Hapus Latar
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoCutoutTolerance}
                          </span>
                        </div>
                        <input
                          id="admin-photo-tolerance"
                          type="range"
                          min={8}
                          max={55}
                          step={1}
                          value={photoConfig.photoCutoutTolerance}
                          onChange={(e) =>
                            updateCardDesign({ photoCutoutTolerance: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-brightness" className="font-medium text-slate-700">
                            Kecerahan
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoBrightness}%
                          </span>
                        </div>
                        <input
                          id="admin-photo-brightness"
                          type="range"
                          min={80}
                          max={135}
                          step={1}
                          value={photoConfig.photoBrightness}
                          onChange={(e) =>
                            updateCardDesign({ photoBrightness: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-contrast" className="font-medium text-slate-700">
                            Kontras / Ketajaman
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoContrast}%
                          </span>
                        </div>
                        <input
                          id="admin-photo-contrast"
                          type="range"
                          min={85}
                          max={145}
                          step={1}
                          value={photoConfig.photoContrast}
                          onChange={(e) =>
                            updateCardDesign({ photoContrast: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-offset-x" className="font-medium text-slate-700">
                            Geser Kiri/Kanan
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoOffsetX} px
                          </span>
                        </div>
                        <input
                          id="admin-photo-offset-x"
                          type="range"
                          min={-25}
                          max={25}
                          step={1}
                          value={photoConfig.photoOffsetX}
                          onChange={(e) =>
                            updateCardDesign({ photoOffsetX: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <label htmlFor="admin-photo-offset-y" className="font-medium text-slate-700">
                            Geser Atas/Bawah
                          </label>
                          <span className="font-mono-tabular font-semibold text-blue-700">
                            {photoConfig.photoOffsetY} px
                          </span>
                        </div>
                        <input
                          id="admin-photo-offset-y"
                          type="range"
                          min={-25}
                          max={25}
                          step={1}
                          value={photoConfig.photoOffsetY}
                          onChange={(e) =>
                            updateCardDesign({ photoOffsetY: Number(e.target.value) })
                          }
                          className="w-full accent-blue-700"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedStudent && (
                        <button
                          type="button"
                          disabled={isProcessingPhoto || !selectedStudent.fotoUrl}
                          onClick={() => void handleReprocessCutout([selectedStudent.id])}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Proses Ulang Cut-Out Siswa Ini
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isProcessingPhoto}
                        onClick={() =>
                          void handleReprocessCutout(state.siswa.map((s) => s.id))
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-blue-200 bg-white hover:bg-blue-50 text-[11px] font-semibold text-blue-700 disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Terapkan ke Semua Foto
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Editable Card Texts */}
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                <span className="block text-xs font-semibold text-slate-800">
                  Kustomisasi Tulisan Kartu Pelajar
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="card-custom-school-name" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Nama Sekolah / Instansi di Kartu
                    </label>
                    <input
                      id="card-custom-school-name"
                      type="text"
                      value={cardDesign.customSchoolName ?? ''}
                      placeholder={state.pengaturan.namaSekolah}
                      onChange={(e) => updateCardDesign({ customSchoolName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-subtitle-text" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Subjudul Header Kartu
                    </label>
                    <input
                      id="card-subtitle-text"
                      type="text"
                      value={cardDesign.cardSubtitle ?? 'KARTU PELAJAR DIGITAL · SIPAS'}
                      placeholder="KARTU PELAJAR DIGITAL · SIPAS"
                      onChange={(e) => updateCardDesign({ cardSubtitle: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="card-custom-address" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Alamat / Keterangan Tambahan Kartu
                  </label>
                  <input
                    id="card-custom-address"
                    type="text"
                    value={cardDesign.customSchoolAddress ?? ''}
                    placeholder={state.pengaturan.alamatSekolah}
                    onChange={(e) => updateCardDesign({ customSchoolAddress: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="card-back-title" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Judul Bagian Belakang
                    </label>
                    <input
                      id="card-back-title"
                      type="text"
                      value={cardDesign.backTitle ?? 'Ketentuan Kartu Pelajar'}
                      placeholder="Ketentuan Kartu Pelajar"
                      onChange={(e) => updateCardDesign({ backTitle: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-signature-title" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Label Jabatan Tanda Tangan
                    </label>
                    <input
                      id="card-signature-title"
                      type="text"
                      value={cardDesign.signatureTitle ?? 'Mengetahui, Kepala Sekolah'}
                      placeholder="Mengetahui, Kepala Sekolah"
                      onChange={(e) => updateCardDesign({ signatureTitle: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-kepsek" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    id="card-kepsek"
                    type="text"
                    value={cardDesign.kepalaSekolah}
                    onChange={(e) => updateCardDesign({ kepalaSekolah: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="card-nip" className="block text-xs font-medium text-slate-700 mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    id="card-nip"
                    type="text"
                    value={cardDesign.nipKepalaSekolah}
                    onChange={(e) => updateCardDesign({ nipKepalaSekolah: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="card-back-note" className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Belakang Kartu
                </label>
                <textarea
                  id="card-back-note"
                  rows={3}
                  value={cardDesign.catatanBelakang}
                  onChange={(e) => updateCardDesign({ catatanBelakang: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Printable Sheet Preview (visible on screen AND print) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 print-only-sheet">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 no-print">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900">
              Lembar Cetak Kartu Pelajar Siswa ({printSettings.paperSize})
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              {printTargetSummary} · {printSideLabel} ({printItems.length} sisi) · {sheetLayout.paperWidthMm} × {sheetLayout.paperHeightMm} mm · Margin {printSettings.marginMm} mm · Jarak {printSettings.gapMm} mm · Skala {printSettings.scalePercent}%
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'both', label: 'Depan & Belakang' },
                { id: 'front', label: 'Depan Saja' },
                { id: 'back', label: 'Belakang Saja' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrintSettings({ printSides: opt.id })}
                aria-pressed={printSides === opt.id}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  printSides === opt.id
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {printItems.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-600 no-print">
            Belum ada data siswa yang dipilih untuk dicetak. Pilih kelas, siswa tunggal, atau centang siswa pada mode Pilih Data Manual di atas.
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div
              className="mx-auto bg-white border border-dashed border-slate-300 print:border-none"
              style={{
                width: `${sheetLayout.paperWidthMm}mm`,
                minHeight: `${sheetLayout.paperHeightMm}mm`,
                padding: `${printSettings.marginMm}mm`,
              }}
            >
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `repeat(${sheetLayout.effectiveColumns}, ${sheetLayout.cardWidthMm}mm)`,
                  gap: `${printSettings.gapMm}mm`,
                }}
              >
                {printItems.map((item) => (
                  <div
                    key={`${item.student.id}-${item.side}`}
                    className="break-inside-avoid"
                    style={{
                      width: `${sheetLayout.cardWidthMm}mm`,
                      height: `${sheetLayout.cardHeightMm}mm`,
                    }}
                  >
                    <StudentIdCardFace
                      side={item.side}
                      student={item.student}
                      kelasName={state.kelas.find((k) => k.id === item.student.idKelas)?.namaKelas ?? '-'}
                      schoolName={effectiveSchoolName}
                      schoolAddress={effectiveSchoolAddress}
                      qrDataUrl={qrMap[item.student.id] || ''}
                      signatureQrDataUrl={signatureQrMap[item.student.id] || ''}
                      design={cardDesign}
                      scalePercent={printSettings.scalePercent}
                      usePhysicalMm
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

interface StudentIdCardFaceProps {
  side: 'front' | 'back';
  student: Siswa;
  kelasName: string;
  schoolName: string;
  schoolAddress: string;
  qrDataUrl: string;
  signatureQrDataUrl: string;
  design: SipasState['pengaturan']['cardDesign'];
  scalePercent: number;
  usePhysicalMm?: boolean;
}

const StudentIdCardFace: React.FC<StudentIdCardFaceProps> = ({
  side,
  student,
  kelasName,
  schoolName,
  schoolAddress,
  qrDataUrl,
  signatureQrDataUrl,
  design,
  scalePercent,
  usePhysicalMm = false,
}) => {
  const isPortrait = design.orientation === 'portrait';
  const scaleFactor = scalePercent / 100;

  // Screen preview base pixels (approx 3.8px per mm for crisp visibility, scaled proportionally)
  const previewScale = usePhysicalMm ? 1 : Math.max(0.75, Math.min(1.25, scaleFactor));
  const widthStyle = usePhysicalMm
    ? '100%'
    : isPortrait
      ? `${Math.round(215 * previewScale)}px`
      : `${Math.round(336 * previewScale)}px`;
  const heightStyle = usePhysicalMm
    ? '100%'
    : isPortrait
      ? `${Math.round(336 * previewScale)}px`
      : `${Math.round(212 * previewScale)}px`;

  const themePalette = {
    'teal-wave': {
      bg: '#F0FDFA',
      wave1: '#0D9488',
      wave2: '#14B8A6',
      accent: '#0F766E',
    },
    'blue-wave': {
      bg: '#EFF6FF',
      wave1: '#1D4ED8',
      wave2: '#3B82F6',
      accent: '#1E40AF',
    },
    'emerald-gold': {
      bg: '#ECFDF5',
      wave1: '#059669',
      wave2: '#D97706',
      accent: '#065F46',
    },
    custom: {
      bg: '#F8FAFC',
      wave1: '#0F766E',
      wave2: '#0B63CE',
      accent: '#0F172A',
    },
  }[design.theme];

  const photoConfig = resolveCardPhotoConfig(design);
  const photoImgStyle = buildCardPhotoImageStyle(photoConfig);
  const photoSrc =
    photoConfig.photoDisplayMode === 'original'
      ? student.fotoUrl || student.fotoCutoutUrl
      : student.fotoCutoutUrl || student.fotoUrl;
  const qrPercent = design.qrSizePercent ?? 140;
  const qrPx = computeCardQrSizePx(qrPercent, design.orientation, previewScale);
  const qrMm = Number(
    ((isPortrait ? 15 : 16) * (Math.max(80, Math.min(165, qrPercent)) / 100) * scaleFactor).toFixed(1)
  );
  const qrImgStyle = usePhysicalMm
    ? { width: `${qrMm}mm`, height: `${qrMm}mm` }
    : { width: `${qrPx}px`, height: `${qrPx}px` };
  const qrRaiseStyle = usePhysicalMm
    ? { transform: `translateY(-${(photoConfig.qrRaisePx * 0.24 * scaleFactor).toFixed(1)}mm)` }
    : { transform: `translateY(-${Math.round(photoConfig.qrRaisePx * previewScale)}px)` };
  const portraitQrRaiseStyle = usePhysicalMm
    ? { marginBottom: `${(photoConfig.qrRaisePx * 0.18 * scaleFactor).toFixed(1)}mm` }
    : { marginBottom: `${Math.round(photoConfig.qrRaisePx * 0.75 * previewScale)}px` };

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-slate-300 shadow-sm select-none flex flex-col justify-between"
      style={{
        width: widthStyle,
        height: heightStyle,
        backgroundColor: themePalette.bg,
      }}
    >
      {/* Background Wave SVG or Custom Image */}
      {design.theme === 'custom' && design.customBgUrl ? (
        <img
          src={design.customBgUrl}
          alt="Latar belakang kartu pelajar"
          className="absolute inset-0 w-full h-full object-cover opacity-45 pointer-events-none"
        />
      ) : (
        <svg
          viewBox="0 0 400 260"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <path
            d="M0,175 C110,130 240,220 400,155 L400,260 L0,260 Z"
            fill={themePalette.wave2}
            opacity="0.22"
          />
          <path
            d="M0,205 C140,170 260,245 400,190 L400,260 L0,260 Z"
            fill={themePalette.wave1}
            opacity="0.34"
          />
        </svg>
      )}

      {/* Header Strip with Optional Uploaded Logos & Editable Texts */}
      <div
        className="relative z-10 px-3 py-1.5 text-white flex items-center gap-2"
        style={{ backgroundColor: design.headerColor }}
      >
        {design.logoUrl && (
          <div className="w-6 h-6 rounded bg-white/95 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src={design.logoUrl}
              alt={`Logo ${schoolName}`}
              className="w-full h-full object-contain"
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold tracking-wide uppercase truncate">
            {schoolName}
          </div>
          <div className="text-[8px] opacity-90 truncate">
            {design.cardSubtitle?.trim() || 'KARTU PELAJAR DIGITAL · SIPAS'}
          </div>
        </div>
        {design.logoSecondaryUrl && (
          <div className="w-6 h-6 rounded bg-white/95 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src={design.logoSecondaryUrl}
              alt={`Logo Kedua ${schoolName}`}
              className="w-full h-full object-contain"
            />
          </div>
        )}
      </div>

      {/* Body */}
      {side === 'front' ? (
        isPortrait ? (
          <div className="relative z-10 flex-1 px-3 pt-1.5 pb-2.5 flex flex-col items-center justify-between gap-1 text-center">
            {/* Student Photo (Cut-Out or Original Framed) */}
            <div
              className={
                photoConfig.photoDisplayMode === 'original'
                  ? 'w-20 h-24 rounded-lg border-2 border-white shadow-sm bg-white overflow-hidden flex items-center justify-center shrink-0'
                  : 'w-24 h-24 flex items-end justify-center bg-transparent overflow-hidden shrink-0'
              }
            >
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt={student.namaSiswa}
                  style={{
                    ...photoImgStyle,
                    transformOrigin:
                      photoConfig.photoDisplayMode === 'original' ? 'center center' : 'bottom center',
                  }}
                  className={
                    photoConfig.photoDisplayMode === 'original'
                      ? 'w-full h-full object-cover object-top'
                      : 'w-full h-full object-contain object-bottom'
                  }
                />
              ) : (
                <span className="text-lg font-bold text-slate-700 pb-6">
                  {student.namaSiswa.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>

            <div className="space-y-0.5 shrink-0">
              <div className="text-xs font-display font-bold text-slate-900 leading-tight">
                {student.namaSiswa}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-700 leading-tight">
                NISN {student.nisn} · Kelas {kelasName}
              </div>
            </div>

            <div
              data-testid="card-front-qr-box"
              style={portraitQrRaiseStyle}
              className="flex flex-col items-center gap-0.5 bg-white rounded-lg px-1.5 py-1 border border-slate-200 shadow-sm shrink-0"
            >
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR ${student.kodeQr}`}
                  style={qrImgStyle}
                  className="block object-contain"
                />
              )}
              <div className="text-[8px] font-mono-tabular font-semibold text-slate-800 leading-none">
                {student.kodeQr}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative z-10 flex-1 px-3 pt-1 pb-0 grid grid-cols-12 items-end gap-2">
            {/* Student Photo (Cut-Out or Original Framed) */}
            <div className="col-span-4 h-full flex items-end justify-center bg-transparent overflow-hidden pt-1">
              {photoSrc ? (
                photoConfig.photoDisplayMode === 'original' ? (
                  <div className="w-[92%] h-[90%] mb-2 rounded-lg border-2 border-white shadow-sm bg-white overflow-hidden flex items-center justify-center">
                    <img
                      src={photoSrc}
                      alt={student.namaSiswa}
                      style={{ ...photoImgStyle, transformOrigin: 'center center' }}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                ) : (
                  <img
                    src={photoSrc}
                    alt={student.namaSiswa}
                    style={{ ...photoImgStyle, transformOrigin: 'bottom center' }}
                    className="w-full h-full max-h-full object-contain object-bottom"
                  />
                )
              ) : (
                <div className="text-lg font-bold text-slate-700 pb-6">
                  {student.namaSiswa.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            {/* Info & Enlarged Raised Scannable QR */}
            <div className="col-span-8 h-full flex flex-col justify-between pt-1 pb-2">
              <div className="space-y-0.5 leading-tight">
                <div className="text-xs font-display font-bold text-slate-900 leading-tight truncate">
                  {student.namaSiswa}
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-700 leading-tight">
                  NISN: {student.nisn}
                </div>
                <div className="text-[10px] text-slate-700 leading-tight">
                  Kelas: <span className="font-semibold">{kelasName}</span>
                </div>
              </div>

              <div className="flex items-end justify-between gap-2">
                <div className="space-y-0.5 min-w-0 pb-0.5">
                  <div className="text-[8px] font-mono-tabular font-semibold text-slate-800">
                    {student.kodeQr}
                  </div>
                  <div className="text-[8px] text-slate-600 leading-tight max-w-[115px] line-clamp-2">
                    {schoolAddress}
                  </div>
                </div>
                <div
                  data-testid="card-front-qr-box"
                  style={qrRaiseStyle}
                  className="bg-white p-1 rounded-lg border border-slate-200 shadow-sm shrink-0"
                >
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt={`QR ${student.kodeQr}`}
                      style={qrImgStyle}
                      className="block object-contain"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* BACK FACE */
        <div
          className={`relative z-10 flex-1 flex flex-col justify-between text-slate-700 ${
            isPortrait ? 'px-3.5 py-2.5 text-[9px]' : 'px-3 py-1.5 text-[8px]'
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-semibold text-slate-900 text-[9.5px] leading-tight">
              {design.backTitle?.trim() || 'Ketentuan Kartu Pelajar'}
            </div>
            <p
              className={`text-slate-700 ${
                isPortrait ? 'leading-relaxed text-[9px]' : 'leading-[1.3] text-[8px] line-clamp-3'
              }`}
            >
              {design.catatanBelakang}
            </p>
          </div>

          <div className="relative pt-1 border-t border-slate-300/60 flex flex-col items-center justify-center text-center">
            {!isPortrait && (
              <div className="absolute left-0 bottom-0 font-mono-tabular text-[6.5px] leading-tight text-left text-slate-600">
                <div>ID QR:</div>
                <div>{student.kodeQr}</div>
              </div>
            )}
            <div
              data-testid="card-back-signature-block"
              className="flex flex-col items-center text-center mx-auto"
            >
              <div className="text-[7.5px] text-slate-600 font-medium leading-tight">
                {design.signatureTitle?.trim() || 'Mengetahui, Kepala Sekolah'}
              </div>
              {signatureQrDataUrl && (
                <div className="my-0.5 bg-white p-0.5 rounded border border-slate-200 shadow-xs mx-auto">
                  <img
                    src={signatureQrDataUrl}
                    alt={`QR Tanda Tangan ${design.kepalaSekolah}`}
                    style={
                      usePhysicalMm
                        ? isPortrait
                          ? { width: '9.5mm', height: '9.5mm' }
                          : { width: '7.5mm', height: '7.5mm' }
                        : {
                            width: `${Math.round((isPortrait ? 36 : 28) * previewScale)}px`,
                            height: `${Math.round((isPortrait ? 36 : 28) * previewScale)}px`,
                          }
                    }
                    className="block object-contain mx-auto"
                  />
                </div>
              )}
              <div className="font-semibold text-slate-900 text-[8.5px] leading-tight">
                {design.kepalaSekolah}
              </div>
              <div className="font-mono-tabular text-[7px] text-slate-600 leading-tight whitespace-nowrap">
                NIP. {design.nipKepalaSekolah}
              </div>
            </div>
            {isPortrait && (
              <div className="mt-1 font-mono-tabular text-[7.5px] text-slate-600 whitespace-nowrap">
                ID QR: {student.kodeQr}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
