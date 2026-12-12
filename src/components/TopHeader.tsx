import React from 'react';
import { Cloud, Lock, LogOut, Menu, Shield } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { StaffUserDTO } from '../types/sipas';
import { ROLE_LABELS } from '../utils/authLogic';
import type { NavTabId } from './Sidebar';
import { PWAInstallButton } from './PWAInstallButton';

interface TopHeaderProps {
  activeTab: NavTabId;
  schoolName: string;
  user: User | null;
  staffUser: StaffUserDTO | null;
  isSyncing: boolean;
  hasWorkspaceToken: boolean;
  onOpenMobileMenu: () => void;
  onOpenStaffLogin: () => void;
  onStaffLogout: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncCloud: () => void;
}

const TAB_TITLES: Record<NavTabId, string> = {
  dashboard: 'Dashboard Sekolah',
  'data-master': 'Data Master & Siswa',
  pembelajaran: 'Pembelajaran Digital',
  absensi: 'Absensi QR, GPS & Perizinan',
  'kartu-siswa': 'Kartu Pelajar Cut-Out & Cetak',
  laporan: 'Laporan & Google Workspace',
  pengaturan: 'Pengaturan Sistem & Cadangan',
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeTab,
  schoolName,
  user,
  staffUser,
  isSyncing,
  hasWorkspaceToken,
  onOpenMobileMenu,
  onOpenStaffLogin,
  onStaffLogout,
  onSignIn,
  onSignOut,
  onSyncCloud,
}) => {
  return (
    <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span className="truncate">{schoolName}</span>
            <span aria-hidden="true">/</span>
            <span className="truncate text-slate-700 font-medium">
              {TAB_TITLES[activeTab]}
            </span>
          </div>
          <h1 className="text-sm sm:text-lg font-display font-bold text-slate-900 leading-snug line-clamp-2 sm:truncate">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span className="hidden xl:inline text-xs text-slate-500 whitespace-nowrap tabular-nums">
          Selasa, 1 Desember 2026
        </span>

        <PWAInstallButton variant="header" />

        {staffUser ? (
          <div className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
            <Shield className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <div className="hidden sm:flex flex-col leading-tight pr-1">
              <span className="text-[11px] font-semibold text-slate-900 max-w-[130px] truncate">
                {staffUser.username}
              </span>
              <span className="text-[10px] text-slate-600 truncate">
                {ROLE_LABELS[staffUser.role]}
              </span>
            </div>
            <button
              type="button"
              onClick={onStaffLogout}
              aria-label="Keluar akun staf"
              title="Keluar akun staf"
              className="p-1 rounded text-slate-500 hover:text-rose-700 hover:bg-white transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenStaffLogin}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5 text-blue-700" />
            <span>Login Staf</span>
          </button>
        )}

        {user ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSyncCloud}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkron Cloud'}</span>
            </button>
            <div className="hidden sm:flex flex-col items-end text-right leading-tight px-1">
              <span className="text-xs font-semibold text-slate-800 max-w-[140px] truncate">
                {user.displayName || user.email}
              </span>
              <span className="text-[11px] text-slate-500">
                {hasWorkspaceToken ? 'Firestore + Workspace' : 'Firestore Terhubung'}
              </span>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Keluar akun Google"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
              title="Keluar akun Google"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="gsi-material-button"
          >
            <div className="gsi-material-button-state" />
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </div>
              <span className="gsi-material-button-contents">Sign in with Google</span>
            </div>
          </button>
        )}
      </div>
    </header>
  );
};
