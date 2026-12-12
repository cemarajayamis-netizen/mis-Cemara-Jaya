import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppTabId, StaffRole, StaffUserDTO } from '../src/types/sipas.ts';
import {
  getDefaultTabsForRole,
  isStaffRole,
  normalizeUsername,
  sanitizeAllowedTabs,
  validatePassword,
  validateUsername,
} from '../src/utils/authLogic.ts';

export interface StoredStaffUser {
  id: string;
  username: string;
  namaLengkap: string;
  role: StaffRole;
  statusAktif: boolean;
  allowedTabs: AppTabId[];
  passwordSalt?: string;
  passwordHash?: string;
  createdAt: string;
  updatedAt: string;
}

interface StaffStoreFile {
  version: number;
  setupCompleted: boolean;
  users: StoredStaffUser[];
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

const SCRYPT_KEYLEN = 64;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return { salt, hash: derived };
}

export function verifyPasswordScrypt(
  password: string,
  salt?: string,
  expectedHash?: string
): boolean {
  if (!salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to reduce length timing variance
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function createDefaultUsers(adminUsername: string): StoredStaffUser[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'u-admin',
      username: adminUsername,
      namaLengkap: 'Hendra Wijaya, S.Pd',
      role: 'admin',
      statusAktif: true,
      allowedTabs: getDefaultTabsForRole('admin'),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'u-guru1',
      username: 'guru.ratna',
      namaLengkap: 'Ratna Sari Dewi, S.Pd',
      role: 'guru',
      statusAktif: true,
      allowedTabs: getDefaultTabsForRole('guru'),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'u-guru2',
      username: 'guru.budi',
      namaLengkap: 'Budi Santoso, M.Pd',
      role: 'guru',
      statusAktif: true,
      allowedTabs: getDefaultTabsForRole('guru'),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'u-kepsek',
      username: 'kepsek',
      namaLengkap: 'Drs. H. Sulaiman, M.M',
      role: 'kepsek',
      statusAktif: true,
      allowedTabs: getDefaultTabsForRole('kepsek'),
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export class StaffAuthStore {
  private readonly filePath: string;
  private readonly getEnvAdminPassword: () => string;
  private readonly adminUsername: string;
  private data: StaffStoreFile;
  private sessions = new Map<string, SessionRecord>();

  constructor(options: {
    filePath: string;
    getEnvAdminPassword?: () => string;
    adminUsername?: string;
  }) {
    this.filePath = path.resolve(options.filePath);
    this.getEnvAdminPassword =
      options.getEnvAdminPassword ?? (() => (process.env.ADMIN_PASSWORD || '').trim());
    const rawAdminUser = options.adminUsername ?? process.env.ADMIN_USERNAME ?? 'admin.tu';
    const check = validateUsername(rawAdminUser);
    this.adminUsername = check.valid ? check.normalized : 'admin.tu';
    this.data = this.loadOrInit();
  }

  private loadOrInit(): StaffStoreFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StaffStoreFile>;
        if (Array.isArray(parsed.users) && parsed.users.length > 0) {
          return {
            version: 1,
            setupCompleted: Boolean(parsed.setupCompleted),
            users: parsed.users.map((u) => ({
              id: String(u.id),
              username: normalizeUsername(String(u.username || '')),
              namaLengkap: String(u.namaLengkap || u.username || ''),
              role: isStaffRole(u.role) ? u.role : 'guru',
              statusAktif: u.statusAktif !== false,
              allowedTabs: sanitizeAllowedTabs(
                u.allowedTabs,
                isStaffRole(u.role) ? u.role : 'guru'
              ),
              passwordSalt: typeof u.passwordSalt === 'string' ? u.passwordSalt : undefined,
              passwordHash: typeof u.passwordHash === 'string' ? u.passwordHash : undefined,
              createdAt: typeof u.createdAt === 'string' ? u.createdAt : new Date().toISOString(),
              updatedAt: typeof u.updatedAt === 'string' ? u.updatedAt : new Date().toISOString(),
            })),
          };
        }
      }
    } catch {
      // Fall back to fresh default structure in memory until written
    }
    return {
      version: 1,
      setupCompleted: false,
      users: createDefaultUsers(this.adminUsername),
    };
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, this.filePath);
  }

  public isEnvAdminConfigured(): boolean {
    return this.getEnvAdminPassword().length > 0;
  }

  public hasClaimedAdmin(): boolean {
    return this.data.users.some(
      (u) => u.role === 'admin' && u.statusAktif && Boolean(u.passwordHash && u.passwordSalt)
    );
  }

  public requiresSetup(): boolean {
    if (this.isEnvAdminConfigured()) return false;
    return !this.hasClaimedAdmin();
  }

  public getStatus() {
    return {
      requiresSetup: this.requiresSetup(),
      envAdminConfigured: this.isEnvAdminConfigured(),
      defaultUsernames: {
        admin: this.adminUsername,
        guru: this.data.users.filter((u) => u.role === 'guru').map((u) => u.username),
        kepsek:
          this.data.users.find((u) => u.role === 'kepsek')?.username ?? 'kepsek',
      },
    };
  }

  private toDTO(user: StoredStaffUser): StaffUserDTO {
    const isEnvManaged =
      this.isEnvAdminConfigured() &&
      user.role === 'admin' &&
      user.username === this.adminUsername;
    return {
      id: user.id,
      username: user.username,
      namaLengkap: user.namaLengkap,
      role: user.role,
      statusAktif: user.statusAktif,
      allowedTabs: sanitizeAllowedTabs(user.allowedTabs, user.role),
      hasPassword: isEnvManaged || Boolean(user.passwordHash && user.passwordSalt),
      isEnvManaged,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private createSession(userId: string): string {
    const now = Date.now();
    // Prune expired sessions occasionally
    for (const [key, sess] of this.sessions.entries()) {
      if (sess.expiresAt <= now) {
        this.sessions.delete(key);
      }
    }
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    this.sessions.set(tokenHash, {
      tokenHash,
      userId,
      expiresAt: now + SESSION_TTL_MS,
    });
    return rawToken;
  }

  public revokeSession(rawToken: string): void {
    if (!rawToken) return;
    this.sessions.delete(hashToken(rawToken));
  }

  public revokeUserSessions(userId: string): void {
    for (const [key, sess] of this.sessions.entries()) {
      if (sess.userId === userId) {
        this.sessions.delete(key);
      }
    }
  }

  public authenticateToken(rawToken: string | undefined): StaffUserDTO | null {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const sess = this.sessions.get(tokenHash);
    if (!sess) return null;
    if (sess.expiresAt <= Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    const user = this.data.users.find((u) => u.id === sess.userId);
    if (!user || !user.statusAktif) {
      this.sessions.delete(tokenHash);
      return null;
    }
    return this.toDTO(user);
  }

  public completeInitialSetup(payload: {
    adminUsername?: string;
    adminNama?: string;
    adminPassword: string;
    guruPassword?: string;
    kepsekPassword?: string;
  }): { ok: true; token: string; user: StaffUserDTO } | { ok: false; status: number; error: string } {
    if (!this.requiresSetup()) {
      return {
        ok: false,
        status: 409,
        error: 'Aktivasi awal akun admin sudah dilakukan. Silakan masuk menggunakan username dan password.',
      };
    }

    const pwCheck = validatePassword(payload.adminPassword || '');
    if (!pwCheck.valid) {
      return { ok: false, status: 400, error: `Password Admin: ${pwCheck.error}` };
    }

    let targetAdminUsername = this.adminUsername;
    if (payload.adminUsername && payload.adminUsername.trim().length > 0) {
      const uCheck = validateUsername(payload.adminUsername);
      if (!uCheck.valid) {
        return { ok: false, status: 400, error: uCheck.error || 'Username admin tidak valid.' };
      }
      targetAdminUsername = uCheck.normalized;
    }

    if (payload.guruPassword && payload.guruPassword.length > 0) {
      const gpCheck = validatePassword(payload.guruPassword);
      if (!gpCheck.valid) {
        return { ok: false, status: 400, error: `Password Guru: ${gpCheck.error}` };
      }
    }

    if (payload.kepsekPassword && payload.kepsekPassword.length > 0) {
      const kpCheck = validatePassword(payload.kepsekPassword);
      if (!kpCheck.valid) {
        return { ok: false, status: 400, error: `Password Kepala Sekolah: ${kpCheck.error}` };
      }
    }

    const now = new Date().toISOString();
    let adminUser = this.data.users.find((u) => u.role === 'admin');
    if (!adminUser) {
      adminUser = {
        id: 'u-admin',
        username: targetAdminUsername,
        namaLengkap: 'Admin / Tata Usaha',
        role: 'admin',
        statusAktif: true,
        allowedTabs: getDefaultTabsForRole('admin'),
        createdAt: now,
        updatedAt: now,
      };
      this.data.users.unshift(adminUser);
    }

    const duplicate = this.data.users.find(
      (u) => u.id !== adminUser!.id && u.username === targetAdminUsername
    );
    if (duplicate) {
      return { ok: false, status: 400, error: 'Username admin bentrok dengan akun lain.' };
    }

    const adminHashed = hashPasswordScrypt(payload.adminPassword);
    adminUser.username = targetAdminUsername;
    if (payload.adminNama && payload.adminNama.trim().length > 0) {
      adminUser.namaLengkap = payload.adminNama.trim().slice(0, 80);
    }
    adminUser.statusAktif = true;
    adminUser.allowedTabs = getDefaultTabsForRole('admin');
    adminUser.passwordSalt = adminHashed.salt;
    adminUser.passwordHash = adminHashed.hash;
    adminUser.updatedAt = now;

    if (payload.guruPassword && payload.guruPassword.length > 0) {
      for (const u of this.data.users) {
        if (u.role === 'guru') {
          const hashed = hashPasswordScrypt(payload.guruPassword);
          u.passwordSalt = hashed.salt;
          u.passwordHash = hashed.hash;
          u.updatedAt = now;
        }
      }
    }

    if (payload.kepsekPassword && payload.kepsekPassword.length > 0) {
      for (const u of this.data.users) {
        if (u.role === 'kepsek') {
          const hashed = hashPasswordScrypt(payload.kepsekPassword);
          u.passwordSalt = hashed.salt;
          u.passwordHash = hashed.hash;
          u.updatedAt = now;
        }
      }
    }

    this.data.setupCompleted = true;
    this.persist();

    const token = this.createSession(adminUser.id);
    return { ok: true, token, user: this.toDTO(adminUser) };
  }

  public login(
    rawUsername: string,
    rawPassword: string
  ): { ok: true; token: string; user: StaffUserDTO } | { ok: false; status: number; error: string } {
    const username = normalizeUsername(typeof rawUsername === 'string' ? rawUsername : '');
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    if (!username || !password) {
      return { ok: false, status: 400, error: 'Username dan password wajib diisi.' };
    }

    const envPassword = this.getEnvAdminPassword();
    if (envPassword.length > 0 && username === this.adminUsername) {
      if (!constantTimeStringEqual(password, envPassword)) {
        return { ok: false, status: 401, error: 'Username atau password salah.' };
      }
      let adminUser = this.data.users.find((u) => u.username === this.adminUsername && u.role === 'admin');
      if (!adminUser) {
        const now = new Date().toISOString();
        adminUser = {
          id: 'u-admin',
          username: this.adminUsername,
          namaLengkap: 'Hendra Wijaya, S.Pd',
          role: 'admin',
          statusAktif: true,
          allowedTabs: getDefaultTabsForRole('admin'),
          createdAt: now,
          updatedAt: now,
        };
        this.data.users.unshift(adminUser);
        this.persist();
      }
      const token = this.createSession(adminUser.id);
      return { ok: true, token, user: this.toDTO(adminUser) };
    }

    const user = this.data.users.find((u) => u.username === username);
    if (!user || !user.statusAktif) {
      return { ok: false, status: 401, error: 'Username atau password salah.' };
    }

    if (!user.passwordHash || !user.passwordSalt) {
      return {
        ok: false,
        status: 401,
        error: 'Password akun ini belum diatur. Hubungi Admin untuk mengatur password.',
      };
    }

    if (!verifyPasswordScrypt(password, user.passwordSalt, user.passwordHash)) {
      return { ok: false, status: 401, error: 'Username atau password salah.' };
    }

    const token = this.createSession(user.id);
    return { ok: true, token, user: this.toDTO(user) };
  }

  public listUsers(): StaffUserDTO[] {
    return this.data.users.map((u) => this.toDTO(u));
  }

  public createUser(payload: {
    username: string;
    namaLengkap: string;
    role: StaffRole;
    password: string;
    statusAktif?: boolean;
    allowedTabs?: AppTabId[];
  }): { ok: true; user: StaffUserDTO } | { ok: false; status: number; error: string } {
    const uCheck = validateUsername(payload.username || '');
    if (!uCheck.valid) {
      return { ok: false, status: 400, error: uCheck.error || 'Username tidak valid.' };
    }
    const nama = (payload.namaLengkap || '').trim();
    if (nama.length < 2 || nama.length > 80) {
      return { ok: false, status: 400, error: 'Nama lengkap harus 2–80 karakter.' };
    }
    if (!isStaffRole(payload.role)) {
      return { ok: false, status: 400, error: 'Peran harus admin, guru, atau kepsek.' };
    }
    const pwCheck = validatePassword(payload.password || '');
    if (!pwCheck.valid) {
      return { ok: false, status: 400, error: pwCheck.error || 'Password tidak valid.' };
    }
    if (this.data.users.some((u) => u.username === uCheck.normalized)) {
      return { ok: false, status: 409, error: `Username "${uCheck.normalized}" sudah digunakan.` };
    }

    const hashed = hashPasswordScrypt(payload.password);
    const now = new Date().toISOString();
    const newUser: StoredStaffUser = {
      id: `u-${crypto.randomUUID().slice(0, 8)}`,
      username: uCheck.normalized,
      namaLengkap: nama,
      role: payload.role,
      statusAktif: payload.statusAktif !== false,
      allowedTabs: sanitizeAllowedTabs(payload.allowedTabs, payload.role),
      passwordSalt: hashed.salt,
      passwordHash: hashed.hash,
      createdAt: now,
      updatedAt: now,
    };

    this.data.users.push(newUser);
    this.persist();
    return { ok: true, user: this.toDTO(newUser) };
  }

  public updateUser(
    id: string,
    actingAdminId: string,
    payload: {
      namaLengkap?: string;
      role?: StaffRole;
      statusAktif?: boolean;
      allowedTabs?: AppTabId[];
    }
  ): { ok: true; user: StaffUserDTO } | { ok: false; status: number; error: string } {
    const user = this.data.users.find((u) => u.id === id);
    if (!user) {
      return { ok: false, status: 404, error: 'Pengguna tidak ditemukan.' };
    }

    const nextRole = payload.role !== undefined ? payload.role : user.role;
    if (!isStaffRole(nextRole)) {
      return { ok: false, status: 400, error: 'Peran tidak valid.' };
    }
    const nextActive = payload.statusAktif !== undefined ? Boolean(payload.statusAktif) : user.statusAktif;

    if (user.id === actingAdminId && (nextRole !== 'admin' || !nextActive)) {
      return {
        ok: false,
        status: 400,
        error: 'Anda tidak dapat menonaktifkan atau menurunkan peran akun Admin yang sedang digunakan.',
      };
    }

    if (user.role === 'admin' && (nextRole !== 'admin' || !nextActive)) {
      const otherActiveAdmins = this.data.users.filter(
        (u) => u.id !== user.id && u.role === 'admin' && u.statusAktif
      );
      if (otherActiveAdmins.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Minimal harus ada satu akun Admin yang aktif.',
        };
      }
    }

    if (payload.namaLengkap !== undefined) {
      const nama = payload.namaLengkap.trim();
      if (nama.length < 2 || nama.length > 80) {
        return { ok: false, status: 400, error: 'Nama lengkap harus 2–80 karakter.' };
      }
      user.namaLengkap = nama;
    }

    user.role = nextRole;
    user.statusAktif = nextActive;
    if (payload.allowedTabs !== undefined) {
      user.allowedTabs = sanitizeAllowedTabs(payload.allowedTabs, nextRole);
    } else {
      user.allowedTabs = sanitizeAllowedTabs(user.allowedTabs, nextRole);
    }
    user.updatedAt = new Date().toISOString();

    if (!user.statusAktif) {
      this.revokeUserSessions(user.id);
    }

    this.persist();
    return { ok: true, user: this.toDTO(user) };
  }

  public updateUserPassword(
    id: string,
    newPassword: string
  ): { ok: true; user: StaffUserDTO } | { ok: false; status: number; error: string } {
    const user = this.data.users.find((u) => u.id === id);
    if (!user) {
      return { ok: false, status: 404, error: 'Pengguna tidak ditemukan.' };
    }
    if (
      this.isEnvAdminConfigured() &&
      user.role === 'admin' &&
      user.username === this.adminUsername
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Password akun Admin utama dikelola melalui variabel lingkungan ADMIN_PASSWORD.',
      };
    }
    const pwCheck = validatePassword(newPassword || '');
    if (!pwCheck.valid) {
      return { ok: false, status: 400, error: pwCheck.error || 'Password tidak valid.' };
    }
    const hashed = hashPasswordScrypt(newPassword);
    user.passwordSalt = hashed.salt;
    user.passwordHash = hashed.hash;
    user.updatedAt = new Date().toISOString();
    this.persist();
    return { ok: true, user: this.toDTO(user) };
  }

  public deleteUser(
    id: string,
    actingAdminId: string
  ): { ok: true } | { ok: false; status: number; error: string } {
    const idx = this.data.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Pengguna tidak ditemukan.' };
    }
    const target = this.data.users[idx];
    if (target.id === actingAdminId) {
      return {
        ok: false,
        status: 400,
        error: 'Anda tidak dapat menghapus akun yang sedang digunakan.',
      };
    }
    if (target.role === 'admin') {
      const otherAdmins = this.data.users.filter((u) => u.id !== target.id && u.role === 'admin' && u.statusAktif);
      if (otherAdmins.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Minimal harus ada satu akun Admin yang aktif.',
        };
      }
    }
    this.data.users.splice(idx, 1);
    this.revokeUserSessions(target.id);
    this.persist();
    return { ok: true };
  }
}
