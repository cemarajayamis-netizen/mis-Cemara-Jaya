import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { PortalRole, SipasState, StaffUserDTO, UserRole } from './types/sipas';
import { createInitialSipasState } from './data/seedData';
import { LOCAL_STORAGE_KEY, serializeSipasStateForStorage, validateBackupJson } from './utils/sipasLogic';
import {
  getDefaultTabsForRole,
  resolveAccessibleTab,
  ROLE_LABELS,
} from './utils/authLogic';
import { getBannerMediaBlob } from './utils/bannerMediaDb';
import { logoutStaff } from './lib/staffAuthApi';
import {
  signInWithGoogleWorkspace,
  signOutGoogle,
  subscribeAuthState,
  syncStateToFirestore,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Sidebar, type NavTabId } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { StaffLoginModal } from './components/StaffLoginModal';
import { DashboardView } from './components/DashboardView';
import { DataMasterView } from './components/DataMasterView';
import { PembelajaranView } from './components/PembelajaranView';
import { AbsensiView } from './components/AbsensiView';
import { KartuSiswaView } from './components/KartuSiswaView';
import { LaporanWorkspaceView } from './components/LaporanWorkspaceView';
import { PengaturanView } from './components/PengaturanView';
import { OfflineIndicator } from './components/OfflineIndicator';

function loadInitialState(): SipasState {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const check = validateBackupJson(parsed);
      if (check.valid && check.state) {
        // Always start unauthenticated in open student portal mode; staff roles require server login
        return {
          ...check.state,
          activeRole: 'siswa',
          activeUserId: 'u-siswa1',
        };
      }
    }
  } catch {
    // Fallback to initial seed state
  }
  const seed = createInitialSipasState();
  return {
    ...seed,
    activeRole: 'siswa',
    activeUserId: 'u-siswa1',
  };
}

