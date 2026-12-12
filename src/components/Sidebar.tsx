import React from 'react';
import {
  BookOpen,
  CalendarCheck,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  Lock,
  LogOut,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { AppTabId, PortalRole, StaffUserDTO, UserRole } from '../types/sipas';
import { ROLE_LABELS, ROLE_SUBTITLES } from '../utils/authLogic';

export type NavTabId = AppTabId;

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  activeRole: UserRole;
  allowedTabs: readonly AppTabId[];
  staffUser: StaffUserDTO | null;
  portalRole: PortalRole;
  onChangePortalRole: (role: PortalRole) => void;
  adminPreviewRole: PortalRole | null;
  onChangeAdminPreviewRole: (role: PortalRole | null) => void;
  onOpenStaffLogin: () => void;
  onStaffLogout: () => void;
  schoolName: string;
  appLogoUrl?: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeRole,
  allowedTabs,
  staffUser,
  portalRole,
  onChangePortalRole,
  adminPreviewRole,
  onChangeAdminPreviewRole,
  onOpenStaffLogin,
  onStaffLogout,
  schoolName,
  appLogoUrl,
  mobileOpen,
  onCloseMobile,
}) => {
  const navItems: { id: NavTabId; label: string; icon: React.ReactNode }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'data-master',
      label: 'Data Siswa',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'pembelajaran',
      label: 'Pembelajaran',
      icon: <BookOpen className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'absensi',
      label: 'Absensi',
      icon: <CalendarCheck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'kartu-siswa',
      label: 'Kartu Siswa',
      icon: <CreditCard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'laporan',
      label: 'Laporan',
      icon: <FileBarChart2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'pengaturan',
      label: 'Pengaturan',
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  const visibleItems = navItems.filter((item) => allowedTabs.includes(item.id));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0A2540] text-slate-100 w-64 select-none">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          {appLogoUrl ? (
            <img
              src={appLogoUrl}
              alt="Logo Aplikasi"
              className="w-9 h-9 rounded-lg object-contain bg-white/10 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-emerald-500 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display font-bold text-lg tracking-tight text-white leading-none">
              SIPAS
            </div>
            <div className="text-[11px] text-slate-300 truncate mt-1">
              {schoolName}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup navigasi"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Menu utama SIPAS" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Portal / Staff Session Footer */}
      <div className="p-4 border-t border-white/10 space-y-3">
        {staffUser ? (
          <>
            <div className="rounded-lg bg-slate-900/70 border border-white/10 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  <Shield className="w-3 h-3" />
                  <span>{ROLE_LABELS[staffUser.role]}</span>
                </span>
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {staffUser.namaLengkap}
              </div>
              <div className="text-[11px] font-mono text-slate-400 truncate">
                @{staffUser.username}
              </div>
            </div>

            {staffUser.role === 'admin' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-portal-preview"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Tampilan Aktif (Admin)
                </label>
                <select
                  id="admin-portal-preview"
                  value={adminPreviewRole ?? 'admin'}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeAdminPreviewRole(
                      val === 'siswa' || val === 'ortu' ? val : null
                    );
                  }}
                  className="w-full rounded-lg bg-slate-900/80 border border-white/15 px-2.5 py-1.5 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  <option value="admin" className="bg-slate-900 text-white">
                    Mode Admin (Penuh)
                  </option>
                  <option value="siswa" className="bg-slate-900 text-white">
                    Pratinjau Portal Murid
                  </option>
                  <option value="ortu" className="bg-slate-900 text-white">
                    Pratinjau Portal Orang Tua
                  </option>
                </select>
                {activeTab !== 'pengaturan' && !adminPreviewRole && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('pengaturan');
                      onCloseMobile();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-100 transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Kelola User &amp; Akses</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onStaffLogout();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/15 text-xs font-semibold text-slate-200 hover:bg-rose-600/20 hover:border-rose-400/40 hover:text-white transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar Sesi Staf</span>
            </button>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-300">
                Portal Terbuka (Tanpa Login)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangePortalRole('siswa')}
                  aria-pressed={portalRole === 'siswa'}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    portalRole === 'siswa'
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-slate-900/60 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  Murid
                </button>
                <button
                  type="button"
                  onClick={() => onChangePortalRole('ortu')}
                  aria-pressed={portalRole === 'ortu'}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    portalRole === 'ortu'
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-slate-900/60 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  Orang Tua
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {ROLE_SUBTITLES[activeRole]}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onOpenStaffLogin();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Login Staf / Admin</span>
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
