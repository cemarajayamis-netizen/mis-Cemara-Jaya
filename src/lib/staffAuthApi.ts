import type {
  AppTabId,
  AuthStatusResponse,
  StaffRole,
  StaffUserDTO,
} from '../types/sipas';

async function safeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Perangkat sedang offline. Login staf membutuhkan koneksi ke server aplikasi (atau jaringan Wi-Fi lokal sekolah), sedangkan Portal Murid/Orang Tua tetap dapat digunakan offline.'
    );
  }
  try {
    return await fetch(input, init);
  } catch {
    throw new Error(
      'Tidak dapat terhubung ke server autentikasi. Pastikan perangkat terhubung ke jaringan atau server lokal Wi-Fi sekolah.'
    );
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (HTTP ${res.status}).`);
  }
  return data;
}

function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await safeFetch('/api/auth/status');
  return parseJsonResponse<AuthStatusResponse>(res);
}

export async function submitInitialStaffSetup(payload: {
  adminUsername?: string;
  adminNama?: string;
  adminPassword: string;
  guruPassword?: string;
  kepsekPassword?: string;
}): Promise<{ token: string; user: StaffUserDTO }> {
  const res = await safeFetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ token: string; user: StaffUserDTO }>(res);
}

export async function loginStaff(
  username: string,
  password: string
): Promise<{ token: string; user: StaffUserDTO }> {
  const res = await safeFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return parseJsonResponse<{ token: string; user: StaffUserDTO }>(res);
}

export async function logoutStaff(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: authHeaders(token),
  }).catch(() => undefined);
}

export async function fetchCurrentStaffUser(
  token: string
): Promise<{ user: StaffUserDTO }> {
  const res = await safeFetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonResponse<{ user: StaffUserDTO }>(res);
}

export async function listStaffUsers(token: string): Promise<StaffUserDTO[]> {
  const res = await safeFetch('/api/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonResponse<{ users: StaffUserDTO[] }>(res);
  return data.users;
}

export async function createStaffUser(
  token: string,
  payload: {
    username: string;
    namaLengkap: string;
    role: StaffRole;
    password: string;
    statusAktif: boolean;
    allowedTabs: AppTabId[];
  }
): Promise<StaffUserDTO> {
  const res = await safeFetch('/api/users', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ user: StaffUserDTO }>(res);
  return data.user;
}

export async function updateStaffUser(
  token: string,
  id: string,
  payload: {
    namaLengkap?: string;
    role?: StaffRole;
    statusAktif?: boolean;
    allowedTabs?: AppTabId[];
  }
): Promise<StaffUserDTO> {
  const res = await safeFetch(`/api/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ user: StaffUserDTO }>(res);
  return data.user;
}

export async function resetStaffUserPassword(
  token: string,
  id: string,
  password: string
): Promise<StaffUserDTO> {
  const res = await safeFetch(`/api/users/${encodeURIComponent(id)}/password`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonResponse<{ user: StaffUserDTO }>(res);
  return data.user;
}

export async function deleteStaffUser(token: string, id: string): Promise<void> {
  const res = await safeFetch(`/api/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJsonResponse<{ ok: boolean }>(res);
}
