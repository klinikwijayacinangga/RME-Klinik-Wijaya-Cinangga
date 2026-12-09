import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  ClipboardPlus,
  Copy,
  FileText,
  LineChart,
  LogOut,
  PauseCircle,
  Pill,
  PlayCircle,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  BillingInvoice,
  ClinicSettings,
  InpatientAdmission,
  InpatientBed,
  InpatientMedicationLog,
  InpatientMedicationSchedule,
  InventoryItem,
  Patient,
} from '../types/clinic.ts';

interface InpatientViewProps {
  beds: InpatientBed[];
  admissions: InpatientAdmission[];
  patients: Patient[];
  inventory: InventoryItem[];
  settings?: ClinicSettings;
  onInpatientUpdated: (beds: InpatientBed[], admissions: InpatientAdmission[]) => void;
  onInvoiceGenerated: (invoice: BillingInvoice) => void;
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function calcDays(admittedAt: string, dischargedAt?: string): number {
  const end = dischargedAt ? new Date(dischargedAt).getTime() : Date.now();
  return Math.max(1, Math.ceil((end - new Date(admittedAt).getTime()) / (1000 * 60 * 60 * 24)));
}

function parseBloodPressure(td: string): { systolic: number; diastolic: number } {
  const m = String(td || '').match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (!m) return { systolic: 120, diastolic: 80 };
  return {
    systolic: Math.max(40, Math.min(260, Number(m[1]) || 120)),
    diastolic: Math.max(30, Math.min(180, Number(m[2]) || 80)),
  };
}

function mapHourToSlot(hourStr: string): InpatientMedicationLog['jadwalSlot'] {
  const hour = Number.parseInt(hourStr.split(':')[0] || '8', 10);
  if (hour >= 6 && hour <= 11) return 'Pagi (06-11)';
  if (hour >= 12 && hour <= 17) return 'Siang (12-17)';
  if (hour >= 18 && hour <= 23) return 'Sore/Malam (18-23)';
  return 'Dini Hari (00-05)';
}

const FREQ_PRESETS: Array<{ label: string; frek: string; hours: string[] }> = [
  { label: '1x1 (07:00)', frek: '1x1 hari', hours: ['07:00'] },
  { label: '2x1 (06, 18)', frek: '2x1 hari (tiap 12 jam)', hours: ['06:00', '18:00'] },
  { label: '3x1 (06, 14, 22)', frek: '3x1 hari (tiap 8 jam)', hours: ['06:00', '14:00', '22:00'] },
  {
    label: '4x1 (06, 12, 18, 24)',
    frek: '4x1 hari (tiap 6 jam)',
    hours: ['06:00', '12:00', '18:00', '00:00'],
  },
];

export const InpatientView: React.FC<InpatientViewProps> = ({
  beds,
  admissions,
  patients,
  inventory,
  settings,
  onInpatientUpdated,
  onInvoiceGenerated,
}) => {
  const [selectedAdmissionId, setSelectedAdmissionId] = useState<string>(
    admissions[0]?.id || ''
  );
  const [filterStatus, setFilterStatus] = useState<'dirawat' | 'pulang' | 'semua'>('dirawat');
  const [detailTab, setDetailTab] = useState<'soap_cppt' | 'mar' | 'monitoring' | 'resume'>(
    'soap_cppt'
  );
  const [showAdmitModal, setShowAdmitModal] = useState(false);
  const [dischargeConfirm, setDischargeConfirm] = useState<InpatientAdmission | null>(null);
  const [dischargeResume, setDischargeResume] = useState(
    'Keadaan umum baik saat pulang, lanjutkan obat oral sesuai resep, kontrol poli 3 hari lagi.'
  );
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admit form state
  const [admitPatientId, setAdmitPatientId] = useState(patients[0]?.id || '');
  const [admitBedId, setAdmitBedId] = useState('');
  const [admitDpjp, setAdmitDpjp] = useState('dr. Aditya Wijaya');
  const [admitDiagnosis, setAdmitDiagnosis] = useState('');
  const [admitVitals, setAdmitVitals] = useState('TD 120/80 mmHg · N 82 · S 36.8°C · SpO2 98%');
  const [admitNote, setAdmitNote] = useState('');
  const [admitInstruction, setAdmitInstruction] = useState('Observasi tanda vital tiap 4 jam.');

  // Structured SOAP + CPPT form state
  const [cpptPeran, setCpptPeran] = useState('Dokter DPJP');
  const [soapS, setSoapS] = useState('');
  const [soapO, setSoapO] = useState('');
  const [soapA, setSoapA] = useState('');
  const [soapP, setSoapP] = useState('');

  // MAR (Daftar Pemberian Obat) form state
  const [marObat, setMarObat] = useState('');
  const [marDosis, setMarDosis] = useState('500 mg');
  const [marRute, setMarRute] = useState<InpatientMedicationLog['rute']>('Oral (PO)');
  const [marSlot, setMarSlot] =
    useState<InpatientMedicationLog['jadwalSlot']>('Pagi (06-11)');
  const [marStatus, setMarStatus] =
    useState<InpatientMedicationLog['status']>('Diberikan');
  const [marCatatan, setMarCatatan] = useState('');
  const [marPotongStok, setMarPotongStok] = useState(true);

  // MAR Scheduled recurring form state
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [schedObat, setSchedObat] = useState('');
  const [schedDosis, setSchedDosis] = useState('500 mg');
  const [schedRute, setSchedRute] = useState<InpatientMedicationSchedule['rute']>('Oral (PO)');
  const [schedFrekLabel, setSchedFrekLabel] = useState('3x1 hari (tiap 8 jam)');
  const [schedHoursText, setSchedHoursText] = useState('06:00, 14:00, 22:00');
  const [schedNote, setSchedNote] = useState('');

  // Monitoring TTV, Infus & Cairan form state
  const [monTd, setMonTd] = useState('120/80');
  const [monNadi, setMonNadi] = useState(80);
  const [monSuhu, setMonSuhu] = useState(36.7);
  const [monSpo2, setMonSpo2] = useState(98);
  const [monInfus, setMonInfus] = useState('RL 20 tpm');
  const [monIntake, setMonIntake] = useState(500);
  const [monOutput, setMonOutput] = useState(400);
  const [monDiet, setMonDiet] = useState('Diet Biasa TKTP');
  const [monCatatan, setMonCatatan] = useState('');
  const [ttvMetric, setTtvMetric] = useState<'all' | 'bp' | 'hr' | 'temp' | 'spo2'>('all');

  const [saving, setSaving] = useState(false);

  const availableBeds = useMemo(
    () => beds.filter((b) => b.status === 'tersedia'),
    [beds]
  );

  const activeAdmissionsCount = useMemo(
    () => admissions.filter((a) => a.status === 'dirawat').length,
    [admissions]
  );

  const cleaningBedsCount = useMemo(
    () => beds.filter((b) => b.status === 'pembersihan').length,
    [beds]
  );

  const admissionById = useMemo(
    () => new Map(admissions.map((a) => [a.id, a])),
    [admissions]
  );

  const filteredAdmissions = useMemo(() => {
    if (filterStatus === 'semua') return admissions;
    return admissions.filter((a) => a.status === filterStatus);
  }, [admissions, filterStatus]);

  const selectedAdmission = useMemo(
    () =>
      admissions.find((a) => a.id === selectedAdmissionId) ||
      filteredAdmissions[0] ||
      admissions[0],
    [admissions, filteredAdmissions, selectedAdmissionId]
  );

  const fluidTotals = useMemo(() => {
    const logs = selectedAdmission?.monitoringLogs || [];
    const totalIntake = logs.reduce((s, l) => s + (l.intakeMl || 0), 0);
    const totalOutput = logs.reduce((s, l) => s + (l.outputUrineMl || 0), 0);
    return {
      totalIntake,
      totalOutput,
      balance: totalIntake - totalOutput,
    };
  }, [selectedAdmission]);

  const ttvChartSeries = useMemo(() => {
    const logs = selectedAdmission?.monitoringLogs || [];
    const ordered = [...logs].sort(
      (a, b) => new Date(a.waktu).getTime() - new Date(b.waktu).getTime()
    );
    return ordered.map((entry) => {
      const bp = parseBloodPressure(entry.tekananDarah);
      return {
        ...entry,
        systolic: bp.systolic,
        diastolic: bp.diastolic,
        shortTime: new Date(entry.waktu).toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        shortDate: new Date(entry.waktu).toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'short',
        }),
      };
    });
  }, [selectedAdmission]);

  const ttvAlertSys = settings?.uiPreferences?.ttvAlertSystolic ?? 140;
  const ttvAlertTemp = settings?.uiPreferences?.ttvAlertTemp ?? 38.0;
  const showTtvChart = settings?.featureFlags?.enableInpatientTtvChart !== false;
  const enableTtvAlert = settings?.featureFlags?.enableTtvEarlyWarning !== false;
  const todayIso = new Date().toISOString().slice(0, 10);

  const openAdmitModal = (preferredBedId?: string) => {
    const firstAvail = preferredBedId || availableBeds[0]?.id || '';
    setAdmitPatientId(patients[0]?.id || '');
    setAdmitBedId(firstAvail);
    setAdmitDiagnosis('');
    setAdmitNote('');
    setShowAdmitModal(true);
  };

  const handleAdmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ admission: InpatientAdmission; beds: InpatientBed[] }>(
        '/api/inpatient/admit',
        {
          method: 'POST',
          body: JSON.stringify({
            patientId: admitPatientId,
            bedId: admitBedId,
            dokterDpjp: admitDpjp,
            diagnosisMasuk: admitDiagnosis,
            initialVitals: admitVitals,
            initialNote: admitNote,
            initialInstruction: admitInstruction,
          }),
        }
      );
      onInpatientUpdated(res.beds, [res.admission, ...admissions]);
      setSelectedAdmissionId(res.admission.id);
      setShowAdmitModal(false);
      setFeedback({
        type: 'ok',
        text: `Pasien ${res.admission.patientName} resmi masuk ${res.admission.namaKamar}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal melakukan admisi rawat inap.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddCppt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmission) return;
    if (!soapS.trim() && !soapO.trim() && !soapA.trim() && !soapP.trim()) {
      setFeedback({ type: 'err', text: 'Isi minimal satu bagian SOAP sebelum menyimpan.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/cppt`,
        {
          method: 'POST',
          body: JSON.stringify({
            peran: cpptPeran,
            soapS,
            soapO,
            soapA,
            soapP,
            vitalsSummary: soapO,
            catatan: soapS || soapA,
            instruksi: soapP,
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setSoapS('');
      setSoapO('');
      setSoapA('');
      setSoapP('');
      setFeedback({ type: 'ok', text: 'Catatan SOAP / CPPT berhasil ditambahkan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah CPPT.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddMar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmission || !marObat.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/mar`,
        {
          method: 'POST',
          body: JSON.stringify({
            namaObat: marObat,
            dosis: marDosis,
            rute: marRute,
            jadwalSlot: marSlot,
            status: marStatus,
            catatan: marCatatan,
            potongStokApotek: marPotongStok,
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setMarObat('');
      setMarCatatan('');
      setFeedback({
        type: 'ok',
        text: `Pemberian obat (${updated.marLogs[0]?.namaObat || marObat}) tercatat di MAR.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat pemberian obat.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickScheduleMar = async (
    sched: InpatientMedicationSchedule,
    jam: string,
    status: InpatientMedicationLog['status']
  ) => {
    if (!selectedAdmission) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/mar`,
        {
          method: 'POST',
          body: JSON.stringify({
            scheduleId: sched.id,
            namaObat: sched.namaObat,
            dosis: sched.dosis,
            rute: sched.rute,
            jadwalSlot: mapHourToSlot(jam),
            status,
            catatan: `Jadwal ${jam}${sched.catatanInstruksi ? ` — ${sched.catatanInstruksi}` : ''}`,
            potongStokApotek: status === 'Diberikan',
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setFeedback({
        type: 'ok',
        text: `${sched.namaObat} jadwal ${jam} ditandai "${status}" di MAR.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat pemberian jadwal obat.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRepeatMarLog = async (log: InpatientMedicationLog) => {
    if (!selectedAdmission) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/mar`,
        {
          method: 'POST',
          body: JSON.stringify({
            scheduleId: log.scheduleId,
            namaObat: log.namaObat,
            dosis: log.dosis,
            rute: log.rute,
            jadwalSlot: log.jadwalSlot,
            status: 'Diberikan',
            catatan: 'Pemberian ulang (1-klik)',
            potongStokApotek: true,
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setFeedback({
        type: 'ok',
        text: `Pemberian ulang ${log.namaObat} (${log.dosis}) tercatat.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat pemberian ulang.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmission || !schedObat.trim()) return;
    const jamJadwal = schedHoursText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/schedules`,
        {
          method: 'POST',
          body: JSON.stringify({
            namaObat: schedObat,
            dosis: schedDosis,
            rute: schedRute,
            frekuensiLabel: schedFrekLabel,
            jamJadwal: jamJadwal.length > 0 ? jamJadwal : ['07:00'],
            catatanInstruksi: schedNote || undefined,
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setSchedObat('');
      setSchedNote('');
      setShowScheduleForm(false);
      setFeedback({
        type: 'ok',
        text: `Jadwal obat berulang (${schedObat}) ditambahkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat jadwal obat rutin.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSchedule = async (sched: InpatientMedicationSchedule) => {
    if (!selectedAdmission) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/schedules/${sched.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ aktif: !sched.aktif }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setFeedback({
        type: 'ok',
        text: `Jadwal ${sched.namaObat} ${!sched.aktif ? 'diaktifkan kembali' : 'dijeda sementara'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status jadwal.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLatestVitals = () => {
    const logs = selectedAdmission?.monitoringLogs || [];
    if (logs.length === 0) return;
    const latest = [...logs].sort(
      (a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime()
    )[0];
    if (!latest) return;
    setMonTd(latest.tekananDarah);
    setMonNadi(latest.nadi);
    setMonSuhu(latest.suhu);
    setMonSpo2(latest.spo2);
    setMonInfus(latest.cairanInfus);
    setMonDiet(latest.dietNutrisi);
    setFeedback({ type: 'ok', text: 'Nilai TTV, infus & diet terakhir disalin ke form.' });
  };

  const handleAddMonitoring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmission) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InpatientAdmission>(
        `/api/inpatient/admissions/${selectedAdmission.id}/monitoring`,
        {
          method: 'POST',
          body: JSON.stringify({
            tekananDarah: monTd,
            nadi: monNadi,
            suhu: monSuhu,
            spo2: monSpo2,
            cairanInfus: monInfus,
            intakeMl: monIntake,
            outputUrineMl: monOutput,
            dietNutrisi: monDiet,
            catatanKeperawatan: monCatatan,
          }),
        }
      );
      onInpatientUpdated(
        beds,
        admissions.map((a) => (a.id === updated.id ? updated : a))
      );
      setMonCatatan('');
      setFeedback({ type: 'ok', text: 'Lembar observasi TTV, infus & cairan tersimpan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pemantauan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDischarge = async () => {
    if (!dischargeConfirm) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        admission: InpatientAdmission;
        beds: InpatientBed[];
        invoice: BillingInvoice;
      }>(`/api/inpatient/admissions/${dischargeConfirm.id}/discharge`, {
        method: 'POST',
        body: JSON.stringify({ resumePulang: dischargeResume }),
      });
      onInpatientUpdated(
        res.beds,
        admissions.map((a) => (a.id === res.admission.id ? res.admission : a))
      );
      onInvoiceGenerated(res.invoice);
      setDischargeConfirm(null);
      setFeedback({
        type: 'ok',
        text: `${res.admission.patientName} dipulangkan. Tagihan kamar (${res.invoice.noKwitansi}) otomatis dibuat di Kasir.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memulangkan pasien.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBedReady = async (bedId: string) => {
    setFeedback(null);
    try {
      const updatedBed = await apiFetch<InpatientBed>(`/api/inpatient/beds/${bedId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'tersedia' }),
      });
      onInpatientUpdated(
        beds.map((b) => (b.id === updatedBed.id ? updatedBed : b)),
        admissions
      );
      setFeedback({
        type: 'ok',
        text: `${updatedBed.namaKamar} kini berstatus Tersedia untuk pasien baru.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status kamar.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Kamar & Rawat Inap */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tempat Tidur Tersedia</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {availableBeds.length} / {beds.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pasien Sedang Dirawat</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {activeAdmissionsCount}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sterilisasi / Pembersihan</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {cleaningBedsCount}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Admisi Rawat Inap</div>
            <div className="text-[11px] text-slate-500 mt-1">Masuk bangsal baru</div>
          </div>
          <button
            type="button"
            disabled={availableBeds.length === 0}
            onClick={() => openAdmitModal()}
            className="vista-primary-button px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Admisi
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Peta Kamar & Tempat Tidur */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BedDouble className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Peta Kamar &amp; Ketersediaan Tempat Tidur
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tarif kamar diatur di Pengaturan &amp; Modul
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {beds.map((bed) => {
            const occ = bed.currentAdmissionId
              ? admissionById.get(bed.currentAdmissionId)
              : undefined;
            return (
              <div
                key={bed.id}
                className={`p-3.5 rounded-lg border space-y-2 ${
                  bed.status === 'terisi'
                    ? 'border-teal-300 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20'
                    : bed.status === 'pembersihan'
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {bed.namaKamar}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {bed.kodeKamar} · {bed.kelas} · {formatRp(bed.tarifPerHari)}/hr
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      bed.status === 'tersedia'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : bed.status === 'terisi'
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {bed.status === 'tersedia'
                      ? 'Tersedia'
                      : bed.status === 'terisi'
                      ? 'Terisi'
                      : 'Pembersihan'}
                  </span>
                </div>

                {bed.status === 'terisi' && occ && (
                  <div className="pt-1 border-t border-teal-200/60 dark:border-teal-900 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {occ.patientName}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {occ.noRegRanap} · Hari ke-{calcDays(occ.admittedAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAdmissionId(occ.id);
                        setDetailTab('soap_cppt');
                      }}
                      className="vista-aero-button px-2 py-1 rounded text-[11px] font-medium text-slate-800 dark:text-slate-100 shrink-0 cursor-pointer"
                    >
                      Rekam Ranap
                    </button>
                  </div>
                )}

                {bed.status === 'tersedia' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => openAdmitModal(bed.id)}
                      className="vista-aero-button w-full py-1.5 rounded text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      + Admisi ke {bed.kodeKamar}
                    </button>
                  </div>
                )}

                {bed.status === 'pembersihan' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => void handleBedReady(bed.id)}
                      className="vista-aero-button w-full py-1.5 rounded text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Tandai Siap Pakai
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Daftar Pasien Rawat Inap + Workspace SOAP/CPPT/MAR/Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Daftar Rawat Inap
            </h3>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'dirawat' | 'pulang' | 'semua')}
              className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="dirawat">Sedang Dirawat</option>
              <option value="pulang">Sudah Pulang</option>
              <option value="semua">Semua</option>
            </select>
          </div>

          <div className="space-y-2">
            {filteredAdmissions.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Belum ada data pada filter ini.
              </div>
            ) : (
              filteredAdmissions.map((adm) => {
                const active = selectedAdmission?.id === adm.id;
                return (
                  <button
                    key={adm.id}
                    type="button"
                    onClick={() => setSelectedAdmissionId(adm.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 dark:border-teal-500'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                      <span className="truncate">{adm.patientName}</span>
                      <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                        {adm.namaKamar}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      {adm.noRegRanap} · {adm.noRm} · {adm.status === 'dirawat' ? 'Dirawat' : 'Pulang'}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          {!selectedAdmission ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Pilih pasien rawat inap untuk melihat SOAP, CPPT, Daftar Pemberian Obat, dan pemantauan.
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-base font-display font-bold text-slate-900 dark:text-white">
                    {selectedAdmission.patientName}{' '}
                    <span className="text-xs font-mono font-normal text-slate-500">
                      ({selectedAdmission.noRm} · {selectedAdmission.noRegRanap})
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Kamar <strong>{selectedAdmission.namaKamar}</strong> · DPJP:{' '}
                    {selectedAdmission.dokterDpjp} · Masuk:{' '}
                    <span className="font-mono">
                      {new Date(selectedAdmission.admittedAt).toLocaleDateString('id-ID')}
                    </span>{' '}
                    ({calcDays(selectedAdmission.admittedAt, selectedAdmission.dischargedAt)} hari)
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 mt-1">
                    Diagnosis Masuk: <strong>{selectedAdmission.diagnosisMasuk}</strong>
                  </div>
                </div>

                {selectedAdmission.status === 'dirawat' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDischargeResume(
                        'Keadaan umum baik saat pulang, lanjutkan terapi oral sesuai resep, kontrol poli 3 hari lagi.'
                      );
                      setDischargeConfirm(selectedAdmission);
                    }}
                    className="vista-primary-button px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Pulangkan &amp; Tagih Kasir
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    Sudah Dipulangkan
                  </span>
                )}
              </div>

              {/* Sub-Tab Navigasi Rekam Rawat Inap */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
                {[
                  {
                    id: 'soap_cppt' as const,
                    label: `SOAP & CPPT (${selectedAdmission.cpptNotes.length})`,
                    icon: ClipboardPlus,
                  },
                  {
                    id: 'mar' as const,
                    label: `Pemberian Obat / MAR (${selectedAdmission.marLogs?.length || 0})`,
                    icon: Pill,
                  },
                  {
                    id: 'monitoring' as const,
                    label: `TTV, Infus & Cairan (${selectedAdmission.monitoringLogs?.length || 0})`,
                    icon: Activity,
                  },
                  {
                    id: 'resume' as const,
                    label: 'Ringkasan & Resume',
                    icon: FileText,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDetailTab(tab.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        detailTab === tab.id
                          ? 'vista-primary-button'
                          : 'vista-aero-button text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: SOAP & CPPT */}
              {detailTab === 'soap_cppt' && (
                <div className="space-y-4">
                  {selectedAdmission.status === 'dirawat' && (
                    <form
                      onSubmit={handleAddCppt}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <ClipboardPlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          Entri SOAP &amp; CPPT Terintegrasi
                        </span>
                        <select
                          value={cpptPeran}
                          onChange={(e) => setCpptPeran(e.target.value)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        >
                          <option value="Dokter DPJP">Dokter DPJP</option>
                          <option value="Perawat Jaga">Perawat Jaga</option>
                          <option value="Bidan">Bidan</option>
                          <option value="Apoteker Klinis">Apoteker Klinis</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                            S — Subjektif (Keluhan Pasien)
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Keluhan pasien hari ini, nyeri, mual, nafsu makan..."
                            value={soapS}
                            onChange={(e) => setSoapS(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                            O — Objektif (TTV &amp; Pemeriksaan Fisik)
                          </label>
                          <textarea
                            rows={2}
                            placeholder="TD 120/80 mmHg · N 82 · S 36.7°C · GCS 15 · abdomen supel..."
                            value={soapO}
                            onChange={(e) => setSoapO(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                            A — Asesmen / Diagnosis Perkembangan
                          </label>
                          <input
                            type="text"
                            placeholder="Diagnosis kerja / evaluasi klinis..."
                            value={soapA}
                            onChange={(e) => setSoapA(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                            P — Plan / Instruksi Terapi &amp; Tindakan
                          </label>
                          <input
                            type="text"
                            placeholder="Rencana terapi, pemeriksaan lab ulang, cairan..."
                            value={soapP}
                            onChange={(e) => setSoapP(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving}
                          className="vista-primary-button px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {saving ? 'Menyimpan...' : 'Simpan SOAP / CPPT'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-2.5">
                    {selectedAdmission.cpptNotes.map((note) => (
                      <div
                        key={note.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-1">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {note.petugas} ·{' '}
                            <span className="text-teal-700 dark:text-teal-400">{note.peran}</span>
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {new Date(note.waktu).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        {(note.soapS || note.soapO || note.soapA || note.soapP) ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {note.soapS && (
                              <div>
                                <span className="font-bold text-slate-700 dark:text-slate-300">S:</span>{' '}
                                <span className="text-slate-800 dark:text-slate-200">{note.soapS}</span>
                              </div>
                            )}
                            {note.soapO && (
                              <div>
                                <span className="font-bold text-slate-700 dark:text-slate-300">O:</span>{' '}
                                <span className="font-mono text-teal-700 dark:text-teal-400">{note.soapO}</span>
                              </div>
                            )}
                            {note.soapA && (
                              <div>
                                <span className="font-bold text-slate-700 dark:text-slate-300">A:</span>{' '}
                                <span className="text-slate-800 dark:text-slate-200">{note.soapA}</span>
                              </div>
                            )}
                            {note.soapP && (
                              <div>
                                <span className="font-bold text-slate-700 dark:text-slate-300">P:</span>{' '}
                                <span className="text-slate-700 dark:text-slate-300">{note.soapP}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            {note.vitalsSummary && (
                              <div className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                                {note.vitalsSummary}
                              </div>
                            )}
                            <div className="text-slate-800 dark:text-slate-200">{note.catatan}</div>
                            {note.instruksi && (
                              <div className="text-slate-600 dark:text-slate-400">
                                Instruksi: {note.instruksi}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 2: DAFTAR PEMBERIAN OBAT (MAR) */}
              {detailTab === 'mar' && (
                <div className="space-y-4">
                  {/* Jadwal Obat Terjadwal & Berulang */}
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <CalendarClock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                          Jadwal Pemberian Obat Berulang &amp; Terjadwal Hari Ini
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Klik jam jadwal untuk mencatat pemberian obat rutin otomatis tanpa ketik ulang.
                        </div>
                      </div>
                      {selectedAdmission.status === 'dirawat' && (
                        <button
                          type="button"
                          onClick={() => setShowScheduleForm((v) => !v)}
                          className="vista-aero-button px-2.5 py-1.5 rounded-md font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {showScheduleForm ? 'Tutup Form Jadwal' : 'Buat Jadwal Rutin'}
                        </button>
                      )}
                    </div>

                    {showScheduleForm && selectedAdmission.status === 'dirawat' && (
                      <form
                        onSubmit={handleCreateSchedule}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label className="block font-medium mb-0.5">Nama Obat Rutin</label>
                            <input
                              type="text"
                              required
                              list="inpatient-pharmacy-drugs"
                              placeholder="Misal: Ceftriaxone 1 g Inj / Paracetamol 500 mg"
                              value={schedObat}
                              onChange={(e) => setSchedObat(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block font-medium mb-0.5">Dosis</label>
                            <input
                              type="text"
                              required
                              value={schedDosis}
                              onChange={(e) => setSchedDosis(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">Preset Frekuensi:</span>
                          {FREQ_PRESETS.map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => {
                                setSchedFrekLabel(p.frek);
                                setSchedHoursText(p.hours.join(', '));
                              }}
                              className="vista-aero-button px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block font-medium mb-0.5">Rute</label>
                            <select
                              value={schedRute}
                              onChange={(e) =>
                                setSchedRute(e.target.value as InpatientMedicationSchedule['rute'])
                              }
                              className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              {[
                                'Oral (PO)',
                                'Intravena (IV)',
                                'Intramuskular (IM)',
                                'Subkutan (SC)',
                                'Topikal / Inhalasi',
                              ].map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block font-medium mb-0.5">Label Frekuensi</label>
                            <input
                              type="text"
                              value={schedFrekLabel}
                              onChange={(e) => setSchedFrekLabel(e.target.value)}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block font-medium mb-0.5">Jam Jadwal (koma)</label>
                            <input
                              type="text"
                              value={schedHoursText}
                              onChange={(e) => setSchedHoursText(e.target.value)}
                              placeholder="06:00, 14:00, 22:00"
                              className="w-full px-2 py-1.5 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block font-medium mb-0.5">Instruksi</label>
                            <input
                              type="text"
                              placeholder="Sesudah makan..."
                              value={schedNote}
                              onChange={(e) => setSchedNote(e.target.value)}
                              className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={saving}
                            className="vista-primary-button px-3.5 py-1.5 rounded font-semibold cursor-pointer disabled:opacity-60"
                          >
                            Simpan Jadwal Rutin
                          </button>
                        </div>
                      </form>
                    )}

                    {(selectedAdmission.medicationSchedules || []).length === 0 ? (
                      <div className="py-4 text-center text-slate-500 dark:text-slate-400">
                        Belum ada jadwal obat rutin. Klik &ldquo;Buat Jadwal Rutin&rdquo; untuk terapi berulang.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(selectedAdmission.medicationSchedules || []).map((sched) => {
                          const todayLogsForSched = (selectedAdmission.marLogs || []).filter(
                            (l) =>
                              l.waktuPemberian.startsWith(todayIso) &&
                              (l.scheduleId === sched.id ||
                                l.namaObat.toLowerCase() === sched.namaObat.toLowerCase())
                          );

                          return (
                            <div
                              key={sched.id}
                              className={`p-3 rounded-lg border space-y-2 ${
                                sched.aktif
                                  ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35'
                                  : 'border-slate-200/70 dark:border-slate-800/60 opacity-65'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {sched.namaObat}
                                  </span>{' '}
                                  <span className="font-mono text-teal-700 dark:text-teal-400">
                                    {sched.dosis} · {sched.rute}
                                  </span>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {sched.frekuensiLabel}
                                    {sched.catatanInstruksi ? ` · ${sched.catatanInstruksi}` : ''}
                                  </div>
                                </div>

                                {selectedAdmission.status === 'dirawat' && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleToggleSchedule(sched)}
                                    className="vista-aero-button px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                                  >
                                    {sched.aktif ? (
                                      <>
                                        <PauseCircle className="w-3 h-3 text-amber-600" />
                                        Jeda
                                      </>
                                    ) : (
                                      <>
                                        <PlayCircle className="w-3 h-3 text-emerald-600" />
                                        Aktifkan
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-2">
                                {sched.jamJadwal.map((jam) => {
                                  const matchedLog = todayLogsForSched.find(
                                    (l) =>
                                      (l.catatan || '').includes(jam) ||
                                      l.jadwalSlot === mapHourToSlot(jam)
                                  );
                                  return (
                                    <div
                                      key={jam}
                                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    >
                                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                                        {jam}
                                      </span>
                                      {matchedLog ? (
                                        <span
                                          className={`text-[11px] font-semibold flex items-center gap-1 ${
                                            matchedLog.status === 'Diberikan'
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : 'text-amber-700 dark:text-amber-400'
                                          }`}
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          {matchedLog.status} (
                                          {new Date(matchedLog.waktuPemberian).toLocaleTimeString(
                                            'id-ID',
                                            { hour: '2-digit', minute: '2-digit' }
                                          )}
                                          )
                                        </span>
                                      ) : selectedAdmission.status === 'dirawat' && sched.aktif ? (
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() =>
                                              void handleQuickScheduleMar(sched, jam, 'Diberikan')
                                            }
                                            className="vista-primary-button px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                          >
                                            Berikan
                                          </button>
                                          <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() =>
                                              void handleQuickScheduleMar(sched, jam, 'Ditunda')
                                            }
                                            className="vista-aero-button px-1.5 py-0.5 rounded text-[11px] text-amber-700 dark:text-amber-300 cursor-pointer disabled:opacity-60"
                                          >
                                            Tunda
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-[11px] text-slate-400">Menunggu</span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {selectedAdmission.status === 'dirawat' && (
                    <form
                      onSubmit={handleAddMar}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs"
                    >
                      <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Pill className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        Catat Pemberian Obat Tambahan / Ekstra (MAR)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block font-medium mb-1">Nama Obat (atau pilih stok Apotek)</label>
                          <input
                            type="text"
                            required
                            list="inpatient-pharmacy-drugs"
                            placeholder="Ketik atau pilih obat..."
                            value={marObat}
                            onChange={(e) => setMarObat(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                          <datalist id="inpatient-pharmacy-drugs">
                            {inventory.map((inv) => (
                              <option key={inv.id} value={inv.namaObat} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Dosis</label>
                          <input
                            type="text"
                            required
                            value={marDosis}
                            onChange={(e) => setMarDosis(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Rute Pemberian</label>
                          <select
                            value={marRute}
                            onChange={(e) =>
                              setMarRute(e.target.value as InpatientMedicationLog['rute'])
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          >
                            {[
                              'Oral (PO)',
                              'Intravena (IV)',
                              'Intramuskular (IM)',
                              'Subkutan (SC)',
                              'Topikal / Inhalasi',
                            ].map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                        <div>
                          <label className="block font-medium mb-1">Jadwal Pemberian</label>
                          <select
                            value={marSlot}
                            onChange={(e) =>
                              setMarSlot(e.target.value as InpatientMedicationLog['jadwalSlot'])
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          >
                            {[
                              'Pagi (06-11)',
                              'Siang (12-17)',
                              'Sore/Malam (18-23)',
                              'Dini Hari (00-05)',
                            ].map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Status</label>
                          <select
                            value={marStatus}
                            onChange={(e) =>
                              setMarStatus(e.target.value as InpatientMedicationLog['status'])
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          >
                            <option value="Diberikan">Diberikan</option>
                            <option value="Ditunda">Ditunda</option>
                            <option value="Menolak">Pasien Menolak</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium mb-1">Catatan (opsional)</label>
                          <input
                            type="text"
                            placeholder="Reaksi alergi (-), keluhan setelah minum obat..."
                            value={marCatatan}
                            onChange={(e) => setMarCatatan(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={marPotongStok}
                            onChange={(e) => setMarPotongStok(e.target.checked)}
                          />
                          Potong stok Apotek Klinik otomatis (-1 unit bila cocok)
                        </label>
                        <button
                          type="submit"
                          disabled={saving}
                          className="vista-primary-button px-4 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {saving ? 'Menyimpan...' : 'Catat Pemberian Obat'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                          <th className="py-2 px-3">Waktu &amp; Jadwal</th>
                          <th className="py-2 px-3">Nama Obat &amp; Dosis</th>
                          <th className="py-2 px-3">Rute</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Petugas &amp; Catatan</th>
                          {selectedAdmission.status === 'dirawat' && (
                            <th className="py-2 px-3 text-right">Ulangi</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(selectedAdmission.marLogs || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-slate-500">
                              Belum ada catatan pemberian obat (MAR).
                            </td>
                          </tr>
                        ) : (
                          (selectedAdmission.marLogs || []).map((log) => (
                            <tr key={log.id}>
                              <td className="py-2 px-3 font-mono">
                                <div>
                                  {new Date(log.waktuPemberian).toLocaleString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                                <div className="text-[11px] text-slate-500">{log.jadwalSlot}</div>
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {log.namaObat}
                                </div>
                                <div className="font-mono text-slate-500">{log.dosis}</div>
                              </td>
                              <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                {log.rute}
                              </td>
                              <td className="py-2 px-3 font-semibold">
                                <span
                                  className={
                                    log.status === 'Diberikan'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }
                                >
                                  {log.status}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                <div className="font-medium">{log.pemberi}</div>
                                {log.catatan && (
                                  <div className="text-[11px] text-slate-500">{log.catatan}</div>
                                )}
                              </td>
                              {selectedAdmission.status === 'dirawat' && (
                                <td className="py-2 px-3 text-right">
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleRepeatMarLog(log)}
                                    className="vista-aero-button px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    Berikan Ulang
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: TTV, INFUS, CAIRAN & DIET */}
              {detailTab === 'monitoring' && (
                <div className="space-y-4">
                  {/* Ringkasan & Grafik Perkembangan TTV */}
                  {showTtvChart && ttvChartSeries.length > 0 && (() => {
                    const first = ttvChartSeries[0];
                    const latest = ttvChartSeries[ttvChartSeries.length - 1];
                    const sysAlert = enableTtvAlert && latest.systolic >= ttvAlertSys;
                    const tempAlert = enableTtvAlert && latest.suhu >= ttvAlertTemp;
                    const spo2Alert = enableTtvAlert && latest.spo2 < 95;

                    const W = 640;
                    const H = 220;
                    const padL = 42;
                    const padR = 24;
                    const padT = 20;
                    const padB = 34;
                    const plotW = W - padL - padR;
                    const plotH = H - padT - padB;
                    const n = ttvChartSeries.length;
                    const xAt = (idx: number) =>
                      n === 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;

                    const yBp = (v: number) =>
                      padT + plotH - ((Math.max(40, Math.min(200, v)) - 40) / 160) * plotH;
                    const yHr = (v: number) =>
                      padT + plotH - ((Math.max(40, Math.min(160, v)) - 40) / 120) * plotH;
                    const yTemp = (v: number) =>
                      padT + plotH - ((Math.max(35, Math.min(41, v)) - 35) / 6) * plotH;
                    const ySpo2 = (v: number) =>
                      padT + plotH - ((Math.max(85, Math.min(100, v)) - 85) / 15) * plotH;
                    const yAll = (v: number) =>
                      padT + plotH - ((Math.max(30, Math.min(190, v)) - 30) / 160) * plotH;

                    const makePath = (pts: Array<{ x: number; y: number }>) =>
                      pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

                    const sysPts = ttvChartSeries.map((pt, i) => ({
                      x: xAt(i),
                      y: ttvMetric === 'all' ? yAll(pt.systolic) : yBp(pt.systolic),
                      val: pt.systolic,
                    }));
                    const diaPts = ttvChartSeries.map((pt, i) => ({
                      x: xAt(i),
                      y: ttvMetric === 'all' ? yAll(pt.diastolic) : yBp(pt.diastolic),
                      val: pt.diastolic,
                    }));
                    const hrPts = ttvChartSeries.map((pt, i) => ({
                      x: xAt(i),
                      y: ttvMetric === 'all' ? yAll(pt.nadi) : yHr(pt.nadi),
                      val: pt.nadi,
                    }));
                    const spo2Pts = ttvChartSeries.map((pt, i) => ({
                      x: xAt(i),
                      y: ttvMetric === 'all' ? yAll(pt.spo2) : ySpo2(pt.spo2),
                      val: pt.spo2,
                    }));
                    const tempPts = ttvChartSeries.map((pt, i) => ({
                      x: xAt(i),
                      y:
                        ttvMetric === 'all'
                          ? yAll(30 + (pt.suhu - 35) * 18)
                          : yTemp(pt.suhu),
                      val: pt.suhu,
                    }));

                    return (
                      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <LineChart className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                            Grafik Perkembangan TTV Pasien ({ttvChartSeries.length} Observasi)
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {[
                              { id: 'all' as const, label: 'Semua TTV' },
                              { id: 'bp' as const, label: 'TD Sistol/Diastol' },
                              { id: 'hr' as const, label: 'Nadi' },
                              { id: 'temp' as const, label: 'Suhu' },
                              { id: 'spo2' as const, label: 'SpO2' },
                            ].map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setTtvMetric(m.id)}
                                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                                  ttvMetric === m.id
                                    ? 'vista-primary-button font-semibold'
                                    : 'vista-aero-button text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Delta Summary Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div
                            className={`p-2 rounded border ${
                              sysAlert
                                ? 'border-red-400 bg-red-50/80 dark:bg-red-950/35'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                            }`}
                          >
                            <div className="text-[11px] text-slate-500 flex items-center justify-between">
                              <span>TD Terakhir</span>
                              {sysAlert && <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                            </div>
                            <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {latest.tekananDarah} mmHg
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              Δ {latest.systolic - first.systolic >= 0 ? '+' : ''}
                              {latest.systolic - first.systolic} mmHg
                            </div>
                          </div>

                          <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                            <div className="text-[11px] text-slate-500">Nadi Terakhir</div>
                            <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {latest.nadi} x/mnt
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              Δ {latest.nadi - first.nadi >= 0 ? '+' : ''}
                              {latest.nadi - first.nadi} x/mnt
                            </div>
                          </div>

                          <div
                            className={`p-2 rounded border ${
                              tempAlert
                                ? 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/35'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                            }`}
                          >
                            <div className="text-[11px] text-slate-500 flex items-center justify-between">
                              <span>Suhu Terakhir</span>
                              {tempAlert && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                            </div>
                            <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {latest.suhu.toFixed(1)} °C
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              Δ {(latest.suhu - first.suhu) >= 0 ? '+' : ''}
                              {(latest.suhu - first.suhu).toFixed(1)} °C
                            </div>
                          </div>

                          <div
                            className={`p-2 rounded border ${
                              spo2Alert
                                ? 'border-red-400 bg-red-50/80 dark:bg-red-950/35'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                            }`}
                          >
                            <div className="text-[11px] text-slate-500 flex items-center justify-between">
                              <span>SpO2 Terakhir</span>
                              {spo2Alert && <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                            </div>
                            <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {latest.spo2} %
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              Δ {latest.spo2 - first.spo2 >= 0 ? '+' : ''}
                              {latest.spo2 - first.spo2} %
                            </div>
                          </div>
                        </div>

                        {/* Interactive Multi-Metric SVG Chart */}
                        <div className="w-full overflow-x-auto">
                          <svg
                            viewBox={`0 0 ${W} ${H}`}
                            className="w-full min-w-[460px] h-52 select-none"
                            role="img"
                            aria-label="Grafik Perkembangan Tanda-Tanda Vital Pasien"
                          >
                            {/* Horizontal Grid Lines */}
                            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                              const y = padT + t * plotH;
                              return (
                                <line
                                  key={t}
                                  x1={padL}
                                  y1={y}
                                  x2={W - padR}
                                  y2={y}
                                  stroke="currentColor"
                                  className="text-slate-200 dark:text-slate-800"
                                  strokeWidth="1"
                                />
                              );
                            })}

                            {/* Reference Threshold Dashed Lines */}
                            {(ttvMetric === 'all' || ttvMetric === 'bp') && (
                              <line
                                x1={padL}
                                y1={ttvMetric === 'all' ? yAll(ttvAlertSys) : yBp(ttvAlertSys)}
                                x2={W - padR}
                                y2={ttvMetric === 'all' ? yAll(ttvAlertSys) : yBp(ttvAlertSys)}
                                stroke="#ef4444"
                                strokeDasharray="4 4"
                                strokeWidth="1"
                                opacity="0.7"
                              />
                            )}
                            {ttvMetric === 'temp' && (
                              <line
                                x1={padL}
                                y1={yTemp(ttvAlertTemp)}
                                x2={W - padR}
                                y2={yTemp(ttvAlertTemp)}
                                stroke="#d97706"
                                strokeDasharray="4 4"
                                strokeWidth="1"
                                opacity="0.8"
                              />
                            )}
                            {ttvMetric === 'spo2' && (
                              <line
                                x1={padL}
                                y1={ySpo2(95)}
                                x2={W - padR}
                                y2={ySpo2(95)}
                                stroke="#0284c7"
                                strokeDasharray="4 4"
                                strokeWidth="1"
                                opacity="0.8"
                              />
                            )}

                            {/* TD Sistol & Diastol */}
                            {(ttvMetric === 'all' || ttvMetric === 'bp') && (
                              <>
                                <path
                                  d={makePath(sysPts)}
                                  fill="none"
                                  stroke="#0f766e"
                                  strokeWidth="2.5"
                                />
                                <path
                                  d={makePath(diaPts)}
                                  fill="none"
                                  stroke="#14b8a6"
                                  strokeWidth="2"
                                  strokeDasharray="3 2"
                                />
                                {sysPts.map((p, i) => (
                                  <g key={`sys-${i}`}>
                                    <circle cx={p.x} cy={p.y} r="3.5" fill="#0f766e" />
                                    <text
                                      x={p.x}
                                      y={p.y - 7}
                                      textAnchor="middle"
                                      className="fill-slate-800 dark:fill-slate-100 text-[9px] font-mono font-semibold"
                                    >
                                      {p.val}/{diaPts[i].val}
                                    </text>
                                  </g>
                                ))}
                              </>
                            )}

                            {/* Nadi */}
                            {(ttvMetric === 'all' || ttvMetric === 'hr') && (
                              <>
                                <path
                                  d={makePath(hrPts)}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth="2.2"
                                />
                                {hrPts.map((p, i) => (
                                  <g key={`hr-${i}`}>
                                    <circle cx={p.x} cy={p.y} r="3.5" fill="#2563eb" />
                                    {ttvMetric === 'hr' && (
                                      <text
                                        x={p.x}
                                        y={p.y - 7}
                                        textAnchor="middle"
                                        className="fill-blue-700 dark:fill-blue-300 text-[9px] font-mono font-semibold"
                                      >
                                        {p.val}
                                      </text>
                                    )}
                                  </g>
                                ))}
                              </>
                            )}

                            {/* SpO2 */}
                            {(ttvMetric === 'all' || ttvMetric === 'spo2') && (
                              <>
                                <path
                                  d={makePath(spo2Pts)}
                                  fill="none"
                                  stroke="#7c3aed"
                                  strokeWidth="2.2"
                                />
                                {spo2Pts.map((p, i) => (
                                  <g key={`spo2-${i}`}>
                                    <circle cx={p.x} cy={p.y} r="3.5" fill="#7c3aed" />
                                    {ttvMetric === 'spo2' && (
                                      <text
                                        x={p.x}
                                        y={p.y - 7}
                                        textAnchor="middle"
                                        className="fill-violet-700 dark:fill-violet-300 text-[9px] font-mono font-semibold"
                                      >
                                        {p.val}%
                                      </text>
                                    )}
                                  </g>
                                ))}
                              </>
                            )}

                            {/* Suhu */}
                            {(ttvMetric === 'all' || ttvMetric === 'temp') && (
                              <>
                                <path
                                  d={makePath(tempPts)}
                                  fill="none"
                                  stroke="#d97706"
                                  strokeWidth="2.2"
                                />
                                {tempPts.map((p, i) => (
                                  <g key={`temp-${i}`}>
                                    <circle cx={p.x} cy={p.y} r="3.5" fill="#d97706" />
                                    {ttvMetric === 'temp' && (
                                      <text
                                        x={p.x}
                                        y={p.y - 7}
                                        textAnchor="middle"
                                        className="fill-amber-700 dark:fill-amber-300 text-[9px] font-mono font-semibold"
                                      >
                                        {p.val.toFixed(1)}°
                                      </text>
                                    )}
                                  </g>
                                ))}
                              </>
                            )}

                            {/* X-Axis Time Labels */}
                            {ttvChartSeries.map((pt, i) => (
                              <text
                                key={`x-${pt.id}`}
                                x={xAt(i)}
                                y={H - 12}
                                textAnchor="middle"
                                className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                              >
                                {pt.shortDate} {pt.shortTime}
                              </text>
                            ))}
                          </svg>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 inline-block" />
                            TD Sistol/Diastol (mmHg)
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                            Nadi (x/mnt)
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                            Suhu (°C)
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-violet-600 inline-block" />
                            SpO2 (%)
                          </span>
                          <span className="text-slate-400 ml-auto font-mono">
                            Batas waspada: TD &ge;{ttvAlertSys} · Suhu &ge;{ttvAlertTemp}°C
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                      <div className="text-slate-500">Total Intake Cairan</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {fluidTotals.totalIntake} mL
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                      <div className="text-slate-500">Total Output Urine</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {fluidTotals.totalOutput} mL
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                      <div className="text-slate-500">Balance Cairan</div>
                      <div className="font-mono font-bold text-teal-700 dark:text-teal-400">
                        {fluidTotals.balance >= 0 ? `+${fluidTotals.balance}` : fluidTotals.balance} mL
                      </div>
                    </div>
                  </div>

                  {selectedAdmission.status === 'dirawat' && (
                    <form
                      onSubmit={handleAddMonitoring}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          Observasi TTV, Cairan Infus, Intake/Output &amp; Diet
                        </div>
                        {(selectedAdmission.monitoringLogs || []).length > 0 && (
                          <button
                            type="button"
                            onClick={handleCopyLatestVitals}
                            className="vista-aero-button px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            Salin TTV Terakhir
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[11px] mb-0.5">TD (mmHg)</label>
                          <input
                            type="text"
                            value={monTd}
                            onChange={(e) => setMonTd(e.target.value)}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">Nadi (/mnt)</label>
                          <input
                            type="number"
                            value={monNadi}
                            onChange={(e) => setMonNadi(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">Suhu (°C)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={monSuhu}
                            onChange={(e) => setMonSuhu(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">SpO2 (%)</label>
                          <input
                            type="number"
                            value={monSpo2}
                            onChange={(e) => setMonSpo2(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[11px] mb-0.5">Cairan Infus</label>
                          <input
                            type="text"
                            value={monInfus}
                            onChange={(e) => setMonInfus(e.target.value)}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">Intake Cairan (mL)</label>
                          <input
                            type="number"
                            min={0}
                            value={monIntake}
                            onChange={(e) => setMonIntake(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">Output Urine (mL)</label>
                          <input
                            type="number"
                            min={0}
                            value={monOutput}
                            onChange={(e) => setMonOutput(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] mb-0.5">Diet / Nutrisi</label>
                          <input
                            type="text"
                            value={monDiet}
                            onChange={(e) => setMonDiet(e.target.value)}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          placeholder="Catatan keperawatan (infus lancar, mobilisasi, BAB/BAK)..."
                          value={monCatatan}
                          onChange={(e) => setMonCatatan(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <button
                          type="submit"
                          disabled={saving}
                          className="vista-primary-button px-4 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {saving ? 'Menyimpan...' : 'Simpan Observasi'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                          <th className="py-2 px-3">Waktu &amp; Petugas</th>
                          <th className="py-2 px-3">TTV</th>
                          <th className="py-2 px-3">Infus &amp; Diet</th>
                          <th className="py-2 px-3 text-right">Intake / Output</th>
                          <th className="py-2 px-3">Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(selectedAdmission.monitoringLogs || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-500">
                              Belum ada lembar observasi TTV &amp; cairan.
                            </td>
                          </tr>
                        ) : (
                          (selectedAdmission.monitoringLogs || []).map((mon) => (
                            <tr key={mon.id}>
                              <td className="py-2 px-3">
                                <div className="font-mono">
                                  {new Date(mon.waktu).toLocaleString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                                <div className="text-[11px] text-slate-500">{mon.petugas}</div>
                              </td>
                              <td className="py-2 px-3 font-mono">
                                TD {mon.tekananDarah} · N {mon.nadi} · S {mon.suhu}°C · SpO2 {mon.spo2}%
                              </td>
                              <td className="py-2 px-3">
                                <div>{mon.cairanInfus}</div>
                                <div className="text-[11px] text-slate-500">{mon.dietNutrisi}</div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono">
                                +{mon.intakeMl} / -{mon.outputUrineMl} mL
                              </td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                {mon.catatanKeperawatan || '-'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: RINGKASAN & RESUME PULANG */}
              {detailTab === 'resume' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500">Lama Rawat</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                        {calcDays(selectedAdmission.admittedAt, selectedAdmission.dischargedAt)} Hari
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500">Estimasi Biaya Kamar</div>
                      <div className="font-mono font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                        {formatRp(
                          calcDays(selectedAdmission.admittedAt, selectedAdmission.dischargedAt) *
                            selectedAdmission.tarifPerHari
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500">Catatan SOAP/CPPT</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedAdmission.cpptNotes.length} entri
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500">Pemberian Obat (MAR)</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedAdmission.marLogs?.length || 0} kali
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Resume Medis &amp; Instruksi Pulang
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      {selectedAdmission.resumePulang
                        ? selectedAdmission.resumePulang
                        : 'Pasien masih menjalani perawatan di bangsal. Resume pulang akan diisi saat tombol "Pulangkan & Tagih Kasir" ditekan.'}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal Admisi Pasien */}
      {showAdmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Admisi Pasien Rawat Inap
              </span>
              <button
                type="button"
                onClick={() => setShowAdmitModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdmit} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pasien
                  </label>
                  <select
                    value={admitPatientId}
                    onChange={(e) => setAdmitPatientId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.noRm} — {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih Kamar Tersedia
                  </label>
                  <select
                    value={admitBedId}
                    onChange={(e) => setAdmitBedId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {availableBeds.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.namaKamar} ({b.kelas} · {formatRp(b.tarifPerHari)}/hr)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dokter DPJP
                  </label>
                  <input
                    type="text"
                    value={admitDpjp}
                    onChange={(e) => setAdmitDpjp(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanda Vital Masuk
                  </label>
                  <input
                    type="text"
                    value={admitVitals}
                    onChange={(e) => setAdmitVitals(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Diagnosis Masuk
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: A91 — Observasi Demam Berdarah Dengue"
                  value={admitDiagnosis}
                  onChange={(e) => setAdmitDiagnosis(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Awal &amp; Instruksi Perawatan
                </label>
                <textarea
                  rows={2}
                  value={admitNote}
                  onChange={(e) => setAdmitNote(e.target.value)}
                  placeholder="Keadaan umum, cairan infus, terapi awal..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={admitInstruction}
                  onChange={(e) => setAdmitInstruction(e.target.value)}
                  className="w-full mt-2 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdmitModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Admisi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Pulangkan Pasien + Resume Pulang */}
      {dischargeConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Pemulangan Pasien
              </span>
              <button
                type="button"
                onClick={() => setDischargeConfirm(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-3 text-xs">
              <p className="text-slate-700 dark:text-slate-300">
                Pasien <strong>{dischargeConfirm.patientName}</strong> ({dischargeConfirm.namaKamar}) akan dipulangkan.
                Kamar otomatis beralih ke status <strong>Pembersihan</strong> dan draf tagihan kamar
                sebesar{' '}
                <strong className="font-mono text-teal-700 dark:text-teal-400">
                  {formatRp(
                    calcDays(dischargeConfirm.admittedAt) * dischargeConfirm.tarifPerHari
                  )}
                </strong>{' '}
                ({calcDays(dischargeConfirm.admittedAt)} hari) akan masuk ke Modul Kasir.
              </p>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Resume Medis Pulang &amp; Instruksi Kontrol
                </label>
                <textarea
                  rows={3}
                  value={dischargeResume}
                  onChange={(e) => setDischargeResume(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDischargeConfirm(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDischarge()}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Memproses...' : 'Ya, Pulangkan & Buat Tagihan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
