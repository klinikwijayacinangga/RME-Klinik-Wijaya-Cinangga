import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Globe,
  Lock,
  Monitor,
  Palette,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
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
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-3 sm:p-6 md:p-8 relative z-10">
      {/* Top Floating Quick Bar */}
      <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2.5 mb-4">
        <div className="flex items-center gap-2.5">
          <img
            src={clinicLogoDataUrl || '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'}
            alt={`Logo ${clinicName}`}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shadow-xs shrink-0"
          />
          <div>
            <div className="font-display font-bold text-sm text-slate-900 dark:text-white leading-tight">
              {clinicName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Platform Rekam Medis &amp; Operasional Klinik
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs">
            <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--aero-accent)' }} />
            <select
              aria-label="Pilih Tema Tampilan"
              value={activeTheme}
              onChange={(e) => onThemePreview(e.target.value as ThemeId)}
              className="text-xs bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer font-medium"
            >
              {VISTA_THEMES.map((t) => (
                <option key={t.id} value={t.id} className="bg-white dark:bg-slate-900">
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onOpenOnlinePortal}
            className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" style={{ color: 'var(--aero-accent)' }} />
            <span className="hidden sm:inline">Portal Daftar Online</span>
            <span className="sm:hidden">Daftar</span>
          </button>
        </div>
      </div>

      {/* Main Split Card */}
      <div className="w-full max-w-5xl rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 shadow-xl bg-white dark:bg-slate-900 grid grid-cols-1 md:grid-cols-12 vista-window-animate">
        {/* Vibrant Left Brand Showcase */}
        <div
          className="md:col-span-5 p-7 sm:p-9 text-white flex flex-col justify-between relative overflow-hidden"
          style={{ background: 'var(--kw-auth-bg)' }}
        >
          {/* Decorative CSS shapes (zero raster/blur cost) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 w-64 h-64 rounded-full bg-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-black/10"
          />

          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/18 border border-white/25 text-xs font-semibold mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              Cepat · Modern · Multi-PC
            </div>

            <div className="flex items-center gap-3.5 mb-5">
              <img
                src={clinicLogoDataUrl || '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'}
                alt={`Logo ${clinicName}`}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border-2 border-white/40 shadow-md shrink-0 bg-white"
              />
              <div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight leading-tight">
                  {clinicName}
                </h1>
                <p className="text-xs text-white/80 font-medium mt-0.5">
                  Workstation EMR &amp; Manajemen Klinik
                </p>
              </div>
            </div>

            <p className="text-sm text-white/90 leading-relaxed mb-7">
              Satu aplikasi gesit untuk pemeriksaan 1-tab, bagan tubuh interaktif, apotek,
              laboratorium, kasir thermal/Bluetooth, rawat inap, dan bridging SATUSEHAT.
            </p>

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-semibold">Akun Server (Administrator)</div>
                  <div className="text-xs text-white/75 leading-relaxed">
                    Kelola logo &amp; alamat klinik, SATUSEHAT, printer, akun staf, tarif &amp; backup.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-semibold">Akun Klien (PC Poli &amp; Loket)</div>
                  <div className="text-xs text-white/75 leading-relaxed">
                    Terhubung real-time via Wi-Fi LAN atau HP untuk dokter, perawat, apotek &amp; kasir.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-semibold">Ringan di Linux &amp; Windows</div>
                  <div className="text-xs text-white/75 leading-relaxed">
                    Bebas efek blur berat, respons instan bahkan di komputer spesifikasi standar.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-5 border-t border-white/20">
            <button
              type="button"
              onClick={onOpenOnlinePortal}
              className="w-full py-2.5 px-4 rounded-xl bg-white text-slate-900 hover:bg-slate-50 text-xs font-bold flex items-center justify-between shadow-sm transition-transform active:scale-[0.99] cursor-pointer"
            >
              <span>Daftar antrean berobat dari HP?</span>
              <span className="flex items-center gap-1 whitespace-nowrap" style={{ color: 'var(--aero-accent-hover)' }}>
                Buka Portal <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </div>

        {/* Right Panel: Crisp Setup or Login Form */}
        <div className="md:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white dark:bg-slate-900">
          {needsSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  Aktivasi Pertama: Buat Akun Server
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Daftarkan akun administrator utama untuk mulai menggunakan server klinik ini.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Username Server
                  </label>
                  <input
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nama Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Kata Sandi Server
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Ulangi Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Ulangi kata sandi"
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={createStarterClients}
                    onChange={(e) => setCreateStarterClients(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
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
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full vista-primary-button py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {loading ? 'Mengaktifkan Server...' : 'Aktifkan Akun Server & Masuk'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="mb-2">
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  Selamat Datang Kembali
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Masuk menggunakan Akun Server atau Akun Klien untuk mulai melayani pasien.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Username (Server atau Klien)
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Contoh: admin, dokter, atau loket"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Identitas Komputer / PC Ini
                </label>
                <div className="relative">
                  <Monitor className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pcLabel}
                    onChange={(e) => setPcLabel(e.target.value)}
                    placeholder="Contoh: PC-Poli-Umum-1 atau Laptop-Loket"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full vista-primary-button py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-2"
              >
                <span>{loading ? 'Memverifikasi...' : 'Masuk ke Workstation Klinik'}</span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
