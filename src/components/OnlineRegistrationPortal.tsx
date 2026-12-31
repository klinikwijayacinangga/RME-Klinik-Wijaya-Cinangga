import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  MessageCircle,
  Phone,
  Send,
  User,
} from 'lucide-react';
import { CLINIC_POLIS } from '../modules/registry.ts';
import type { QueueEntry, QueueStatus } from '../types/clinic.ts';

interface PublicClinicInfo {
  clinicName: string;
  clinicAddress: string;
  city: string;
  phone: string;
  clinicLogoDataUrl?: string;
  whatsappNumber?: string;
  whatsappGatewayEnabled?: boolean;
  waitingByPoli: Record<string, number>;
  recentActiveQueue: Array<{
    queueNumber: string;
    poli: string;
    status: QueueStatus;
    initials: string;
    source: 'online' | 'walk-in';
    channel?: 'web' | 'whatsapp' | 'walk-in';
  }>;
}

interface OnlineRegistrationPortalProps {
  onBackToStaff: () => void;
}

const STATUS_LABELS: Record<QueueStatus, string> = {
  menunggu: 'Menunggu',
  skrining: 'Skrining Awal',
  dipanggil: 'Dipanggil ke Poli',
  diperiksa: 'Sedang Diperiksa',
  selesai: 'Selesai',
  batal: 'Dibatalkan',
};

