import React, { useState } from 'react';
import { Lock, Monitor, ShieldCheck, UserCheck, Globe, ArrowRight } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { ClinicAccount, ThemeId } from '../types/clinic.ts';
import { VISTA_THEMES } from '../modules/registry.ts';

interface AuthWindowProps {
  needsSetup: boolean;
  clinicName: string;
  clinicLogoDataUrl?: string;
  activeTheme: ThemeId;
  onThemePreview: (theme: ThemeId) => void;
  onAuthenticated: (token: string, user: ClinicAccount, pcLabel: string) => void;
  onOpenOnlinePortal: () => void;
}

export const AuthWindow: React.FC<AuthWindowProps> = ({
  needsSetup,
  clinicName,
  clinicLogoDataUrl,
  activeTheme,
  onThemePreview,
  onAuthenticated,
  onOpenOnlinePortal,
}) => {
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupFullName, setSetupFullName] = useState('Administrator Klinik Wijaya');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [createStarterClients, setCreateStarterClients] = useState(true);
  const [starterClientPassword, setStarterClientPassword] = useState('');

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [pcLabel, setPcLabel] = useState('PC-Ruang-Periksa-1');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 6) {
      setError('Kata sandi Akun Server minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: ClinicAccount }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          username: setupUsername,
          fullName: setupFullName,
          password: setupPassword,
          createStarterClients,
          clientPassword: starterClientPassword || setupPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.token, res.user, pcLabel || 'PC-Server-Utama');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun server.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: ClinicAccount }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: loginUsername,
          password: loginPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.token, res.user, pcLabel || 'PC-Klien');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-2.5 sm:p-6 md:p-8 relative z-10">
      <div className="w-full max-w-4xl vista-window-frame rounded-xl overflow-hidden vista-window-animate">
        {/* Vista Aero Title Bar */}
        <div className="vista-titlebar px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={clinicLogoDataUrl || '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'}
              alt={`Logo ${clinicName}`}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover border border-white/50 shadow-xs shrink-0"
            />
            <span className="font-display font-semibold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
              {clinicName} — PC &amp; Mobile Workstation
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Pilih Tema Aero"
              value={activeTheme}
              onChange={(e) => onThemePreview(e.target.value as ThemeId)}
              className="text-xs px-2 py-1.5 rounded-md bg-white/80 dark:bg-slate-800/85 text-slate-800 dark:text-slate-100 border border-slate-300/80 dark:border-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              {VISTA_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  Tema: {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onOpenOnlinePortal}
              className="vista-aero-button px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span className="hidden sm:inline">Portal Daftar Online</span>
              <span className="sm:hidden">Daftar</span>
            </button>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 bg-white/92 dark:bg-slate-900/92">
          {/* Left Branding & Multi-PC Guide */}
          <div className="md:col-span-5 p-6 sm:p-8 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-700/70 flex flex-col justify-between bg-slate-50/75 dark:bg-slate-950/50">
            <div>
              <p className="text-xs font-medium text-teal-700 dark:text-teal-400 mb-2">
                Sistem Rekam Medis Terintegrasi
              </p>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight mb-3">
                {clinicName}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
                Lingkungan kerja desktop terpusat untuk pemeriksaan pasien 1-tab, salin resep cepat,
                bridging SATUSEHAT Kemenkes, dan antrean online sinkron multi-komputer.
              </p>

              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      Akun Server (Pusat Kendali)
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      Mengatur Kode Faskes, Secret Key SATUSEHAT, Backup/Restore, Akun Klien, dan Modul Ekstensi.
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <UserCheck className="w-4 h-4 text-sky-700 dark:text-sky-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      Akun Klien (PC Poli &amp; Loket)
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      Dipasang di beberapa PC untuk Dokter, Perawat, dan Pendaftaran dengan sinkronisasi real-time.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={onOpenOnlinePortal}
                className="w-full py-2.5 px-4 rounded-lg border border-teal-700/30 dark:border-teal-500/30 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 text-xs font-medium flex items-center justify-between hover:bg-teal-100/70 dark:hover:bg-teal-900/40 transition-colors cursor-pointer"
              >
                <span>Pasien ingin mendaftar berobat dari rumah?</span>
                <span className="flex items-center gap-1 font-semibold whitespace-nowrap">
                  Buka Daftar Online <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </div>

          {/* Right Form: Setup or Login */}
          <div className="md:col-span-7 p-6 sm:p-8">
            {needsSetup ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Aktivasi Pertama Kali: Buat Akun Server
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Belum ada akun tersimpan di server ini. Daftarkan Akun Server utama untuk mulai mengelola klinik.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Username Server
                    </label>
                    <input
                      type="text"
                      required
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Penanggung Jawab
                    </label>
                    <input
                      type="text"
                      required
                      value={setupFullName}
                      onChange={(e) => setSetupFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Kata Sandi Server
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Minimal 6 karakter"
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Ulangi Kata Sandi
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Ulangi kata sandi"
                      value={setupConfirm}
                      onChange={(e) => setSetupConfirm(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={createStarterClients}
                      onChange={(e) => setCreateStarterClients(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Sekaligus buat Akun Klien awal (<code className="font-mono">dokter</code> &amp;{' '}
                    <code className="font-mono">loket</code>) untuk PC ruang periksa
                  </label>
                  {createStarterClients && (
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Kata Sandi Akun Klien (kosongkan untuk menyamakan dengan sandi Server)
                      </label>
                      <input
                        type="password"
                        placeholder="Opsional, minimal 6 karakter"
                        value={starterClientPassword}
                        onChange={(e) => setStarterClientPassword(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full vista-primary-button py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {loading ? 'Mengaktifkan Server...' : 'Aktifkan Akun Server & Masuk'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    Masuk ke Workstation Klinik
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Gunakan Akun Server untuk administrasi atau Akun Klien untuk loket dan poli pemeriksaan.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Username (Server atau Klien)
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Contoh: admin, dokter, atau loket"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Identitas Komputer / PC Ini
                  </label>
                  <div className="relative">
                    <Monitor className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pcLabel}
                      onChange={(e) => setPcLabel(e.target.value)}
                      placeholder="Contoh: PC-Poli-Umum-1 atau Laptop-Loket"
                      className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full vista-primary-button py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Memverifikasi...' : 'Masuk ke Desktop Klinik'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
