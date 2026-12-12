import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthStatusResponse, StaffUserDTO } from '../types/sipas';
import {
  fetchAuthStatus,
  loginStaff,
  submitInitialStaffSetup,
} from '../lib/staffAuthApi';

interface StaffLoginModalProps {
  open: boolean;
  schoolName: string;
  onClose: () => void;
  onAuthenticated: (token: string, user: StaffUserDTO, isInitialSetup: boolean) => void;
}

export const StaffLoginModal: React.FC<StaffLoginModalProps> = ({
  open,
  schoolName,
  onClose,
  onAuthenticated,
}) => {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run setup state
  const [adminUsername, setAdminUsername] = useState('admin.tu');
  const [adminNama, setAdminNama] = useState('Hendra Wijaya, S.Pd');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');
  const [guruPassword, setGuruPassword] = useState('');
  const [kepsekPassword, setKepsekPassword] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setAdminPassword('');
    setAdminPasswordConfirm('');
    setGuruPassword('');
    setKepsekPassword('');
    setLoadingStatus(true);
    void fetchAuthStatus()
      .then((res) => {
        setStatus(res);
        setAdminUsername(res.defaultUsernames.admin || 'admin.tu');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Gagal memeriksa status autentikasi server.');
      })
      .finally(() => setLoadingStatus(false));
  }, [open]);

  if (!open) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginStaff(username.trim(), password);
      onAuthenticated(res.token, res.user, false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 6) {
      setError('Password Admin minimal 6 karakter.');
      return;
    }
    if (adminPassword !== adminPasswordConfirm) {
      setError('Konfirmasi password Admin tidak cocok.');
      return;
    }
    if (guruPassword && guruPassword.length < 6) {
      setError('Password awal Guru / Wali Kelas minimal 6 karakter (atau kosongkan dulu).');
      return;
    }
    if (kepsekPassword && kepsekPassword.length < 6) {
      setError('Password awal Kepala Sekolah minimal 6 karakter (atau kosongkan dulu).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitInitialStaffSetup({
        adminUsername: adminUsername.trim(),
        adminNama: adminNama.trim(),
        adminPassword,
        guruPassword: guruPassword || undefined,
        kepsekPassword: kepsekPassword || undefined,
      });
      onAuthenticated(res.token, res.user, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSetupMode = Boolean(status?.requiresSetup);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-auth-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="bg-[#0A2540] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-600/90 flex items-center justify-center shrink-0">
              {isSetupMode ? (
                <ShieldCheck className="w-5 h-5 text-white" />
              ) : (
                <Lock className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="staff-auth-modal-title"
                className="text-sm sm:text-base font-display font-bold leading-tight truncate"
              >
                {isSetupMode ? 'Aktivasi Awal Akun Staf' : 'Login Staf & Pimpinan'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">{schoolName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela login"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[80vh] overflow-y-auto space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          {loadingStatus ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Memeriksa status autentikasi...
            </div>
          ) : isSetupMode ? (
            <form onSubmit={handleSetupSubmit} className="space-y-3.5">
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2.5 text-xs text-blue-900 leading-relaxed">
                Buat password awal <strong>Admin / Tata Usaha</strong> untuk mengaktifkan login staf.
                Anda juga dapat langsung mengisi password awal untuk <strong>Guru</strong> dan{' '}
                <strong>Kepala Sekolah</strong>, atau mengaturnya nanti di menu{' '}
                <strong>Pengaturan</strong>.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-admin-username"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Username Admin
                  </label>
                  <input
                    id="setup-admin-username"
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="admin.tu"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-admin-nama"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nama Admin
                  </label>
                  <input
                    id="setup-admin-nama"
                    type="text"
                    required
                    value={adminNama}
                    onChange={(e) => setAdminNama(e.target.value)}
                    placeholder="Nama lengkap admin"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-admin-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Password Admin *
                  </label>
                  <input
                    id="setup-admin-password"
                    type="password"
                    required
                    minLength={6}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min. 6 karakter"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-admin-password-confirm"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Ulangi Password *
                  </label>
                  <input
                    id="setup-admin-password-confirm"
                    type="password"
                    required
                    minLength={6}
                    value={adminPasswordConfirm}
                    onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                    placeholder="Ulangi password"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                  Opsional: Password Awal Peran Lain
                </p>
                <div>
                  <label
                    htmlFor="setup-guru-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Guru / Wali Kelas ({status?.defaultUsernames.guru.join(', ')})
                  </label>
                  <input
                    id="setup-guru-password"
                    type="password"
                    minLength={6}
                    value={guruPassword}
                    onChange={(e) => setGuruPassword(e.target.value)}
                    placeholder="Kosongkan jika ingin diatur nanti"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-kepsek-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Kepala Sekolah ({status?.defaultUsernames.kepsek})
                  </label>
                  <input
                    id="setup-kepsek-password"
                    type="password"
                    minLength={6}
                    value={kepsekPassword}
                    onChange={(e) => setKepsekPassword(e.target.value)}
                    placeholder="Kosongkan jika ingin diatur nanti"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan & Masuk sebagai Admin'}</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Khusus <strong>Admin / Tata Usaha</strong>, <strong>Guru / Wali Kelas</strong>, dan{' '}
                <strong>Kepala Sekolah</strong>. Murid dan Orang Tua dapat langsung menggunakan
                portal tanpa login.
              </p>

              <div>
                <label
                  htmlFor="staff-login-username"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Username
                </label>
                <input
                  id="staff-login-username"
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: admin.tu, guru.ratna, kepsek"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="staff-login-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="staff-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full rounded-lg border border-slate-300 pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {status && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-700">Daftar Username Bawaan:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Admin', u: status.defaultUsernames.admin },
                      ...status.defaultUsernames.guru.map((g) => ({ label: 'Guru', u: g })),
                      { label: 'Kepsek', u: status.defaultUsernames.kepsek },
                    ].map((item) => (
                      <button
                        key={item.u}
                        type="button"
                        onClick={() => setUsername(item.u)}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 font-mono text-[10px] transition-colors"
                        title={`Isi username ${item.label}`}
                      >
                        {item.u}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Memverifikasi...' : 'Masuk'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