export default function App() {
  const [state, setState] = useState<SipasState>(() => loadInitialState());
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Open public portal role (for Murid & Orang Tua without password)
  const [portalRole, setPortalRole] = useState<PortalRole>('siswa');

  // Authenticated staff session (Bearer token kept strictly in JS memory, never localStorage)
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [staffUser, setStaffUser] = useState<StaffUserDTO | null>(null);
  const [adminPreviewRole, setAdminPreviewRole] = useState<PortalRole | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const effectiveRole: UserRole = staffUser
    ? staffUser.role === 'admin' && adminPreviewRole
      ? adminPreviewRole
      : staffUser.role
    : portalRole;

  const effectiveAllowedTabs = useMemo(() => {
    if (staffUser) {
      if (staffUser.role === 'admin' && adminPreviewRole) {
        return getDefaultTabsForRole(adminPreviewRole);
      }
      return staffUser.allowedTabs;
    }
    return getDefaultTabsForRole(portalRole);
  }, [staffUser, adminPreviewRole, portalRole]);

  // Keep state.activeRole and state.activeUserId strictly aligned with verified session / open portal
  useEffect(() => {
    const nextUserId =
      staffUser && !(staffUser.role === 'admin' && adminPreviewRole)
        ? staffUser.id
        : effectiveRole === 'ortu'
          ? 'u-ortu1'
          : 'u-siswa1';
    setState((prev) => {
      if (prev.activeRole === effectiveRole && prev.activeUserId === nextUserId) return prev;
      return {
        ...prev,
        activeRole: effectiveRole,
        activeUserId: nextUserId,
      };
    });
  }, [effectiveRole, staffUser, adminPreviewRole]);

  // Ensure activeTab is always within effectiveAllowedTabs
  useEffect(() => {
    const safeTab = resolveAccessibleTab(activeTab, effectiveAllowedTabs);
    if (safeTab !== activeTab) {
      setActiveTab(safeTab);
    }
  }, [activeTab, effectiveAllowedTabs]);

  // Hydrate IndexedDB-stored banner media (supports >10 high-res photos & videos across reloads)
  useEffect(() => {
    const items = state.pengaturan.dashboardBannerMedia ?? [];
    const needsHydration = items.some((m) => m.storageKey && m.url.startsWith('idb://'));
    if (!needsHydration) return;

    let cancelled = false;
    void (async () => {
      const hydrated = await Promise.all(
        items.map(async (item) => {
          if (item.storageKey && item.url.startsWith('idb://')) {
            try {
              const blob = await getBannerMediaBlob(item.storageKey);
              if (blob) {
                return { ...item, url: URL.createObjectURL(blob) };
              }
            } catch {
              // Ignore missing blob
            }
            return null;
          }
          return item;
        })
      );
      if (cancelled) return;
      const validMedia = hydrated.filter((m): m is NonNullable<typeof m> => m !== null);
      setState((prev) => ({
        ...prev,
        pengaturan: {
          ...prev.pengaturan,
          dashboardBannerMedia: validMedia.length > 0 ? validMedia : undefined,
        },
      }));
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist school data to window.localStorage automatically (never stores auth tokens or passwords)
  useEffect(() => {
    try {
      const compactState = serializeSipasStateForStorage(state);
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(compactState));
    } catch {
      // Ignore storage quota issues gracefully
    }
  }, [state]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeAuthState((authUser, token) => {
      setUser(authUser);
      setAccessToken(token);
    });
    return () => unsub();
  }, []);

  // Listen to Google Maps Platform Demo Key quota events
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Sync browser tab favicon with custom app logo when configured
  useEffect(() => {
    const customLogo = state.pengaturan.appLogoUrl;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (customLogo) {
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = customLogo;
    } else if (link) {
      link.href = '/icon.svg';
    }
  }, [state.pengaturan.appLogoUrl]);

  const handleSelectTab = (tab: NavTabId) => {
    if (!effectiveAllowedTabs.includes(tab)) {
      setToast({
        ok: false,
        text: staffUser
          ? 'Menu tersebut tidak termasuk dalam hak akses akun Anda.'
          : 'Menu tersebut khusus staf sekolah. Silakan klik "Login Staf" untuk mengaksesnya.',
      });
      return;
    }
    setActiveTab(tab);
  };

  const handleChangePortalRole = (role: PortalRole) => {
    setPortalRole(role);
    const allowed = getDefaultTabsForRole(role);
    setActiveTab((prev) => resolveAccessibleTab(prev, allowed));
  };

  const handleStaffAuthenticated = (
    token: string,
    authenticatedUser: StaffUserDTO,
    isInitialSetup: boolean
  ) => {
    setStaffToken(token);
    setStaffUser(authenticatedUser);
    setAdminPreviewRole(null);
    setActiveTab((prev) => resolveAccessibleTab(prev, authenticatedUser.allowedTabs));
    setToast({
      ok: true,
      text: isInitialSetup
        ? `Aktivasi awal berhasil. Anda masuk sebagai ${authenticatedUser.namaLengkap} (${ROLE_LABELS[authenticatedUser.role]}). Kelola user tambahan di menu Pengaturan.`
        : `Selamat datang, ${authenticatedUser.namaLengkap} (${ROLE_LABELS[authenticatedUser.role]}).`,
    });
  };

  const handleStaffLogout = () => {
    const tokenToRevoke = staffToken;
    setStaffToken(null);
    setStaffUser(null);
    setAdminPreviewRole(null);
    setActiveTab((prev) => resolveAccessibleTab(prev, getDefaultTabsForRole(portalRole)));
    if (tokenToRevoke) {
      void logoutStaff(tokenToRevoke);
    }
    setToast({
      ok: true,
      text: 'Anda telah keluar dari sesi staf dan kembali ke portal terbuka Murid / Orang Tua.',
    });
  };

  const handleStaffUsersChanged = useCallback((staffUsers: StaffUserDTO[]) => {
    setState((prev) => {
      const nonStaff = prev.pengguna.filter(
        (u) => u.role === 'siswa' || u.role === 'ortu'
      );
      const mappedStaff = staffUsers.map((u) => ({
        id: u.id,
        username: u.username,
        namaLengkap: u.namaLengkap,
        role: u.role,
        statusAktif: u.statusAktif,
        allowedTabs: u.allowedTabs,
      }));
      return {
        ...prev,
        pengguna: [...mappedStaff, ...nonStaff],
      };
    });
  }, []);

  const handleSignIn = async () => {
    try {
      const res = await signInWithGoogleWorkspace();
      setUser(res.user);
      setAccessToken(res.accessToken);
      setToast({
        ok: true,
        text: `Berhasil masuk sebagai ${res.user.email}. Anda dapat menyinkronkan data ke Firestore atau mengekspor ke Google Workspace.`,
      });
    } catch (err) {
      setToast({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal masuk dengan Google.',
      });
    }
  };

  const handleSignOut = async () => {
    await signOutGoogle();
    setUser(null);
    setAccessToken(null);
    setToast({ ok: true, text: 'Berhasil keluar dari akun Google.' });
  };

  const handleSyncCloud = async () => {
    if (!user) {
      setToast({ ok: false, text: 'Masuk dengan akun Google terlebih dahulu untuk sinkronisasi cloud.' });
      return;
    }
    setIsSyncing(true);
    try {
      const count = await syncStateToFirestore(state, user.uid);
      setToast({
        ok: true,
        text: `Sinkronisasi Firebase Firestore berhasil (${count} dokumen diperbarui).`,
      });
    } catch (err) {
      setToast({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Firestore.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const safeActiveTab = resolveAccessibleTab(activeTab, effectiveAllowedTabs);

  return (
    <ErrorBoundary>
      <APIProvider
        apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}
        language="id"
        region="ID"
      >
        <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
          {/* Mandatory Google Maps Demo Key Quota Banner (only rendered on gmp-quota-exceeded) */}
          {mapsQuotaExceeded && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          <div className="flex flex-1 min-h-0">
            <Sidebar
              activeTab={safeActiveTab}
              onSelectTab={handleSelectTab}
              activeRole={effectiveRole}
              allowedTabs={effectiveAllowedTabs}
              staffUser={staffUser}
              portalRole={portalRole}
              onChangePortalRole={handleChangePortalRole}
              adminPreviewRole={adminPreviewRole}
              onChangeAdminPreviewRole={setAdminPreviewRole}
              onOpenStaffLogin={() => setLoginModalOpen(true)}
              onStaffLogout={handleStaffLogout}
              schoolName={state.pengaturan.namaSekolah}
              appLogoUrl={state.pengaturan.appLogoUrl}
              mobileOpen={mobileMenuOpen}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />

            <div className="flex-1 flex flex-col min-w-0">
              <TopHeader
                activeTab={safeActiveTab}
                schoolName={state.pengaturan.namaSekolah}
                user={user}
                staffUser={staffUser}
                isSyncing={isSyncing}
                hasWorkspaceToken={Boolean(accessToken)}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
                onOpenStaffLogin={() => setLoginModalOpen(true)}
                onStaffLogout={handleStaffLogout}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onSyncCloud={handleSyncCloud}
              />

              <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto space-y-5">
                {toast && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 no-print ${
                      toast.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {toast.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
                      )}
                      <span>{toast.text}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setToast(null)}
                      className="text-xs font-semibold opacity-75 hover:opacity-100 shrink-0"
                    >
                      Tutup
                    </button>
                  </div>
                )}

                {safeActiveTab === 'dashboard' && (
                  <DashboardView
                    state={state}
                    allowedTabs={effectiveAllowedTabs}
                    onNavigate={handleSelectTab}
                  />
                )}
                {safeActiveTab === 'data-master' && (
                  <DataMasterView state={state} onUpdateState={setState} />
                )}
                {safeActiveTab === 'pembelajaran' && (
                  <PembelajaranView state={state} onUpdateState={setState} />
                )}
                {safeActiveTab === 'absensi' && (
                  <AbsensiView state={state} onUpdateState={setState} />
                )}
                {safeActiveTab === 'kartu-siswa' && (
                  <KartuSiswaView state={state} onUpdateState={setState} />
                )}
                {safeActiveTab === 'laporan' && (
                  <LaporanWorkspaceView
                    state={state}
                    accessToken={accessToken}
                    onRequestSignIn={handleSignIn}
                  />
                )}
                {safeActiveTab === 'pengaturan' && (
                  <PengaturanView
                    state={state}
                    user={user}
                    staffToken={staffToken}
                    currentStaffUser={staffUser}
                    onSyncCurrentStaffUser={setStaffUser}
                    onStaffUsersChanged={handleStaffUsersChanged}
                    isSyncing={isSyncing}
                    onUpdateState={setState}
                    onSyncCloud={handleSyncCloud}
                  />
                )}
              </main>
            </div>
          </div>

          <StaffLoginModal
            open={loginModalOpen}
            schoolName={state.pengaturan.namaSekolah}
            onClose={() => setLoginModalOpen(false)}
            onAuthenticated={handleStaffAuthenticated}
          />
          <OfflineIndicator />
        </div>
      </APIProvider>
    </ErrorBoundary>
  );
}
