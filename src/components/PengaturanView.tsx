import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  MessageCircle,
  RotateCcw,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BannerMediaItem,
  CardOrientation,
  CardPhotoDisplayMode,
  CardThemeId,
  PengaturanJam,
  SipasState,
  StaffUserDTO,
} from '../types/sipas';
import {
  getBannerMediaList,
  LOCAL_STORAGE_KEY,
  resolveCardPhotoConfig,
  validateBackupJson,
} from '../utils/sipasLogic';
import {
  buildWhatsAppUrl,
  isValidWhatsAppGroupUrl,
  normalizeWhatsAppNumber,
} from '../utils/whatsapp';
import {
  clearBannerMediaBlobs,
  deleteBannerMediaBlob,
  saveBannerMediaBlob,
} from '../utils/bannerMediaDb';
import { createInitialSipasState } from '../data/seedData';
import { SchoolLocationMap } from './SchoolLocationMap';
import { UserManagementPanel } from './UserManagementPanel';
import { MasterDataImportPanel } from './MasterDataImportPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PengaturanViewProps {
  state: SipasState;
  user: User | null;
  staffToken: string | null;
  currentStaffUser: StaffUserDTO | null;
  onSyncCurrentStaffUser: (updated: StaffUserDTO) => void;
  onStaffUsersChanged: (users: StaffUserDTO[]) => void;
  isSyncing: boolean;
  onUpdateState: (updater: (prev: SipasState) => SipasState) => void;
  onSyncCloud: () => void;
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  state,
  user,
  staffToken,
  currentStaffUser,
  onSyncCurrentStaffUser,
  onStaffUsersChanged,
  isSyncing,
  onUpdateState,
  onSyncCloud,
}) => {
  const [backupMessage, setBackupMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const isOnline = useOnlineStatus();

  const isAdmin = state.activeRole === 'admin';
  const photoConfig = resolveCardPhotoConfig(state.pengaturan.cardDesign);
  const qrSizePercent = state.pengaturan.cardDesign.qrSizePercent ?? 140;

  const updateJam = (id: string, patch: Partial<PengaturanJam>) => {
    onUpdateState((prev) => ({
      ...prev,
      pengaturanJam: prev.pengaturanJam.map((j) => (j.id === id ? { ...j, ...patch } : j)),
    }));
  };

  const handleDownloadJson = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sipas_cadangan_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage({ ok: true, text: 'File cadangan JSON berhasil diunduh.' });
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const validated = validateBackupJson(parsed);
        if (!validated.valid || !validated.state) {
          setBackupMessage({ ok: false, text: validated.error || 'Format JSON tidak valid.' });
          return;
        }
        onUpdateState(() => validated.state!);
        setBackupMessage({ ok: true, text: 'Data aplikasi berhasil dipulihkan dari cadangan JSON.' });
      } catch {
        setBackupMessage({ ok: false, text: 'Gagal membaca file JSON.' });
      }
    };
    reader.readAsText(file);
  };

  const handleResetDemo = () => {
    onUpdateState(() => createInitialSipasState());
    setConfirmReset(false);
    setBackupMessage({ ok: true, text: 'Data berhasil dikembalikan ke data awal SIPAS.' });
  };

  const compressBannerImageToBlob = (file: File): Promise<{ blob: Blob; fallbackUrl: string }> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawDataUrl = String(reader.result || '');
        const img = new Image();
        img.onload = () => {
          const maxW = 1600;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ blob: file, fallbackUrl: rawDataUrl });
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              resolve({
                blob: blob ?? file,
                fallbackUrl: rawDataUrl,
              });
            },
            'image/jpeg',
            0.86
          );
        };
        img.onerror = () => resolve({ blob: file, fallbackUrl: rawDataUrl });
        img.src = rawDataUrl;
      };
      reader.onerror = () => resolve({ blob: file, fallbackUrl: '' });
      reader.readAsDataURL(file);
    });

  const handleUploadDashboardBannerMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const added: BannerMediaItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const mediaId = `banner-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
      if (file.type.startsWith('video/')) {
        try {
          await saveBannerMediaBlob(mediaId, file);
          added.push({
            id: mediaId,
            type: 'video',
            url: URL.createObjectURL(file),
            name: file.name,
            storageKey: mediaId,
          });
        } catch {
          added.push({
            id: mediaId,
            type: 'video',
            url: URL.createObjectURL(file),
            name: file.name,
          });
        }
      } else if (file.type.startsWith('image/')) {
        const { blob, fallbackUrl } = await compressBannerImageToBlob(file);
        try {
          await saveBannerMediaBlob(mediaId, blob);
          added.push({
            id: mediaId,
            type: 'image',
            url: URL.createObjectURL(blob),
            name: file.name,
            storageKey: mediaId,
          });
        } catch {
          if (fallbackUrl) {
            added.push({
              id: mediaId,
              type: 'image',
              url: fallbackUrl,
              name: file.name,
            });
          }
        }
      }
    }

    if (added.length === 0) {
      setBackupMessage({ ok: false, text: 'Tidak ada file foto atau video yang valid dipilih.' });
      return;
    }

    onUpdateState((prev) => {
      const existing = prev.pengaturan.dashboardBannerMedia ?? [];
      const nextMedia = [...existing, ...added];
      return {
        ...prev,
        pengaturan: {
          ...prev.pengaturan,
          dashboardBannerMedia: nextMedia,
          dashboardBannerUrl: undefined,
        },
      };
    });
    setBackupMessage({
      ok: true,
      text: `${added.length} media banner berhasil ditambahkan dan akan berganti otomatis di Dashboard.`,
    });
    e.target.value = '';
  };

  const handleRemoveBannerItem = (item: BannerMediaItem) => {
    if (item.storageKey) {
      void deleteBannerMediaBlob(item.storageKey);
    }
    if (item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
    }
    onUpdateState((prev) => {
      const nextMedia = (prev.pengaturan.dashboardBannerMedia ?? []).filter((m) => m.id !== item.id);
      return {
        ...prev,
        pengaturan: {
          ...prev.pengaturan,
          dashboardBannerMedia: nextMedia.length > 0 ? nextMedia : undefined,
          dashboardBannerUrl: undefined,
        },
      };
    });
  };

  const handleUploadAppLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setBackupMessage({ ok: false, text: 'Silakan pilih file gambar yang valid (PNG, JPG, WebP, atau SVG).' });
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) return;
      if (file.type === 'image/svg+xml') {
        onUpdateState((prev) => ({
          ...prev,
          pengaturan: { ...prev.pengaturan, appLogoUrl: rawDataUrl },
        }));
        setBackupMessage({ ok: true, text: 'Logo aplikasi berhasil diperbarui.' });
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        const finalUrl = ctx
          ? (ctx.drawImage(img, 0, 0, canvas.width, canvas.height), canvas.toDataURL('image/png'))
          : rawDataUrl;
        onUpdateState((prev) => ({
          ...prev,
          pengaturan: { ...prev.pengaturan, appLogoUrl: finalUrl },
        }));
        setBackupMessage({ ok: true, text: 'Logo aplikasi berhasil diperbarui.' });
      };
      img.onerror = () => {
        setBackupMessage({ ok: false, text: 'Gagal memproses gambar logo aplikasi.' });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const customBannerList = state.pengaturan.dashboardBannerMedia ?? [];
  const activeBannerPreviewList = getBannerMediaList(state.pengaturan);

  return (
    <div className="space-y-6">
      {/* 0. Manajemen Pengguna & Hak Akses (Admin) */}
      <UserManagementPanel
        staffToken={staffToken}
        currentStaffUser={currentStaffUser}
        onSyncCurrentUser={onSyncCurrentStaffUser}
        onUsersChanged={onStaffUsersChanged}
      />

      {/* 0B. Impor & Kelola Data Master & Siswa (Admin) */}
      <MasterDataImportPanel
        state={state}
        isAdmin={isAdmin}
        onUpdateState={onUpdateState}
      />

      {/* 1. Jam Masuk & Hari Libur */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Pengaturan Jam Masuk &amp; Hari Libur (pengaturan_jam)
          </h3>
          <p className="text-xs text-slate-500">
            Menentukan batas Hadir vs Terlambat secara otomatis saat siswa memindai QR Code
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-2.5 sm:px-4">Hari</th>
                <th className="py-2.5 px-1.5 sm:px-4">Masuk Maks.</th>
                <th className="py-2.5 px-1.5 sm:px-4">Pulang Min.</th>
                <th className="py-2.5 px-2 sm:px-4">Libur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.pengaturanJam.map((j) => (
                <tr key={j.id}>
                  <td className="py-2.5 px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-slate-900">
                    {j.hari}
                  </td>
                  <td className="py-2.5 px-1.5 sm:px-4">
                    <input
                      type="time"
                      value={j.jamMasukMaksimal}
                      disabled={j.isLibur}
                      onChange={(e) => updateJam(j.id, { jamMasukMaksimal: e.target.value })}
                      aria-label={`Jam masuk maksimal ${j.hari}`}
                      className="w-[88px] sm:w-auto rounded-lg border border-slate-300 px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-mono-tabular disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-1.5 sm:px-4">
                    <input
                      type="time"
                      value={j.jamPulangMinimal}
                      disabled={j.isLibur}
                      onChange={(e) => updateJam(j.id, { jamPulangMinimal: e.target.value })}
                      aria-label={`Jam pulang minimal ${j.hari}`}
                      className="w-[88px] sm:w-auto rounded-lg border border-slate-300 px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-mono-tabular disabled:bg-slate-100"
                    />
                  </td>
                  <td className="py-2.5 px-2 sm:px-4">
                    <label className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={j.isLibur}
                        onChange={(e) => updateJam(j.id, { isLibur: e.target.checked })}
                        className="rounded border-slate-300"
                      />
                      <span>{j.isLibur ? 'Libur' : 'Aktif'}</span>
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 1B. Banner Dashboard (Multi Foto/Video) & Running Text */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Media Banner (Foto / Video) &amp; Running Text Dashboard
              </h3>
            <p className="text-xs text-slate-500">
              Unggah lebih dari 10 foto dan video sekaligus atau bertahap untuk berganti otomatis memenuhi ruang banner Dashboard
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-slate-600 tabular-nums">
          {customBannerList.length > 0
            ? `${customBannerList.length} media aktif`
            : 'Menggunakan 1 banner bawaan'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {activeBannerPreviewList.map((item, idx) => (
              <div
                key={item.id}
                className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 h-24 group"
              >
                {item.type === 'video' ? (
                  <video
                    src={item.url}
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={item.url}
                    alt={item.name || `Banner ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute left-1.5 bottom-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-[10px] font-medium text-white inline-flex items-center gap-1">
                  {item.type === 'video' ? <Film className="w-2.5 h-2.5" /> : <ImageIcon className="w-2.5 h-2.5" />}
                  <span>#{idx + 1}</span>
                </div>
                {customBannerList.length > 0 && (
                  <button
                    type="button"
                    aria-label={`Hapus banner ${idx + 1}`}
                    onClick={() => handleRemoveBannerItem(item)}
                    className="absolute right-1.5 top-1.5 p-1 rounded-md bg-rose-600 text-white hover:bg-rose-700 shadow-xs"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Tambah Foto / Video Banner</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleUploadDashboardBannerMedia}
                className="sr-only"
              />
            </label>
            {(customBannerList.length > 0 || state.pengaturan.dashboardBannerUrl) && (
              <button
                type="button"
                onClick={() => {
                  void clearBannerMediaBlobs();
                  for (const item of customBannerList) {
                    if (item.url.startsWith('blob:')) {
                      URL.revokeObjectURL(item.url);
                    }
                  }
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      dashboardBannerUrl: undefined,
                      dashboardBannerMedia: undefined,
                    },
                  }));
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                Kembalikan Default
              </button>
            )}
          </div>
        </div>

          <div className="lg:col-span-6 space-y-2">
            <label htmlFor="set-running-text" className="block text-xs font-medium text-slate-700">
              Teks Berjalan (Running Text) di Bawah Banner
            </label>
            <textarea
              id="set-running-text"
              rows={4}
              value={state.pengaturan.dashboardRunningText ?? ''}
              onChange={(e) =>
                onUpdateState((prev) => ({
                  ...prev,
                  pengaturan: { ...prev.pengaturan, dashboardRunningText: e.target.value },
                }))
              }
              placeholder="Tuliskan informasi sekolah atau pengumuman berjalan di sini..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed"
            />
            <p className="text-[11px] text-slate-500">
              Foto berganti otomatis setiap 5 detik dan video berlanjut otomatis setelah selesai diputar.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Profil Sekolah, Geofence & Desain Kartu */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Profil Sekolah, Logo Aplikasi, GPS &amp; WhatsApp Gateway
          </h3>
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {state.pengaturan.appLogoUrl ? (
                <img
                  src={state.pengaturan.appLogoUrl}
                  alt="Pratinjau Logo Aplikasi"
                  className="w-11 h-11 rounded-lg object-contain bg-[#0A2540] p-1 border border-slate-300 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-blue-500 to-emerald-500 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5 text-white" />
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-slate-900">Logo Aplikasi SIPAS</div>
                <div className="text-[11px] text-slate-500">
                  Tampil di bilah navigasi utama &amp; ikon tab browser
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Ubah Logo Aplikasi</span>
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Unggah Logo Aplikasi"
                  onChange={handleUploadAppLogo}
                  className="sr-only"
                />
              </label>
              {state.pengaturan.appLogoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateState((prev) => ({
                      ...prev,
                      pengaturan: { ...prev.pengaturan, appLogoUrl: undefined },
                    }));
                    setBackupMessage({ ok: true, text: 'Logo aplikasi dikembalikan ke ikon default.' });
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  Reset Default
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="set-school-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Sekolah
              </label>
              <input
                id="set-school-name"
                type="text"
                value={state.pengaturan.namaSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: { ...prev.pengaturan, namaSekolah: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="set-school-addr" className="block text-xs font-medium text-slate-700 mb-1">
                Alamat Sekolah
              </label>
              <input
                id="set-school-addr"
                type="text"
                value={state.pengaturan.alamatSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: { ...prev.pengaturan, alamatSekolah: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {/* Interactive Google Map for School Location & Geofence */}
            <div className="sm:col-span-2 pt-2 border-t border-slate-100">
              <SchoolLocationMap
                lat={state.pengaturan.latSekolah}
                lng={state.pengaturan.lngSekolah}
                radiusMeter={state.pengaturan.radiusMeter}
                schoolName={state.pengaturan.namaSekolah}
                address={state.pengaturan.alamatSekolah}
                editable={true}
                heightClassName="h-64 sm:h-72"
                onLocationChange={(newLat, newLng) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      latSekolah: newLat,
                      lngSekolah: newLng,
                    },
                  }))
                }
                onRadiusChange={(newRadius) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      radiusMeter: newRadius,
                    },
                  }))
                }
              />
            </div>

            <div>
              <label htmlFor="set-lat" className="block text-xs font-medium text-slate-700 mb-1">
                Latitude Sekolah
              </label>
              <input
                id="set-lat"
                type="number"
                step="0.0001"
                value={state.pengaturan.latSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: { ...prev.pengaturan, latSekolah: Number(e.target.value) },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="set-lng" className="block text-xs font-medium text-slate-700 mb-1">
                Longitude Sekolah
              </label>
              <input
                id="set-lng"
                type="number"
                step="0.0001"
                value={state.pengaturan.lngSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: { ...prev.pengaturan, lngSekolah: Number(e.target.value) },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="set-radius" className="block text-xs font-medium text-slate-700 mb-1">
                Radius Geofence GPS (meter)
              </label>
              <input
                id="set-radius"
                type="number"
                min={20}
                max={5000}
                value={state.pengaturan.radiusMeter}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: { ...prev.pengaturan, radiusMeter: Number(e.target.value) },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="set-wa" className="block text-xs font-medium text-slate-700 mb-1">
                Layanan WhatsApp Gateway
              </label>
              <select
                id="set-wa"
                value={state.pengaturan.waGatewayProvider}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      waGatewayProvider: e.target.value as 'Fonnte' | 'Wablas' | 'Simulasi',
                    },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="Fonnte">Fonnte API</option>
                <option value="Wablas">Wablas API</option>
                <option value="Simulasi">Mode Simulasi Lokal</option>
              </select>
            </div>

            {/* Nomor WA Resmi Sekolah (Integrasi Langsung wa.me) */}
            <div className="sm:col-span-2 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900">
                    Nomor WhatsApp Resmi Sekolah (Koneksi Langsung)
                  </span>
                </div>
                {buildWhatsAppUrl(
                  state.pengaturan.noWaSekolah,
                  `Halo Admin ${state.pengaturan.namaSekolah}, tes koneksi WhatsApp SIPAS.`
                ) && (
                  <a
                    href={
                      buildWhatsAppUrl(
                        state.pengaturan.noWaSekolah,
                        `Halo Admin ${state.pengaturan.namaSekolah}, tes koneksi WhatsApp SIPAS.`
                      )!
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700"
                  >
                    <span>Tes Buka WA</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div>
                <label htmlFor="set-wa-sekolah" className="block text-[11px] font-medium text-slate-700 mb-1">
                  No. WhatsApp Sekolah (format 08... atau 628...)
                </label>
                <input
                  id="set-wa-sekolah"
                  type="tel"
                  value={state.pengaturan.noWaSekolah ?? ''}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      pengaturan: { ...prev.pengaturan, noWaSekolah: e.target.value },
                    }))
                  }
                  placeholder="Contoh: 081234567800 atau 6281234567800"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono-tabular"
                />
                <p className="mt-1 text-[11px] text-slate-600">
                  {normalizeWhatsAppNumber(state.pengaturan.noWaSekolah) ? (
                    <>
                      Aktif:{' '}
                      <span className="font-mono-tabular font-semibold text-emerald-800">
                        wa.me/{normalizeWhatsAppNumber(state.pengaturan.noWaSekolah)}
                      </span>{' '}
                      — terhubung ke notifikasi absensi, kumpul tugas &amp; izin, pengumuman, dan obrolan orang tua.
                    </>
                  ) : (
                    'Isi nomor WhatsApp resmi sekolah (minimal 8 digit) untuk mengaktifkan tombol kirim langsung.'
                  )}
                </p>
              </div>

              {state.kelas.length > 0 && (
                <details className="pt-2 border-t border-emerald-200/70">
                  <summary className="text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                    Tautan Grup WA per Kelas — Opsional ({Object.values(state.pengaturan.waGroupLinksByKelas ?? {}).filter((v) => v.trim().length > 0).length}/{state.kelas.length} terisi)
                  </summary>
                  <div className="mt-2.5 grid grid-cols-1 gap-2">
                    {state.kelas.map((k) => {
                      const val = state.pengaturan.waGroupLinksByKelas?.[k.id] ?? '';
                      const isValid = isValidWhatsAppGroupUrl(val);
                      return (
                        <div key={k.id}>
                          <label
                            htmlFor={`set-wa-group-${k.id}`}
                            className="block text-[11px] font-medium text-slate-700 mb-0.5"
                          >
                            Grup WA Kelas {k.namaKelas}
                          </label>
                          <input
                            id={`set-wa-group-${k.id}`}
                            type="url"
                            value={val}
                            onChange={(e) =>
                              onUpdateState((prev) => ({
                                ...prev,
                                pengaturan: {
                                  ...prev.pengaturan,
                                  waGroupLinksByKelas: {
                                    ...(prev.pengaturan.waGroupLinksByKelas ?? {}),
                                    [k.id]: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder="https://chat.whatsapp.com/..."
                            className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs ${
                              isValid ? 'border-slate-300' : 'border-rose-400 text-rose-800'
                            }`}
                          />
                          {!isValid && (
                            <p className="text-[10px] text-rose-700 mt-0.5">
                              Gunakan tautan undangan resmi https://chat.whatsapp.com/...
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-display font-semibold text-slate-900">
            Default Desain Kartu Siswa
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="set-card-theme" className="block text-xs font-medium text-slate-700 mb-1">
                Latar Belakang
              </label>
              <select
                id="set-card-theme"
                value={state.pengaturan.cardDesign.theme}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      cardDesign: {
                        ...prev.pengaturan.cardDesign,
                        theme: e.target.value as CardThemeId,
                      },
                    },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="teal-wave">Gelombang Teal</option>
                <option value="blue-wave">Gelombang Biru</option>
                <option value="emerald-gold">Hijau Zamrud &amp; Emas</option>
                <option value="custom">Gambar Kustom</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-card-orient" className="block text-xs font-medium text-slate-700 mb-1">
                Orientasi Kartu
              </label>
              <select
                id="set-card-orient"
                value={state.pengaturan.cardDesign.orientation}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      cardDesign: {
                        ...prev.pengaturan.cardDesign,
                        orientation: e.target.value as CardOrientation,
                      },
                    },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="landscape">Lanskap CR-80</option>
                <option value="portrait">Potret (Heksagonal)</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-kepsek-name" className="block text-xs font-medium text-slate-700 mb-1">
                Kepala Sekolah
              </label>
              <input
                id="set-kepsek-name"
                type="text"
                value={state.pengaturan.cardDesign.kepalaSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      cardDesign: {
                        ...prev.pengaturan.cardDesign,
                        kepalaSekolah: e.target.value,
                      },
                    },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="set-kepsek-nip" className="block text-xs font-medium text-slate-700 mb-1">
                NIP Kepala Sekolah
              </label>
              <input
                id="set-kepsek-nip"
                type="text"
                value={state.pengaturan.cardDesign.nipKepalaSekolah}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    pengaturan: {
                      ...prev.pengaturan,
                      cardDesign: {
                        ...prev.pengaturan.cardDesign,
                        nipKepalaSekolah: e.target.value,
                      },
                    },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>

            <div className="sm:col-span-2 pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Pengaturan Foto &amp; QR Kartu Siswa (Admin)
                </span>
                {!isAdmin && (
                  <span className="text-[11px] font-medium text-amber-700">Hanya Admin</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="set-photo-mode" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Mode Tampilan Foto Siswa
                  </label>
                  <select
                    id="set-photo-mode"
                    disabled={!isAdmin}
                    value={photoConfig.photoDisplayMode}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            photoDisplayMode: e.target.value as CardPhotoDisplayMode,
                          },
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                  >
                    <option value="cutout">Cut-Out (Tanpa Latar)</option>
                    <option value="original">Foto Asli (Bingkai Jelas)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="set-photo-zoom" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Zoom Foto ({photoConfig.photoScalePercent}%)
                  </label>
                  <input
                    id="set-photo-zoom"
                    type="range"
                    disabled={!isAdmin}
                    min={80}
                    max={150}
                    step={2}
                    value={photoConfig.photoScalePercent}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            photoScalePercent: Number(e.target.value),
                          },
                        },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="set-photo-brightness" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Kecerahan Foto ({photoConfig.photoBrightness}%)
                  </label>
                  <input
                    id="set-photo-brightness"
                    type="range"
                    disabled={!isAdmin}
                    min={80}
                    max={135}
                    step={1}
                    value={photoConfig.photoBrightness}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            photoBrightness: Number(e.target.value),
                          },
                        },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="set-photo-contrast" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Kontras / Ketajaman ({photoConfig.photoContrast}%)
                  </label>
                  <input
                    id="set-photo-contrast"
                    type="range"
                    disabled={!isAdmin}
                    min={85}
                    max={145}
                    step={1}
                    value={photoConfig.photoContrast}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            photoContrast: Number(e.target.value),
                          },
                        },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="set-qr-size" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Ukuran QR Code ({qrSizePercent}%)
                  </label>
                  <input
                    id="set-qr-size"
                    type="range"
                    disabled={!isAdmin}
                    min={80}
                    max={165}
                    step={5}
                    value={qrSizePercent}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            qrSizePercent: Number(e.target.value),
                          },
                        },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="set-qr-raise" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Posisi Naik QR Code (+{photoConfig.qrRaisePx} px)
                  </label>
                  <input
                    id="set-qr-raise"
                    type="range"
                    disabled={!isAdmin}
                    min={0}
                    max={16}
                    step={1}
                    value={photoConfig.qrRaisePx}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        pengaturan: {
                          ...prev.pengaturan,
                          cardDesign: {
                            ...prev.pengaturan.cardDesign,
                            qrRaisePx: Number(e.target.value),
                          },
                        },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2B. Mode Offline & Instalasi Aplikasi (PWA) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            {isOnline ? (
              <Wifi className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <WifiOff className="w-5 h-5 text-amber-600 shrink-0" />
            )}
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Mode Offline &amp; Instalasi Aplikasi (PWA)
              </h3>
              <p className="text-xs text-slate-500">
                Status jaringan perangkat saat ini:{' '}
                <span className={`font-semibold ${isOnline ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isOnline ? 'Online (Terhubung)' : 'Offline (Menggunakan Cache Lokal)'}
                </span>
              </p>
            </div>
          </div>
          <PWAInstallButton variant="panel" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/50 space-y-1.5">
            <div className="font-semibold text-emerald-950">
              Berjalan Penuh Tanpa Internet (Offline)
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-700">
              <li>Pemindaian QR Code &amp; pencatatan absensi harian</li>
              <li>Kartu Siswa digital, edit foto/QR, &amp; cetak kartu</li>
              <li>Jadwal pelajaran, tugas, pengumuman, &amp; impor/ekspor CSV/JSON</li>
              <li>Semua data tersimpan otomatis di perangkat (localStorage &amp; IndexedDB)</li>
            </ul>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
            <div className="font-semibold text-slate-900">
              Solusi untuk Sekolah dengan Jaringan Minim
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-700">
              <li>
                <strong>Perangkat Tunggal (PWA):</strong> Buka sekali saat ada sinyal lalu pasang aplikasi; gunakan di pos absensi tanpa kuota internet, lalu cadangkan file JSON secara berkala.
              </li>
              <li>
                <strong>Multi-Perangkat Tanpa Internet (Wi-Fi Sekolah):</strong> Jalankan aplikasi di 1 laptop/PC server sekolah yang terhubung ke router Wi-Fi lokal agar guru dan admin dapat login &amp; berbagi data tanpa internet luar.
              </li>
              <li>
                <em>Peta Google Maps, Firebase Cloud, Google Workspace, &amp; kirim pesan WhatsApp hanya aktif saat sinyal tersedia.</em>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3. Penyimpanan & Cadangan Data Aplikasi */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900">
                Penyimpanan &amp; Cadangan Data Aplikasi
              </h3>
              <p className="text-xs text-slate-500">
                Tersimpan otomatis di browser pada kunci{' '}
                <code className="font-mono-tabular text-slate-800">{LOCAL_STORAGE_KEY}</code>
              </p>
            </div>
          </div>
        </div>

        {backupMessage && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              backupMessage.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {backupMessage.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{backupMessage.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            <Download className="w-4 h-4" />
            Unduh Cadangan JSON
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Pulihkan JSON</span>
            <input type="file" accept="application/json" onChange={handleRestoreJson} className="sr-only" />
          </label>

          {user && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onSyncCloud}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60"
            >
              <Cloud className="w-4 h-4" />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan ke Firebase Firestore'}</span>
            </button>
          )}

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data Demo
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetDemo}
                className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
              >
                Konfirmasi Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:underline"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