export const OnlineRegistrationPortal: React.FC<OnlineRegistrationPortalProps> = ({
  onBackToStaff,
}) => {
  const [info, setInfo] = useState<PublicClinicInfo | null>(null);
  const [mode, setMode] = useState<'web' | 'whatsapp'>('web');

  // Web Registration Form
  const [fullName, setFullName] = useState('');
  const [nik, setNik] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('1992-01-01');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [poli, setPoli] = useState<string>(CLINIC_POLIS[0]);
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [complaint, setComplaint] = useState('');

  const [copiedWa, setCopiedWa] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState<{
    queueEntry: QueueEntry;
    noRm: string;
    clinicName: string;
    replyMessage?: string;
  } | null>(null);

  const fetchInfo = async () => {
    try {
      const res = await fetch('/api/public/clinic-info');
      if (res.ok) {
        const data = (await res.json()) as PublicClinicInfo;
        setInfo(data);
      }
    } catch {
      // ignore network jitter
    }
  };

  useEffect(() => {
    void fetchInfo();
    const es = new EventSource('/api/events?public=1');
    es.addEventListener('queue:updated', () => {
      void fetchInfo();
    });
    return () => {
      es.close();
    };
  }, []);

  const waCommandText = useMemo(() => {
    const cleanName = fullName.trim() || 'Nama Lengkap Anda';
    const cleanNik = nik.trim() || '3201xxxxxxxxxxxx';
    const cleanComplaint = complaint.trim() || 'Keluhan singkat';
    return `DAFTAR#${cleanName}#${cleanNik}#${poli}#${cleanComplaint}`;
  }, [fullName, nik, poli, complaint]);

  const waTargetHref = useMemo(() => {
    const digits = (info?.whatsappNumber || '').replace(/\D/g, '');
    if (!digits) return '';
    return `https://wa.me/${digits}?text=${encodeURIComponent(waCommandText)}`;
  }, [info?.whatsappNumber, waCommandText]);

  const handleCopyWaText = async () => {
    try {
      await navigator.clipboard.writeText(waCommandText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 1800);
    } catch {
      setCopiedWa(false);
    }
  };

  const handleSubmitWeb = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/daftar-online', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          nik,
          phone,
          birthDate,
          gender,
          poli,
          scheduledDate,
          complaint,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        queueEntry?: QueueEntry;
        noRm?: string;
        clinicName?: string;
      };
      if (!res.ok || !json.queueEntry) {
        throw new Error(json.error || 'Gagal mendaftar antrean online.');
      }
      setTicket({
        queueEntry: json.queueEntry,
        noRm: json.noRm || '-',
        clinicName: json.clinicName || info?.clinicName || 'Klinik Wijaya',
      });
      void fetchInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mendaftar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitWhatsAppDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/whatsapp-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          messageText: waCommandText,
          fullName,
          nik,
          poli,
          complaint,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        queueEntry?: QueueEntry;
        noRm?: string;
        clinicName?: string;
        replyMessage?: string;
      };
      if (!res.ok || !json.queueEntry) {
        throw new Error(json.error || 'Gagal mendaftar antrean WhatsApp.');
      }
      setTicket({
        queueEntry: json.queueEntry,
        noRm: json.noRm || '-',
        clinicName: json.clinicName || info?.clinicName || 'Klinik Wijaya',
        replyMessage: json.replyMessage,
      });
      void fetchInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan pendaftaran WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full p-2.5 sm:p-6 md:p-8 flex items-center justify-center relative z-10">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-xl vista-window-animate">
        <div className="kw-brand-bar px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={
                info?.clinicLogoDataUrl ||
                '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'
              }
              alt={`Logo ${info?.clinicName || 'Klinik Wijaya'}`}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-white/40 bg-white shrink-0 shadow-xs"
            />
            <span className="font-display font-bold text-sm sm:text-base truncate">
              {info?.clinicName || 'Klinik Wijaya'} — Daftar Online &amp; WhatsApp
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToStaff}
            className="px-3 py-1.5 rounded-lg bg-white/18 hover:bg-white/28 border border-white/30 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Kembali ke Workstation</span>
            <span className="sm:hidden">Workstation</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 bg-white/95 dark:bg-slate-900/95">
          {/* Left: Registration Form or Digital Queue Ticket */}
          <div className="lg:col-span-7 p-4 sm:p-6 md:p-8 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
            {ticket ? (
              <div className="space-y-5">
                <div className="flex items-center gap-3 text-teal-700 dark:text-teal-400">
                  <CheckCircle2 className="w-7 h-7 shrink-0" />
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      {ticket.queueEntry.channel === 'whatsapp'
                        ? 'Pendaftaran WhatsApp Berhasil'
                        : 'Pendaftaran Online Berhasil'}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Data Anda langsung masuk ke antrean loket &amp; poli {ticket.clinicName}.
                    </p>
                  </div>
                </div>

                <div className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-4">
                  <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-700 pb-4">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Nomor Antrean</div>
                      <div className="font-mono text-3xl sm:text-4xl font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-1">
                        {ticket.queueEntry.queueNumber}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Kode Booking</div>
                      <div className="font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                        {ticket.queueEntry.bookingCode}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Nama Pasien</div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {ticket.queueEntry.patientName}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">No. Rekam Medis</div>
                      <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {ticket.noRm}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Poli Tujuan</div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {ticket.queueEntry.poli}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Tanggal Kunjungan</div>
                      <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {ticket.queueEntry.scheduledDate}
                      </div>
                    </div>
                  </div>

                  {ticket.replyMessage && (
                    <pre className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] font-mono whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                      {ticket.replyMessage}
                    </pre>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setTicket(null);
                    setFullName('');
                    setNik('');
                    setComplaint('');
                  }}
                  className="vista-aero-button px-4 py-2 rounded-lg text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Daftar Pasien Lain
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('web');
                      setError('');
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      mode === 'web'
                        ? 'vista-primary-button'
                        : 'vista-aero-button text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Formulir Web
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('whatsapp');
                      setError('');
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      mode === 'whatsapp'
                        ? 'vista-primary-button'
                        : 'vista-aero-button text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Daftar via WhatsApp
                  </button>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                {mode === 'web' ? (
                  <form onSubmit={handleSubmitWeb} className="space-y-4">
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                        Ambil Nomor Antrean Online
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        Nomor antrean langsung tersinkron dengan sistem loket &amp; poli {info?.clinicName || 'Klinik Wijaya'}.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Poli Tujuan
                        </label>
                        <select
                          value={poli}
                          onChange={(e) => setPoli(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {CLINIC_POLIS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Tanggal Kunjungan
                        </label>
                        <div className="relative">
                          <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="date"
                            value={scheduledDate}
                            onChange={(e) => setScheduledDate(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Nama Lengkap Pasien
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            placeholder="Sesuai KTP / KIA"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          NIK (16 Digit — SATUSEHAT)
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          placeholder="Contoh: 3201041205820004"
                          value={nik}
                          onChange={(e) => setNik(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          No. WhatsApp / HP
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="tel"
                            required
                            placeholder="0812xxxxxxxx"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Tanggal Lahir
                        </label>
                        <input
                          type="date"
                          value={birthDate}
                          onChange={(e) => setBirthDate(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Jenis Kelamin
                        </label>
                        <select
                          value={gender}
                          onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          <option value="L">Laki-laki</option>
                          <option value="P">Perempuan</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Keluhan Singkat
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Contoh: Demam sejak kemarin, batuk, atau kontrol tekanan darah rutin"
                        value={complaint}
                        onChange={(e) => setComplaint(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full vista-primary-button py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? 'Memproses Antrean...' : 'Daftar & Ambil Nomor Antrean Sekarang'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSubmitWhatsAppDirect} className="space-y-4">
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                        Pendaftaran Antrean via WhatsApp
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        Isi data di bawah untuk membuat pesan format WhatsApp otomatis atau langsung daftarkan antrean WA sekarang.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Nama Pasien
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Nama lengkap"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          No. WhatsApp Anda
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="0812xxxxxxxx"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          NIK (Opsional)
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          placeholder="16 Digit NIK"
                          value={nik}
                          onChange={(e) => setNik(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Poli Tujuan
                        </label>
                        <select
                          value={poli}
                          onChange={(e) => setPoli(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        >
                          {CLINIC_POLIS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Keluhan
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Demam dan batuk sejak kemarin"
                        value={complaint}
                        onChange={(e) => setComplaint(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                          Format Pesan WhatsApp Siap Kirim:
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyWaText()}
                          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          {copiedWa ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedWa ? 'Tersalin' : 'Salin Format'}
                        </button>
                      </div>
                      <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-900 font-mono text-xs text-slate-800 dark:text-slate-200 break-all">
                        {waCommandText}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 vista-primary-button py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        {submitting ? 'Memproses...' : 'Kirim Format WA ke Antrean Sekarang'}
                      </button>

                      {waTargetHref && (
                        <a
                          href={waTargetHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="vista-aero-button py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <MessageCircle className="w-4 h-4" />
                          Buka Chat WA Klinik
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Right: Live Clinic Queue Monitor */}
          <div className="lg:col-span-5 p-4 sm:p-6 md:p-8 bg-slate-50/85 dark:bg-slate-950/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Monitor Antrean Saat Ini
                </h3>
                <span className="text-xs text-teal-700 dark:text-teal-400 font-medium flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Live Sync
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5 mb-6">
                {CLINIC_POLIS.map((p) => (
                  <div
                    key={p}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{p}</div>
                    <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                      {info?.waitingByPoli?.[p] ?? 0}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Antrean Aktif Terbaru
                </div>
                {info && info.recentActiveQueue.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                    {info.recentActiveQueue.map((item, idx) => (
                      <div
                        key={`${item.queueNumber}-${idx}`}
                        className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {item.queueNumber}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {item.initials} · {item.poli}
                          </span>
                          {item.channel === 'whatsapp' && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                              WA
                            </span>
                          )}
                        </div>
                        <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {STATUS_LABELS[item.status]}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada antrean aktif hari ini.
                  </div>
                )}
              </div>
            </div>

            {info && (
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                <div className="font-medium text-slate-700 dark:text-slate-300">{info.clinicName}</div>
                <div>{info.clinicAddress}, {info.city}</div>
                <div className="font-mono">
                  Telp: {info.phone}
                  {info.whatsappNumber ? ` · WA: +${info.whatsappNumber}` : ''}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
