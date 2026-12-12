import type { AppTabId, PortalRole, StaffRole, UserRole } from '../types/sipas.ts';

export const ALL_APP_TABS: { id: AppTabId; label: string; description: string }[] = [
  { id: 'dashboard', label: 'Dashboard', description: 'Ringkasan kehadiran & info sekolah' },
  { id: 'data-master', label: 'Data Siswa', description: 'Data siswa, kelas, guru & tahun ajaran' },
  { id: 'pembelajaran', label: 'Pembelajaran', description: 'Jadwal, tugas, pengumuman & obrolan' },
  { id: 'absensi', label: 'Absensi', description: 'Scan QR, GPS, manual & verifikasi izin' },
  { id: 'kartu-siswa', label: 'Kartu Siswa', description: 'Desain & cetak kartu pelajar' },
  { id: 'laporan', label: 'Laporan', description: 'Rekap kehadiran, ekspor & Workspace' },
  { id: 'pengaturan', label: 'Pengaturan', description: 'Profil sekolah, cadangan & manajemen user' },
];

export const VALID_TAB_IDS = new Set<AppTabId>(ALL_APP_TABS.map((t) => t.id));
export const VALID_STAFF_ROLES = new Set<StaffRole>(['admin', 'guru', 'kepsek']);

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin / Tata Usaha',
  guru: 'Guru / Wali Kelas',
  kepsek: 'Kepala Sekolah',
  siswa: 'Portal Murid (Siswa)',
  ortu: 'Portal Orang Tua / Wali',
};

export const ROLE_SUBTITLES: Record<UserRole, string> = {
  admin: 'Akses penuh data master, kartu & user',
  guru: 'Absensi, pembelajaran & verifikasi izin',
  kepsek: 'Pemantauan eksekutif & laporan sekolah',
  siswa: 'Akses terbuka: pembelajaran & kartu siswa',
  ortu: 'Akses terbuka: pembelajaran & absensi',
};

export function getDefaultTabsForRole(role: UserRole): AppTabId[] {
  switch (role) {
    case 'admin':
      return [
        'dashboard',
        'data-master',
        'pembelajaran',
        'absensi',
        'kartu-siswa',
        'laporan',
        'pengaturan',
      ];
    case 'guru':
      return ['dashboard', 'data-master', 'pembelajaran', 'absensi', 'kartu-siswa', 'laporan'];
    case 'kepsek':
      return ['dashboard', 'data-master', 'pembelajaran', 'absensi', 'laporan', 'pengaturan'];
    case 'siswa':
      return ['dashboard', 'pembelajaran', 'kartu-siswa'];
    case 'ortu':
      return ['dashboard', 'pembelajaran', 'absensi'];
  }
}

export function isStaffRole(role: unknown): role is StaffRole {
  return typeof role === 'string' && VALID_STAFF_ROLES.has(role as StaffRole);
}

export function isPortalRole(role: unknown): role is PortalRole {
  return role === 'siswa' || role === 'ortu';
}

export function sanitizeAllowedTabs(
  tabs: unknown,
  role: UserRole
): AppTabId[] {
  if (!Array.isArray(tabs)) {
    return getDefaultTabsForRole(role);
  }
  const unique: AppTabId[] = [];
  for (const item of tabs) {
    if (typeof item === 'string' && VALID_TAB_IDS.has(item as AppTabId)) {
      const tab = item as AppTabId;
      if (!unique.includes(tab)) {
        unique.push(tab);
      }
    }
  }
  if (unique.length === 0) {
    return ['dashboard'];
  }
  // Admin accounts always keep pengaturan & dashboard so they cannot lock themselves out
  if (role === 'admin') {
    if (!unique.includes('dashboard')) unique.unshift('dashboard');
    if (!unique.includes('pengaturan')) unique.push('pengaturan');
  }
  return unique;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3 || normalized.length > 32) {
    return {
      valid: false,
      normalized,
      error: 'Username harus terdiri dari 3–32 karakter.',
    };
  }
  if (!/^[a-z0-9._-]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username hanya boleh berisi huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).',
    };
  }
  return { valid: true, normalized };
}

export function validatePassword(raw: string): { valid: boolean; error?: string } {
  if (typeof raw !== 'string' || raw.length < 6) {
    return {
      valid: false,
      error: 'Password minimal 6 karakter.',
    };
  }
  if (raw.length > 128) {
    return {
      valid: false,
      error: 'Password maksimal 128 karakter.',
    };
  }
  return { valid: true };
}

export function canAccessTab(allowedTabs: readonly AppTabId[], tab: AppTabId): boolean {
  return allowedTabs.includes(tab);
}

export function resolveAccessibleTab(
  requestedTab: AppTabId,
  allowedTabs: readonly AppTabId[]
): AppTabId {
  if (allowedTabs.includes(requestedTab)) return requestedTab;
  if (allowedTabs.includes('dashboard')) return 'dashboard';
  return allowedTabs[0] ?? 'dashboard';
}
