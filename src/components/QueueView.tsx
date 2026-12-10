import React, { useMemo, useState } from 'react';
import {
  Bluetooth,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Megaphone,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Stethoscope,
  X,
} from 'lucide-react';
import { CLINIC_POLIS } from '../modules/registry.ts';
import { apiFetch } from '../lib/api.ts';
import {
  DEFAULT_CLINIC_LOGO_URL,
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import {
  getThermalPaperWidth,
  printQueueTicketBluetooth,
  setThermalPaperWidth,
  type ThermalPaperWidth,
} from '../lib/bluetoothPrint.ts';
import type { ClinicSettings, Patient, QueueEntry, QueueStatus } from '../types/clinic.ts';

interface QueueViewProps {
  queue: QueueEntry[];
  patients: Patient[];
  settings?: ClinicSettings;
  onStartExam: (patientId: string, queueId: string, poli: string, complaint: string) => void;
  onOpenOnlinePortal: () => void;
  onQueueUpdated: (nextQueue: QueueEntry[]) => void;
}

const STATUS_LABELS: Record<QueueStatus, string> = {
  menunggu: 'Menunggu',
  skrining: 'Skrining',
  dipanggil: 'Dipanggil',
  diperiksa: 'Diperiksa',
  selesai: 'Selesai',
  batal: 'Batal',
};

const STATUS_TEXT_COLOR: Record<QueueStatus, string> = {
  menunggu: 'text-slate-700 dark:text-slate-300',
  skrining: 'text-amber-700 dark:text-amber-400',
  dipanggil: 'text-sky-700 dark:text-sky-400 font-semibold',
  diperiksa: 'text-teal-700 dark:text-teal-400 font-semibold',
  selesai: 'text-emerald-700 dark:text-emerald-400',
  batal: 'text-red-600 dark:text-red-400',
};

function toWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

export const QueueView: React.FC<QueueViewProps> = ({
  queue,
  patients,
  settings,
  onStartExam,
  onOpenOnlinePortal,
  onQueueUpdated,
}) => {
  const allowVoiceCall = settings?.featureFlags?.enableVoiceQueueCall !== false;
  const allowWaReg = settings?.featureFlags?.enableWaRegistration !== false;
  const allowPortal = settings?.featureFlags?.enableOnlinePortal !== false;
  const [poliFilter, setPoliFilter] = useState<string>('Semua');
  const [statusFilter, setStatusFilter] = useState<'aktif' | 'semua' | 'selesai'>('aktif');
  const [search, setSearch] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [walkInMode, setWalkInMode] = useState<'lama' | 'baru'>('lama');
  const [walkInSearch, setWalkInSearch] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [newPatientName, setNewPatientName] = useState('');
  const [newParentName, setNewParentName] = useState('');
  const [newNik, setNewNik] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [walkInPoli, setWalkInPoli] = useState<string>(CLINIC_POLIS[0]);
  const [walkInComplaint, setWalkInComplaint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Print Queue Ticket Modal
  const [ticketEntry, setTicketEntry] = useState<QueueEntry | null>(null);
  const [ticketPaper, setTicketPaper] = useState<'a4' | ThermalPaperWidth>(() => getThermalPaperWidth());
  const [btPrinting, setBtPrinting] = useState(false);
  const [btNotice, setBtNotice] = useState<string>('');

  // WhatsApp Message Intake Modal
  const [showWaModal, setShowWaModal] = useState(false);
  const [waSenderPhone, setWaSenderPhone] = useState('');
  const [waMessageText, setWaMessageText] = useState('DAFTAR#Budi Santoso#3201041205820004#Poli Umum#Demam 2 hari');
  const [waResult, setWaResult] = useState<string>('');
  const [copiedReply, setCopiedReply] = useState(false);

  const patientById = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients]
  );

  const matchingWalkInPatients = useMemo(() => {
    const q = walkInSearch.trim().toLowerCase();
    if (!q) return patients.slice(0, 6);
    return patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          (p.parentName || '').toLowerCase().includes(q) ||
          p.noRm.toLowerCase().includes(q) ||
          p.nik.includes(q) ||
          p.phone.includes(q)
      )
      .slice(0, 8);
  }, [patients, walkInSearch]);

  const selectedWalkInPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const filteredQueue = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return queue
      .filter((item) => {
        if (poliFilter !== 'Semua' && item.poli !== poliFilter) return false;
        if (statusFilter === 'aktif' && (item.status === 'selesai' || item.status === 'batal')) {
          return false;
        }
        if (statusFilter === 'selesai' && item.status !== 'selesai') return false;
        if (qLower) {
          const linkedPatient = item.patientId ? patientById.get(item.patientId) : undefined;
          return (
            item.patientName.toLowerCase().includes(qLower) ||
            (linkedPatient?.parentName || '').toLowerCase().includes(qLower) ||
            item.queueNumber.toLowerCase().includes(qLower) ||
            item.bookingCode.toLowerCase().includes(qLower) ||
            item.nik.includes(qLower)
          );
        }
        return true;
      })
      .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt));
  }, [queue, poliFilter, statusFilter, search, patientById]);

  const counts = useMemo(() => {
    const active = queue.filter((q) => q.status !== 'selesai' && q.status !== 'batal');
    return {
      activeTotal: active.length,
      whatsappTotal: active.filter((q) => q.channel === 'whatsapp').length,
      onlineTotal: active.filter((q) => q.source === 'online' && q.channel !== 'whatsapp').length,
      walkInTotal: active.filter((q) => q.source === 'walk-in').length,
      doneTotal: queue.filter((q) => q.status === 'selesai').length,
    };
  }, [queue]);

  const speakQueueCall = (entry: QueueEntry) => {
    if (!allowVoiceCall || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const spelledCode = entry.queueNumber.replace('-', ', ').split('').join(' ');
      const utterance = new SpeechSynthesisUtterance(
        `Nomor antrean ${spelledCode}, atas nama ${entry.patientName}, silakan menuju ${entry.poli}`
      );
      utterance.lang = 'id-ID';
      utterance.rate = 0.92;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore speech synthesis issues on unsupported devices
    }
  };

  const handleStatusChange = async (id: string, status: QueueStatus) => {
    try {
      const updated = await apiFetch<QueueEntry>(`/api/queue/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onQueueUpdated(queue.map((q) => (q.id === id ? updated : q)));
      if (status === 'dipanggil') {
        speakQueueCall(updated);
      }
    } catch {
      // handled by SSE/next fetch
    }
  };

  const handleCopyPortalUrl = async () => {
    const url = `${window.location.origin}/?portal=online`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleWalkInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (walkInMode === 'lama' && !selectedPatientId) {
      setError('Pilih salah satu pasien lama dari hasil pencarian atau beralih ke Pasien Baru.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<QueueEntry>('/api/queue', {
        method: 'POST',
        body: JSON.stringify({
          patientId: walkInMode === 'lama' ? selectedPatientId : undefined,
          patientName: walkInMode === 'baru' ? newPatientName : undefined,
          parentName: walkInMode === 'baru' ? newParentName.trim() || undefined : undefined,
          nik: walkInMode === 'baru' ? newNik : undefined,
          phone: walkInMode === 'baru' ? newPhone : undefined,
          poli: walkInPoli,
          complaint: walkInComplaint,
          source: 'walk-in',
        }),
      });
      onQueueUpdated([...queue, created]);
      setShowWalkInModal(false);
      setSelectedPatientId('');
      setWalkInSearch('');
      setNewPatientName('');
      setNewParentName('');
      setNewNik('');
      setNewPhone('');
      setWalkInComplaint('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan antrean.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintQueueTicketBluetooth = async (entry: QueueEntry) => {
    setBtPrinting(true);
    setBtNotice('');
    try {
      const linked = entry.patientId ? patientById.get(entry.patientId) : undefined;
      const width: ThermalPaperWidth = ticketPaper === '80' ? '80' : '58';
      setThermalPaperWidth(width);
      const clinicSettings: ClinicSettings = settings ?? {
        clinicName: 'Klinik Wijaya',
        clinicAddress: '',
        city: '',
        phone: '',
        email: '',
        kodeFaskes: '',
        satusehatOrgId: '',
        satusehatEnv: 'sandbox',
        satusehatClientId: '',
        hasSatusehatSecret: false,
        satusehatSecretMasked: '',
        autoBackupEnabled: true,
        backupIntervalHours: 12,
        activeTheme: 'aero-aurora',
        glassOpacity: 0.78,
        enabledModules: [],
        updatedAt: new Date().toISOString(),
      };
      await printQueueTicketBluetooth(entry, clinicSettings, linked);
      setBtNotice('Tiket antrean terkirim ke printer Bluetooth.');
    } catch (err) {
      setBtNotice(err instanceof Error ? err.message : 'Gagal mencetak lewat Bluetooth.');
    } finally {
      setBtPrinting(false);
    }
  };

  const handleWaIntakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setWaResult('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        queueEntry: QueueEntry;
        noRm: string;
        replyMessage: string;
      }>('/api/queue/whatsapp-intake', {
        method: 'POST',
        body: JSON.stringify({
          senderPhone: waSenderPhone,
          messageText: waMessageText,
        }),
      });
      onQueueUpdated([...queue, res.queueEntry]);
      setWaResult(res.replyMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pesan WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top KPI & Online Sync Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Antrean Aktif</div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {counts.activeTotal}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Sinkron multi-PC &amp; HP
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Via WhatsApp</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {counts.whatsappTotal}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Otomatis format WA
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Portal Web Online</div>
          <div className="font-mono text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-1">
            {counts.onlineTotal}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Form mandiri pasien
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Daftar Loket</div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {counts.walkInTotal}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Walk-In / Pasien Lama
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Selesai Dilayani</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {counts.doneTotal}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Kunjungan tuntas hari ini
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="p-3.5 sm:p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['aktif', 'selesai', 'semua'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'aktif' ? 'Antrean Aktif' : st === 'selesai' ? 'Selesai' : 'Semua'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter Poli"
            value={poliFilter}
            onChange={(e) => setPoliFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            <option value="Semua">Semua Poli</option>
            {CLINIC_POLIS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nama, no antrean, kode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 sm:w-52"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {allowPortal && (
            <button
              type="button"
              onClick={handleCopyPortalUrl}
              className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedLink ? 'Tautan Tersalin' : 'Salin Link Online'}
            </button>
          )}
          {allowWaReg && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setWaResult('');
                setShowWaModal(true);
              }}
              className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Proses WA Masuk
            </button>
          )}
          {allowPortal && (
            <button
              type="button"
              onClick={onOpenOnlinePortal}
              className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Portal Pasien
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowWalkInModal(true)}
            className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Antrean Walk-In
          </button>
        </div>
      </div>

      {/* Queue Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filteredQueue.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Tidak ada antrean pada filter ini.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pasien yang mendaftar lewat Portal Web, WhatsApp, atau loket walk-in akan langsung muncul di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">No. Antrean</th>
                  <th className="py-2.5 px-4">Pasien</th>
                  <th className="py-2.5 px-4">Poli &amp; Keluhan</th>
                  <th className="py-2.5 px-4">Kanal Daftar</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredQueue.map((item) => {
                  const waPhone = toWaNumber(item.phone || '');
                  const waConfirmHref = waPhone
                    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(
                        `Halo ${item.patientName}, nomor antrean Anda di Klinik Wijaya adalah *${item.queueNumber}* (${item.poli}, Kode: ${item.bookingCode}). Status saat ini: ${STATUS_LABELS[item.status]}.`
                      )}`
                    : '';
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {item.queueNumber}
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.bookingCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {(() => {
                            const linked = item.patientId ? patientById.get(item.patientId) : undefined;
                            return linked ? formatPatientFullWithBin(linked, item.patientName) : item.patientName;
                          })()}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {item.nik || 'Tanpa NIK'} · {item.phone || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top max-w-xs">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {item.poli}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.complaint}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-xs whitespace-nowrap">
                        {item.channel === 'whatsapp' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp
                          </span>
                        ) : item.source === 'online' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400">
                            <Globe className="w-3.5 h-3.5" />
                            Online Web
                          </span>
                        ) : (
                          <span className="text-slate-600 dark:text-slate-300">Loket Walk-In</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-xs whitespace-nowrap">
                        <span className={STATUS_TEXT_COLOR[item.status]}>
                          {STATUS_LABELS[item.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setBtNotice('');
                              setTicketEntry(item);
                            }}
                            title="Cetak Tiket Antrean (Printer Biasa / Bluetooth)"
                            className="vista-aero-button px-2 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Tiket</span>
                          </button>
                          {waConfirmHref && (
                            <a
                              href={waConfirmHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Kirim Konfirmasi Antrean via WhatsApp"
                              className="vista-aero-button px-2 py-1.5 rounded-md text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">WA</span>
                            </a>
                          )}
                          {item.status === 'menunggu' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(item.id, 'dipanggil')}
                              className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Megaphone className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                              Panggil
                            </button>
                          )}
                          {item.patientId && item.status !== 'selesai' && (
                            <button
                              type="button"
                              onClick={() => {
                                void handleStatusChange(item.id, 'diperiksa');
                                onStartExam(item.patientId!, item.id, item.poli, item.complaint);
                              }}
                              className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              Periksa
                            </button>
                          )}
                          {item.status === 'diperiksa' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(item.id, 'selesai')}
                              className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Selesai
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* WhatsApp Intake Modal */}
      {showWaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                Proses Pesan Pendaftaran WhatsApp Masuk
              </span>
              <button
                type="button"
                onClick={() => setShowWaModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWaIntakeSubmit} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Tempelkan chat WhatsApp dari pasien berformat{' '}
                <code className="font-mono text-teal-700 dark:text-teal-400">
                  DAFTAR#Nama#NIK#Poli#Keluhan
                </code>{' '}
                untuk langsung dibuatkan nomor antrean &amp; teks balasan.
              </p>

              {error && (
                <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  No. WhatsApp Pengirim
                </label>
                <input
                  type="tel"
                  placeholder="0812xxxxxxxx"
                  value={waSenderPhone}
                  onChange={(e) => setWaSenderPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Isi Pesan WhatsApp Pasien
                </label>
                <textarea
                  rows={3}
                  required
                  value={waMessageText}
                  onChange={(e) => setWaMessageText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              {waResult && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold text-emerald-800 dark:text-emerald-300">
                    <span>Berhasil Masuk Antrean! Balasan Siap Kirim:</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(waResult);
                        setCopiedReply(true);
                        setTimeout(() => setCopiedReply(false), 1800);
                      }}
                      className="flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      {copiedReply ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedReply ? 'Disalin' : 'Salin Balasan'}
                    </button>
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 font-mono">{waResult}</p>
                  {waSenderPhone && (
                    <a
                      href={`https://wa.me/${toWaNumber(waSenderPhone)}?text=${encodeURIComponent(waResult)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                    >
                      Balas Langsung via WhatsApp <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWaModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Memproses...' : 'Masukkan ke Antrean'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Walk-In Modal */}
      {showWalkInModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pendaftaran Antrean Loket (Walk-In)
              </span>
              <button
                type="button"
                onClick={() => setShowWalkInModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWalkInSubmit} className="p-5 bg-white dark:bg-slate-900 space-y-4">
              {error && (
                <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setWalkInMode('lama')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                    walkInMode === 'lama'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  Cari Pasien Lama ({patients.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWalkInMode('baru');
                    setSelectedPatientId('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                    walkInMode === 'baru'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  + Pasien Baru
                </button>
              </div>

              {walkInMode === 'lama' ? (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Ketik Nama, No. RM, NIK, atau No. HP pasien lama..."
                      value={walkInSearch}
                      onChange={(e) => {
                        setWalkInSearch(e.target.value);
                        setSelectedPatientId('');
                      }}
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {selectedWalkInPatient ? (
                    <div className="p-3 rounded-lg border border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-xs flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {formatPatientFullWithBin(selectedWalkInPatient)}{' '}
                          <span className="font-mono text-teal-700 dark:text-teal-400">
                            ({selectedWalkInPatient.noRm})
                          </span>
                        </div>
                        <div className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                          NIK {selectedWalkInPatient.nik || '-'} · HP {selectedWalkInPatient.phone || '-'} · {selectedWalkInPatient.gender === 'L' ? 'L' : 'P'} ({selectedWalkInPatient.birthDate})
                        </div>
                        {selectedWalkInPatient.allergies.length > 0 && (
                          <div className="text-red-700 dark:text-red-400 font-medium mt-0.5">
                            Alergi: {selectedWalkInPatient.allergies.join(', ')}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedPatientId('')}
                        className="text-xs text-teal-700 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                      >
                        Ganti
                      </button>
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                      {matchingWalkInPatients.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-500 dark:text-slate-400">
                          Pasien tidak ditemukan. Coba kata kunci lain atau pilih <strong>+ Pasien Baru</strong>.
                        </div>
                      ) : (
                        matchingWalkInPatients.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPatientId(p.id)}
                            className="w-full text-left px-3 py-2 hover:bg-teal-50/60 dark:hover:bg-slate-800 text-xs cursor-pointer transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {formatPatientFullWithBin(p)}
                              </span>
                              <span className="font-mono text-teal-700 dark:text-teal-400">
                                {p.noRm}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              NIK {p.nik || '-'} · HP {p.phone || '-'} · {p.birthDate}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Lengkap Pasien Baru
                    </label>
                    <input
                      type="text"
                      required
                      value={newPatientName}
                      onChange={(e) => setNewPatientName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Bin / Binti (Ortu)
                    </label>
                    <input
                      type="text"
                      placeholder="Nama Ayah/Ibu"
                      value={newParentName}
                      onChange={(e) => setNewParentName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      NIK
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={newNik}
                      onChange={(e) => setNewNik(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      No. HP
                    </label>
                    <input
                      type="tel"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Poli Tujuan
                  </label>
                  <select
                    value={walkInPoli}
                    onChange={(e) => setWalkInPoli(e.target.value)}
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
                    Keluhan Awal
                  </label>
                  <input
                    type="text"
                    placeholder="Keluhan singkat"
                    value={walkInComplaint}
                    onChange={(e) => setWalkInComplaint(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWalkInModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Menyimpan...' : 'Masukkan ke Antrean'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Cetak Tiket Antrean Modal */}
      {ticketEntry && (() => {
        const linked = ticketEntry.patientId ? patientById.get(ticketEntry.patientId) : undefined;
        const binLabel = linked ? formatPatientBinLabel(linked) : '';
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden vista-window-animate">
              <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between print:hidden">
                <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Printer className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  Cetak Tiket Antrean
                </span>
                <button
                  type="button"
                  onClick={() => setTicketEntry(null)}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 bg-white dark:bg-slate-900 space-y-4">
                <div
                  className={`print-sheet ${
                    ticketPaper === '58'
                      ? 'print-thermal-58 max-w-[260px]'
                      : ticketPaper === '80'
                        ? 'print-thermal-80 max-w-[330px]'
                        : ''
                  } mx-auto p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 bg-white text-slate-900`}
                >
                  <div className="flex flex-col items-center gap-1 border-b border-dashed border-slate-300 pb-2">
                    <img
                      src={settings?.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                      alt="Logo Klinik"
                      className="w-10 h-10 object-contain rounded"
                    />
                    <div className="font-display font-bold text-sm uppercase">
                      {settings?.clinicName || 'Klinik Wijaya'}
                    </div>
                    <div className="text-[11px] text-slate-600 leading-tight">
                      {settings?.clinicAddress || ''}
                      {settings?.city ? `, ${settings.city}` : ''}
                    </div>
                    {settings?.phone && (
                      <div className="text-[11px] font-mono text-slate-600">
                        Telp. {settings.phone}
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] uppercase tracking-wider text-slate-500 pt-1">
                    Nomor Antrean Poli
                  </div>
                  <div className="font-mono text-4xl font-extrabold tracking-tight text-slate-900">
                    {ticketEntry.queueNumber}
                  </div>
                  <div className="text-xs font-semibold text-teal-700">{ticketEntry.poli}</div>

                  <div className="border-t border-dashed border-slate-300 pt-2 text-xs space-y-0.5 text-left">
                    <div>
                      <span className="text-slate-500">Pasien:</span>{' '}
                      <span className="font-semibold">{ticketEntry.patientName}</span>
                    </div>
                    {binLabel && (
                      <div>
                        <span className="text-slate-500">Ortu:</span>{' '}
                        <span className="font-medium">{binLabel}</span>
                      </div>
                    )}
                    <div className="font-mono text-[11px] text-slate-600">
                      Kode: {ticketEntry.bookingCode} · {new Date(ticketEntry.registeredAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>

                {btNotice && (
                  <div className="p-2.5 rounded-md bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs text-teal-800 dark:text-teal-200 print:hidden">
                    {btNotice}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 print:hidden">
                  <select
                    aria-label="Ukuran Kertas Tiket"
                    value={ticketPaper}
                    onChange={(e) => {
                      const val = e.target.value as 'a4' | ThermalPaperWidth;
                      setTicketPaper(val);
                      if (val === '58' || val === '80') {
                        setThermalPaperWidth(val);
                      }
                    }}
                    className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="58">Thermal 58mm</option>
                    <option value="80">Thermal 80mm</option>
                    <option value="a4">Kertas A4 / Biasa</option>
                  </select>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="vista-aero-button px-3 py-2 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Printer Biasa
                    </button>
                    <button
                      type="button"
                      disabled={btPrinting}
                      onClick={() => void handlePrintQueueTicketBluetooth(ticketEntry)}
                      className="vista-primary-button px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Bluetooth className="w-3.5 h-3.5" />
                      {btPrinting ? 'Mencetak...' : 'Bluetooth'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
