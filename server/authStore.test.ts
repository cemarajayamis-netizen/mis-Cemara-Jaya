import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  StaffAuthStore,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from './authStore';
import {
  getDefaultTabsForRole,
  resolveAccessibleTab,
  sanitizeAllowedTabs,
  validatePassword,
  validateUsername,
} from '../src/utils/authLogic';

function makeTempStorePath(name: string): { dir: string; filePath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `sipas-auth-${name}-`));
  return { dir, filePath: path.join(dir, 'staff-users.json') };
}

test('authLogic validates usernames, passwords, and sanitizes allowedTabs safely', () => {
  assert.equal(validateUsername('Guru.Baru_1').valid, true);
  assert.equal(validateUsername('Guru.Baru_1').normalized, 'guru.baru_1');
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('bad user!').valid, false);

  assert.equal(validatePassword('12345').valid, false);
  assert.equal(validatePassword('secret123').valid, true);

  assert.deepEqual(sanitizeAllowedTabs(['absensi', 'invalid-tab', 'absensi'], 'guru'), [
    'absensi',
  ]);
  // Admin cannot lose dashboard or pengaturan
  const adminTabs = sanitizeAllowedTabs(['laporan'], 'admin');
  assert.ok(adminTabs.includes('dashboard'));
  assert.ok(adminTabs.includes('pengaturan'));
  assert.ok(adminTabs.includes('laporan'));

  assert.equal(resolveAccessibleTab('pengaturan', ['dashboard', 'absensi']), 'dashboard');
  assert.equal(resolveAccessibleTab('pengaturan', ['absensi']), 'absensi');
  assert.deepEqual(getDefaultTabsForRole('siswa'), [
    'dashboard',
    'pembelajaran',
    'kartu-siswa',
  ]);
  assert.deepEqual(getDefaultTabsForRole('ortu'), [
    'dashboard',
    'pembelajaran',
    'absensi',
  ]);
});

test('hashPasswordScrypt uses per-user random salt and timing-safe verification', () => {
  const h1 = hashPasswordScrypt('rahasia123');
  const h2 = hashPasswordScrypt('rahasia123');
  assert.notEqual(h1.salt, h2.salt);
  assert.notEqual(h1.hash, h2.hash);
  assert.equal(verifyPasswordScrypt('rahasia123', h1.salt, h1.hash), true);
  assert.equal(verifyPasswordScrypt('salah999', h1.salt, h1.hash), false);
});

test('StaffAuthStore enforces one-time first-run setup, login, and role CRUD with custom access', () => {
  const { dir, filePath } = makeTempStorePath('crud');
  try {
    const store = new StaffAuthStore({ filePath, getEnvAdminPassword: () => '' });
    assert.equal(store.requiresSetup(), true);

    const setup = store.completeInitialSetup({
      adminUsername: 'admin.tu',
      adminNama: 'Admin Utama',
      adminPassword: 'AdminPass!2026',
      guruPassword: 'GuruPass!2026',
      kepsekPassword: 'KepsekPass!2026',
    });
    assert.equal(setup.ok, true);
    if (!setup.ok) return;
    assert.equal(setup.user.role, 'admin');
    assert.equal(store.requiresSetup(), false);

    // Second setup attempt must lock out with 409
    const secondSetup = store.completeInitialSetup({ adminPassword: 'AnotherPassword1' });
    assert.equal(secondSetup.ok, false);
    if (!secondSetup.ok) assert.equal(secondSetup.status, 409);

    // Default Guru and Kepsek can log in with initial passwords
    const guruLogin = store.login('guru.ratna', 'GuruPass!2026');
    assert.equal(guruLogin.ok, true);
    const kepsekLogin = store.login('kepsek', 'KepsekPass!2026');
    assert.equal(kepsekLogin.ok, true);
    const badLogin = store.login('kepsek', 'wrongpass');
    assert.equal(badLogin.ok, false);

    // Admin creates a custom staff user with restricted menu access
    const created = store.createUser({
      username: 'guru.baru',
      namaLengkap: 'Siti Aminah, S.Pd',
      role: 'guru',
      password: 'BaruPass!2026',
      allowedTabs: ['dashboard', 'absensi'],
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.deepEqual(created.user.allowedTabs, ['dashboard', 'absensi']);

    // Custom user logs in and receives token
    const customLogin = store.login('guru.baru', 'BaruPass!2026');
    assert.equal(customLogin.ok, true);
    if (!customLogin.ok) return;
    const verified = store.authenticateToken(customLogin.token);
    assert.equal(verified?.username, 'guru.baru');
    assert.deepEqual(verified?.allowedTabs, ['dashboard', 'absensi']);

    // Deactivating user revokes existing session token
    const deactivated = store.updateUser(created.user.id, setup.user.id, { statusAktif: false });
    assert.equal(deactivated.ok, true);
    assert.equal(store.authenticateToken(customLogin.token), null);

    // Admin cannot delete themselves
    const selfDel = store.deleteUser(setup.user.id, setup.user.id);
    assert.equal(selfDel.ok, false);

    // Admin can delete other user
    const delRes = store.deleteUser(created.user.id, setup.user.id);
    assert.equal(delRes.ok, true);

    // Re-loading from disk preserves setupCompleted and hashed accounts
    const reloaded = new StaffAuthStore({ filePath, getEnvAdminPassword: () => '' });
    assert.equal(reloaded.requiresSetup(), false);
    assert.equal(reloaded.login('admin.tu', 'AdminPass!2026').ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('StaffAuthStore honors ADMIN_PASSWORD env override and skips setup', () => {
  const { dir, filePath } = makeTempStorePath('env');
  try {
    const store = new StaffAuthStore({
      filePath,
      getEnvAdminPassword: () => 'EnvSecret#99',
    });
    assert.equal(store.requiresSetup(), false);
    assert.equal(store.login('admin.tu', 'EnvSecret#99').ok, true);
    assert.equal(store.login('admin.tu', 'wrong').ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
