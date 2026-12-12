import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          Terpasang sebagai Aplikasi Offline
        </span>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Pasang Aplikasi</span>
      </button>
    );
  }

  if (isIOS || variant === 'panel') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
          <span>{isIOS ? 'Pasang di iPhone/iPad' : 'Cara Pasang Offline'}</span>
        </button>

        {showGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          >
            <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-3">
              <h3 id="pwa-guide-title" className="text-base font-display font-bold text-slate-900">
                Pasang SIPAS di Perangkat (Mode Offline)
              </h3>
              {isIOS ? (
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4">
                  <li>
                    Ketuk ikon <strong>Bagikan (Share)</strong> pada bilah bawah Safari.
                  </li>
                  <li>
                    Pilih menu <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Setelah terbuka sekali saat ada sinyal, aplikasi dapat dipakai kembali secara offline.
                  </li>
                </ol>
              ) : (
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4">
                  <li>
                    Buka aplikasi ini langsung di tab <strong>Google Chrome</strong> atau <strong>Microsoft Edge</strong> (bukan jendela pratinjau tersemat).
                  </li>
                  <li>
                    Klik ikon <strong>Install / Pasang Aplikasi</strong> di bilah alamat browser atau tombol <strong>Pasang Aplikasi</strong> di header.
                  </li>
                  <li>
                    Data absensi, siswa, kartu pelajar, dan jadwal tersimpan otomatis di perangkat meski jaringan terputus.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-lg bg-slate-900 text-white py-2 text-xs font-semibold hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
