import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  CloudUpload,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  MapPin,
  Maximize2,
  Paperclip,
  Pill,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CLINICAL_TEMPLATES,
  CLINIC_FORMULARY,
  CLINIC_POLIS,
  COMMON_ICD10,
} from '../modules/registry.ts';
import { apiFetch } from '../lib/api.ts';
import { resizeImageFileToDataUrl } from '../lib/imageUtils.ts';
import {
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import {
  getGoogleAccessToken,
  googleSignIn,
  initGoogleAuth,
  openGooglePicker,
} from '../lib/googleAuth.ts';
import { BodyRegionDiagram } from './BodyRegionDiagram.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import type {
  BodyRegionMarker,
  ClinicAccount,
  ClinicSettings,
  DriveAttachment,
  ExamPhotoAttachment,
  InventoryItem,
  MedicalRecord,
  Patient,
  PrescriptionItem,
  VitalSigns,
} from '../types/clinic.ts';

interface ExaminationWorkspaceProps {
  patients: Patient[];
  records: MedicalRecord[];
  inventory?: InventoryItem[];
  currentUser: ClinicAccount;
  settings?: ClinicSettings;
  selectedPatientId: string;
  activeQueueId?: string;
  initialPoli?: string;
  initialComplaint?: string;
  onSelectPatient: (patientId: string) => void;
  onRecordSaved: (record: MedicalRecord, completedQueueId?: string) => void;
  onRecordDeleted?: (recordId: string) => void;
}

interface UnifiedDrugSuggestion {
  drugName: string;
  dosage: string;
  unit: string;
  instructions: string;
  stock?: number;
}

function calculateAge(birthDate: string): number {
  if (!birthDate) return 0;
  const diff = Date.now() - new Date(birthDate).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25)));
}

export const ExaminationWorkspace: React.FC<ExaminationWorkspaceProps> = ({
  patients,
  records,
  inventory = [],
  currentUser,
  settings,
  selectedPatientId,
  activeQueueId,
  initialPoli,
  initialComplaint,
  onSelectPatient,
  onRecordSaved,
  onRecordDeleted,
}) => {
  const canDeleteRecord = currentUser.role === 'dokter' || currentUser.role === 'server_admin';
  const flags = settings?.featureFlags;
  const allowSoapTemplates = flags?.enableSoapTemplates !== false;
  const allowIcdSuggest = flags?.enableIcd10Suggest !== false;
  const allowDrugAuto = flags?.enableDrugAutocomplete !== false;
  const allowCopyRx = flags?.enableCopyPrescription !== false;
  const allowDrivePicker = flags?.enableGoogleDrivePicker !== false;
  const allowTtvWarning = flags?.enableTtvEarlyWarning !== false;
  const alertSystolic = settings?.uiPreferences?.ttvAlertSystolic ?? 140;
  const alertTemp = settings?.uiPreferences?.ttvAlertTemp ?? 38.0;

  const activePatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || patients[0],
    [patients, selectedPatientId]
  );

  const [historySort, setHistorySort] = useState<'newest' | 'oldest' | 'poli'>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const patientHistory = useMemo(() => {
    if (!activePatient) return [];
    const list = records.filter((r) => r.patientId === activePatient.id);
    if (historySort === 'oldest') {
      return [...list].sort((a, b) => a.visitDate.localeCompare(b.visitDate));
    }
    if (historySort === 'poli') {
      return [...list].sort(
        (a, b) => a.poli.localeCompare(b.poli) || b.visitDate.localeCompare(a.visitDate)
      );
    }
    return [...list].sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  }, [records, activePatient, historySort]);

  const [patientSearch, setPatientSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [poli, setPoli] = useState(initialPoli || currentUser.poli || CLINIC_POLIS[0]);
  const [subjective, setSubjective] = useState(initialComplaint || '');
  const [objective, setObjective] = useState('');
  const [vitals, setVitals] = useState<VitalSigns>({
    systolic: 120,
    diastolic: 80,
    heartRate: 78,
    temperature: 36.6,
    respiratoryRate: 18,
    weightKg: 62,
    heightCm: 165,
    spo2: 98,
  });

  const [icdQuery, setIcdQuery] = useState('');
  const [icd10Code, setIcd10Code] = useState('');
  const [icd10Name, setIcd10Name] = useState('');
  const [icdOpen, setIcdOpen] = useState(false);

  const [tplOpen, setTplOpen] = useState(false);
  const [activeTplLabel, setActiveTplLabel] = useState<string>('');

  const [drugQuery, setDrugQuery] = useState('');
  const [drugOpen, setDrugOpen] = useState(false);

  const [assessmentNote, setAssessmentNote] = useState('');
  const [planNote, setPlanNote] = useState('');
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [attachments, setAttachments] = useState<DriveAttachment[]>([]);
  const [examPhotos, setExamPhotos] = useState<ExamPhotoAttachment[]>([]);
  const [bodyMarkers, setBodyMarkers] = useState<BodyRegionMarker[]>([]);
  const [showBodyDiagram, setShowBodyDiagram] = useState(true);
  const [expandedHistoryVisualId, setExpandedHistoryVisualId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    title: string;
    dataUrl: string;
    notes?: string;
  } | null>(null);
  const [googleAuthed, setGoogleAuthed] = useState(() => Boolean(getGoogleAccessToken()));
  const [googleLoading, setGoogleLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tplRef = useRef<HTMLDivElement>(null);
  const icdRef = useRef<HTMLDivElement>(null);
  const drugRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      () => setGoogleAuthed(true),
      () => setGoogleAuthed(false)
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (initialComplaint) {
      setSubjective(initialComplaint);
    }
    if (initialPoli) {
      setPoli(initialPoli);
    }
  }, [initialComplaint, initialPoli, activeQueueId]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (tplRef.current && !tplRef.current.contains(target)) setTplOpen(false);
      if (icdRef.current && !icdRef.current.contains(target)) setIcdOpen(false);
      if (drugRef.current && !drugRef.current.contains(target)) setDrugOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const matchingPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.parentName || '').toLowerCase().includes(q) ||
        p.noRm.toLowerCase().includes(q) ||
        p.nik.includes(q) ||
        p.phone.includes(q)
    );
  }, [patients, patientSearch]);

  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return patientHistory;
    return patientHistory.filter(
      (r) =>
        r.icd10Code.toLowerCase().includes(q) ||
        r.icd10Name.toLowerCase().includes(q) ||
        r.subjective.toLowerCase().includes(q) ||
        r.prescriptions.some((rx) => rx.drugName.toLowerCase().includes(q))
    );
  }, [patientHistory, historyFilter]);

  const displayedHistory = useMemo(() => {
    if (showAllHistory || historyFilter.trim().length > 0) return filteredHistory;
    return filteredHistory.slice(0, 5);
  }, [filteredHistory, showAllHistory, historyFilter]);

  const latestVisitWithRx = useMemo(
    () =>
      records
        .filter((r) => r.patientId === activePatient?.id && r.prescriptions?.length > 0)
        .sort((a, b) => b.visitDate.localeCompare(a.visitDate))[0],
    [records, activePatient]
  );

  const matchingIcd = useMemo(() => {
    const q = icdQuery.trim().toLowerCase();
    if (!q) return COMMON_ICD10;
    return COMMON_ICD10.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [icdQuery]);

  const drugCatalog = useMemo<UnifiedDrugSuggestion[]>(() => {
    const byName = new Map<string, UnifiedDrugSuggestion>();
    for (const f of CLINIC_FORMULARY) {
      byName.set(f.drugName.toLowerCase(), {
        drugName: f.drugName,
        dosage: f.defaultDosage,
        unit: f.defaultUnit,
        instructions: f.defaultInstructions,
      });
    }
    for (const inv of inventory) {
      const key = inv.namaObat.toLowerCase();
      const existing = byName.get(key);
      if (existing) {
        existing.stock = inv.stok;
      } else {
        byName.set(key, {
          drugName: inv.namaObat,
          dosage: '-',
          unit: inv.satuan || 'Tablet',
          instructions: '3 x 1 sesudah makan',
          stock: inv.stok,
        });
      }
    }
    return Array.from(byName.values());
  }, [inventory]);

  const matchingDrugs = useMemo(() => {
    const q = drugQuery.trim().toLowerCase();
    if (!q) return drugCatalog.slice(0, 10);
    return drugCatalog.filter((d) => d.drugName.toLowerCase().includes(q)).slice(0, 10);
  }, [drugCatalog, drugQuery]);

  const bmiValue = useMemo(() => {
    if (!vitals.heightCm || !vitals.weightKg) return null;
    const m = vitals.heightCm / 100;
    return vitals.weightKg / (m * m);
  }, [vitals.heightCm, vitals.weightKg]);

  const handleCopyAllPrescriptions = (visit: MedicalRecord) => {
    const cloned: PrescriptionItem[] = visit.prescriptions.map((rx) => ({
      ...rx,
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    setPrescriptions((prev) => [...prev, ...cloned]);
    setCopiedId(visit.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopySinglePrescription = (rx: PrescriptionItem) => {
    setPrescriptions((prev) => [
      ...prev,
      {
        ...rx,
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
    ]);
    setCopiedId(rx.id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  const handleCopyDiagnosisNote = (visit: MedicalRecord) => {
    setIcd10Code(visit.icd10Code);
    setIcd10Name(visit.icd10Name);
    if (!subjective.trim()) {
      setSubjective(`Kontrol lanjutan (${visit.icd10Code} - ${visit.icd10Name}).`);
    }
    if (!planNote.trim() && visit.planNote) {
      setPlanNote(visit.planNote);
    }
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = CLINICAL_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setSubjective(tpl.subjective);
    setObjective(tpl.objective);
    setIcd10Code(tpl.icd10Code);
    setIcd10Name(tpl.icd10Name);
    setPlanNote(tpl.planNote);
    setActiveTplLabel(tpl.label);
    setTplOpen(false);
  };

  const handlePickDrugSuggestion = (item: UnifiedDrugSuggestion) => {
    setPrescriptions((prev) => [
      ...prev,
      {
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        drugName: item.drugName,
        dosage: item.dosage,
        quantity: 10,
        unit: item.unit,
        instructions: item.instructions,
      },
    ]);
    setDrugQuery('');
    setDrugOpen(false);
  };

  const handleAddEmptyDrug = () => {
    setPrescriptions((prev) => [
      ...prev,
      {
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        drugName: drugQuery.trim(),
        dosage: '',
        quantity: 10,
        unit: 'Tablet',
        instructions: '3 x 1 sesudah makan',
      },
    ]);
    setDrugQuery('');
    setDrugOpen(false);
  };

  const updateRx = (id: string, patch: Partial<PrescriptionItem>) => {
    setPrescriptions((prev) =>
      prev.map((rx) => (rx.id === id ? { ...rx, ...patch } : rx))
    );
  };

  const removeRx = (id: string) => {
    setPrescriptions((prev) => prev.filter((rx) => rx.id !== id));
  };

  const handleGoogleConnect = async () => {
    setGoogleLoading(true);
    setFeedback(null);
    try {
      await googleSignIn();
      setGoogleAuthed(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal masuk ke akun Google Drive.',
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAttachFromPicker = async () => {
    setFeedback(null);
    try {
      const picked = await openGooglePicker({
        title: 'Pilih Hasil Lab / Rontgen / Rujukan dari Google Drive',
      });
      if (picked && picked.url.startsWith('https://')) {
        setAttachments((prev) =>
          prev.some((a) => a.id === picked.id)
            ? prev
            : [
                ...prev,
                {
                  id: picked.id,
                  name: picked.name,
                  mimeType: picked.mimeType,
                  url: picked.url,
                  attachedAt: new Date().toISOString(),
                },
              ]
        );
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuka Google Picker.',
      });
    }
  };

  const handleExamPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFeedback(null);
    const remainingSlots = Math.max(0, 6 - examPhotos.length);
    if (remainingSlots === 0) {
      setFeedback({ type: 'err', text: 'Maksimal 6 foto hasil pemeriksaan per kunjungan.' });
      e.target.value = '';
      return;
    }
    try {
      const incoming = Array.from(files).slice(0, remainingSlots);
      const processed: ExamPhotoAttachment[] = [];
      for (const f of incoming) {
        const dataUrl = await resizeImageFileToDataUrl(f, 1024, 0.82);
        const cleanTitle = f.name.replace(/\.[^.]+$/, '') || 'Foto Pemeriksaan';
        processed.push({
          id: `eph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle.slice(0, 80),
          dataUrl,
          capturedAt: new Date().toISOString(),
        });
      }
      setExamPhotos((prev) => [...prev, ...processed]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto hasil pemeriksaan.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveRecord = async (options: {
    completeQueue: boolean;
    syncSatusehat: boolean;
  }) => {
    if (!activePatient) return;
    setFeedback(null);
    if (!subjective.trim() && !icd10Code.trim()) {
      setFeedback({
        type: 'err',
        text: 'Isi keluhan pasien (S) atau kode diagnosis ICD-10 terlebih dahulu.',
      });
      return;
    }

    setSaving(true);
    try {
      const saved = await apiFetch<MedicalRecord>('/api/records', {
        method: 'POST',
        body: JSON.stringify({
          patientId: activePatient.id,
          queueId: activeQueueId,
          poli,
          doctorName: currentUser.fullName,
          subjective,
          objective,
          vitals,
          icd10Code: icd10Code || 'Z00.0',
          icd10Name: icd10Name || 'Pemeriksaan Medis Umum',
          assessmentNote,
          planNote,
          prescriptions: prescriptions.filter((rx) => rx.drugName.trim().length > 0),
          attachments,
          examPhotos,
          bodyMarkers,
          completeQueue: options.completeQueue,
        }),
      });

      let finalRecord = saved;
      let msg = options.completeQueue
        ? 'Rekam medis tersimpan & antrean pasien ditandai selesai.'
        : 'Rekam medis tersimpan ke riwayat pasien.';

      if (options.syncSatusehat) {
        const dispatch = await apiFetch<{
          record: MedicalRecord;
          result: { ok: boolean; message: string };
        }>(`/api/satusehat/dispatch/${saved.id}`, { method: 'POST' });
        finalRecord = dispatch.record;
        msg = `${msg} SATUSEHAT: ${dispatch.result.message}`;
      }

      onRecordSaved(finalRecord, options.completeQueue ? activeQueueId : undefined);
      setFeedback({ type: 'ok', text: msg });
      setSubjective('');
      setObjective('');
      setAssessmentNote('');
      setPlanNote('');
      setActiveTplLabel('');
      setPrescriptions([]);
      setAttachments([]);
      setExamPhotos([]);
      setBodyMarkers([]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan rekam medis.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHistoryRecord = async (recordId: string) => {
    setDeletingId(recordId);
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean; id: string }>(`/api/records/${recordId}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      onRecordDeleted?.(recordId);
      setFeedback({ type: 'ok', text: 'Catatan rekam medis berhasil dihapus.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus rekam medis.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  if (!activePatient) {
    return (
      <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
        Belum ada data pasien. Tambahkan pasien melalui menu Data Pasien atau Antrean.
      </div>
    );
  }

  const bpWarning = allowTtvWarning && (vitals.systolic >= alertSystolic || vitals.diastolic >= 90);
  const tempWarning = allowTtvWarning && vitals.temperature >= alertTemp;

  return (
    <div className="space-y-3">
      {/* Top Active Patient Strip (Compact Single Band) */}
      <div className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3.5 min-w-0">
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari Nama / No. RM / NIK..."
                value={patientSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setPatientSearch(val);
                  const q = val.trim().toLowerCase();
                  if (q) {
                    const first = patients.find(
                      (p) =>
                        p.fullName.toLowerCase().includes(q) ||
                        (p.parentName || '').toLowerCase().includes(q) ||
                        p.noRm.toLowerCase().includes(q) ||
                        p.nik.includes(q)
                    );
                    if (first) onSelectPatient(first.id);
                  }
                }}
                className="pl-6 pr-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white w-44"
              />
            </div>
            <select
              aria-label="Pasien Aktif"
              value={activePatient.id}
              onChange={(e) => onSelectPatient(e.target.value)}
              className="font-display font-semibold text-sm text-slate-900 dark:text-white bg-transparent border-b border-slate-300 dark:border-slate-700 pb-0.5 focus:outline-none focus:border-teal-600 max-w-full"
            >
              {(matchingPatients.length > 0 ? matchingPatients : patients).map((p) => (
                <option key={p.id} value={p.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {formatPatientFullWithBin(p)} — {p.noRm}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono tabular-nums">{activePatient.noRm}</span>
            {formatPatientBinLabel(activePatient) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-teal-800 dark:text-teal-300">
                  {formatPatientBinLabel(activePatient)}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{activePatient.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{calculateAge(activePatient.birthDate)} thn</span>
            <span aria-hidden="true">·</span>
            <span>Gol. {activePatient.bloodType || '-'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">NIK {activePatient.nik || '-'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
          {activePatient.allergies.length > 0 && (
            <div className="flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Alergi: {activePatient.allergies.join(', ')}</span>
            </div>
          )}
          {activePatient.chronicConditions.length > 0 && (
            <div className="text-amber-700 dark:text-amber-400 font-medium">
              Kronis: {activePatient.chronicConditions.join(', ')}
            </div>
          )}
        </div>
      </div>

      {/* 1-Tab Side-by-Side Split Clinical Workspace (Locked Viewport Height on lg+ to Avoid Whole-Page Vertical Scroll) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* LEFT PANE: RIWAYAT REKAM MEDIS SEBELUMNYA (MIN 5 KUNJUNGAN TERAKHIR + SORTIR + HAPUS) */}
        <div className="lg:col-span-5 lg:h-[calc(100vh-14.25rem)] lg:min-h-[540px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50/90 dark:bg-slate-950/60 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <History className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <h2 className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                  Riwayat Berobat ({Math.min(5, patientHistory.length)}/{patientHistory.length})
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Urutkan riwayat"
                  value={historySort}
                  onChange={(e) =>
                    setHistorySort(e.target.value as 'newest' | 'oldest' | 'poli')
                  }
                  className="px-2 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <option value="newest">Terbaru</option>
                  <option value="oldest">Terlama</option>
                  <option value="poli">Per Poli</option>
                </select>
                <input
                  type="text"
                  placeholder="Cari obat / ICD..."
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  className="px-2 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-28 sm:w-32"
                />
              </div>
            </div>

            {allowCopyRx && latestVisitWithRx && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/70 text-xs">
                <span className="text-slate-700 dark:text-slate-200 truncate text-[11px]">
                  Resep terakhir ({new Date(latestVisitWithRx.visitDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })} · {latestVisitWithRx.prescriptions.length} item)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyAllPrescriptions(latestVisitWithRx)}
                  className="vista-primary-button px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {copiedId === latestVisitWithRx.id ? 'Tersalin ke Plan' : 'Salin Resep Terakhir'}
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1 min-h-0 overflow-y-auto">
            {displayedHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada riwayat pemeriksaan sebelumnya untuk pasien ini.
              </div>
            ) : (
              displayedHistory.map((visit, visitIdx) => (
                <div key={visit.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        <span className="text-teal-700 dark:text-teal-400 mr-1.5">
                          #{visitIdx + 1}
                        </span>
                        {new Date(visit.visitDate).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                        {' · '}
                        {visit.poli}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {visit.doctorName} · SATUSEHAT:{' '}
                        <span
                          className={
                            visit.satusehatStatus === 'terkirim'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {visit.satusehatStatus === 'terkirim' ? 'Terkirim' : 'Belum'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyDiagnosisNote(visit)}
                        className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Salin Diagnosis
                      </button>
                      {canDeleteRecord && (
                        confirmDeleteId === visit.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === visit.id}
                              onClick={() => void handleDeleteHistoryRecord(visit.id)}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {deletingId === visit.id ? '...' : 'Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            title="Hapus Rekam Medis"
                            onClick={() => setConfirmDeleteId(visit.id)}
                            className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Vital Signs Summary */}
                  <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 px-2 py-1 rounded tabular-nums flex flex-wrap gap-x-2.5 gap-y-0.5">
                    <span>TD {visit.vitals.systolic}/{visit.vitals.diastolic}</span>
                    <span>N {visit.vitals.heartRate}</span>
                    <span>S {visit.vitals.temperature}°C</span>
                    <span>BB {visit.vitals.weightKg}kg</span>
                  </div>

                  {/* Diagnosis & Keluhan */}
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-teal-700 dark:text-teal-400">
                        {visit.icd10Code}
                      </span>{' '}
                      — {visit.icd10Name}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">
                      <span className="font-medium text-slate-700 dark:text-slate-200">S:</span>{' '}
                      {visit.subjective}
                    </p>
                    {visit.planNote && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-medium">Edukasi:</span> {visit.planNote}
                      </p>
                    )}
                  </div>

                  {/* Historical Prescriptions + 1-Click Copy Resep */}
                  {visit.prescriptions.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          Resep Sebelumnya ({visit.prescriptions.length} item)
                        </span>
                        {allowCopyRx && (
                          <button
                            type="button"
                            onClick={() => handleCopyAllPrescriptions(visit)}
                            className="vista-aero-button px-2 py-0.5 rounded text-[11px] font-medium text-teal-800 dark:text-teal-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            {copiedId === visit.id ? (
                              <>
                                <Check className="w-3 h-3" /> Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Salin Semua R/
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        {visit.prescriptions.map((rx) => (
                          <div
                            key={rx.id}
                            className="flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded bg-slate-50 dark:bg-slate-800/60"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                R/ {rx.drugName} · {rx.quantity} {rx.unit}
                              </div>
                              <div className="text-slate-500 dark:text-slate-400 truncate">
                                {rx.instructions}
                              </div>
                            </div>
                            {allowCopyRx && (
                              <button
                                type="button"
                                onClick={() => handleCopySinglePrescription(rx)}
                                className="text-[11px] text-teal-700 dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                              >
                                {copiedId === rx.id ? 'Disalin' : '+ Salin'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {visit.attachments && visit.attachments.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                        <Paperclip className="w-3 h-3" /> Lampiran Google Drive ({visit.attachments.length})
                      </div>
                      {visit.attachments.map((att) => (
                        <a
                          key={att.id}
                          href={att.url.startsWith('https://') ? att.url : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between text-[11px] text-teal-700 dark:text-teal-400 hover:underline py-0.5"
                        >
                          <span className="truncate">{att.name}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 ml-2" />
                        </a>
                      ))}
                    </div>
                  )}

                  {((visit.examPhotos && visit.examPhotos.length > 0) ||
                    (visit.bodyMarkers && visit.bodyMarkers.length > 0)) && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          {visit.examPhotos && visit.examPhotos.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Camera className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                              {visit.examPhotos.length} Foto Klinis
                            </span>
                          )}
                          {visit.examPhotos?.length && visit.bodyMarkers?.length ? ' · ' : ''}
                          {visit.bodyMarkers && visit.bodyMarkers.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                              {visit.bodyMarkers.length} Titik Wilayah Tubuh
                            </span>
                          )}
                        </span>
                        {visit.bodyMarkers && visit.bodyMarkers.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryVisualId((prev) =>
                                prev === visit.id ? null : visit.id
                              )
                            }
                            className="text-teal-700 dark:text-teal-400 font-medium hover:underline cursor-pointer"
                          >
                            {expandedHistoryVisualId === visit.id
                              ? 'Tutup Peta Tubuh'
                              : 'Lihat Peta Tubuh'}
                          </button>
                        )}
                      </div>

                      {visit.examPhotos && visit.examPhotos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {visit.examPhotos.map((ph) => (
                            <button
                              key={ph.id}
                              type="button"
                              onClick={() =>
                                setLightboxPhoto({
                                  title: ph.title,
                                  dataUrl: ph.dataUrl,
                                  notes: ph.notes,
                                })
                              }
                              className="group relative w-14 h-14 rounded border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer"
                              title={ph.title}
                            >
                              <img
                                src={ph.dataUrl}
                                alt={ph.title}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Maximize2 className="w-3.5 h-3.5 text-white" />
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {visit.bodyMarkers && visit.bodyMarkers.length > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                          {visit.bodyMarkers.map((mk, mkIdx) => (
                            <div key={mk.id}>
                              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                                #{mkIdx + 1}
                              </span>{' '}
                              <span className="font-medium">{mk.regionLabel}</span>
                              {mk.note ? ` — ${mk.note}` : ''}
                            </div>
                          ))}
                        </div>
                      )}

                      {expandedHistoryVisualId === visit.id &&
                        visit.bodyMarkers &&
                        visit.bodyMarkers.length > 0 && (
                          <BodyRegionDiagram
                            markers={visit.bodyMarkers}
                            onChange={() => {}}
                            readOnly
                          />
                        )}
                    </div>
                  )}
                </div>
              ))
            )}

            {filteredHistory.length > 5 && !historyFilter.trim() && (
              <div className="p-2.5 text-center bg-slate-50/70 dark:bg-slate-950/40">
                <button
                  type="button"
                  onClick={() => setShowAllHistory((v) => !v)}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  {showAllHistory
                    ? 'Tampilkan 5 Kunjungan Terakhir Saja'
                    : `Lihat Semua ${filteredHistory.length} Riwayat Kunjungan`}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: STRUCTURED SOAP S-O-A-P HARI INI (COMPACT SIDE-BY-SIDE + STICKY ACTION BAR) */}
        <div className="lg:col-span-7 lg:h-[calc(100vh-14.25rem)] lg:min-h-[540px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          {/* Compact Fixed Header */}
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                  SOAP Hari Ini — Pemeriksaan Klinis
                </h2>
                {activeTplLabel && (
                  <p className="text-[11px] text-teal-700 dark:text-teal-400 truncate">
                    Template aktif: {activeTplLabel}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0" ref={tplRef}>
              {allowSoapTemplates && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTplOpen((v) => !v)}
                    className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    <span>{activeTplLabel || 'Template Cepat'}</span>
                    <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                  </button>
                  {tplOpen && (
                    <div className="vista-popover-in absolute right-0 mt-1.5 w-72 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
                      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
                        Isi Otomatis Template S-O-A-P
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {CLINICAL_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleApplyTemplate(tpl.id)}
                            className="w-full text-left px-3 py-2 hover:bg-teal-50/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                              <span>{tpl.label}</span>
                              <span className="font-mono text-teal-700 dark:text-teal-400">
                                {tpl.icd10Code}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {tpl.subjective}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <select
                aria-label="Unit Poli"
                value={poli}
                onChange={(e) => setPoli(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {CLINIC_POLIS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Scrollable Inner SOAP Content Area */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
            {/* COMPACT S + O SIDE-BY-SIDE GRID */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              {/* BLOCK S: SUBJEKTIF */}
              <section className="md:col-span-5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded text-xs font-mono font-bold flex items-center justify-center bg-teal-700 text-white shrink-0">
                    S
                  </span>
                  <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                    Subjektif — Keluhan &amp; Anamnesis
                  </h3>
                </div>
                <textarea
                  rows={4}
                  placeholder="Keluhan utama, lama gejala, riwayat alergi/pengobatan..."
                  value={subjective}
                  onChange={(e) => setSubjective(e.target.value)}
                  className="w-full flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </section>

              {/* BLOCK O: OBJEKTIF (8-TTV STRIP + FISIK) */}
              <section className="md:col-span-7 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded text-xs font-mono font-bold flex items-center justify-center bg-sky-700 text-white shrink-0">
                      O
                    </span>
                    <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                      Objektif — Tanda Vital &amp; Fisik
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                    {bmiValue && (
                      <span className="text-slate-600 dark:text-slate-300">
                        IMT {bmiValue.toFixed(1)}
                      </span>
                    )}
                    {bpWarning && (
                      <span className="text-red-600 dark:text-red-400 font-semibold">
                        TD Tinggi
                      </span>
                    )}
                    {tempWarning && (
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Febris
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Sistol</label>
                    <input
                      type="number"
                      value={vitals.systolic}
                      onChange={(e) => setVitals({ ...vitals, systolic: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Diastol</label>
                    <input
                      type="number"
                      value={vitals.diastolic}
                      onChange={(e) => setVitals({ ...vitals, diastolic: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Nadi</label>
                    <input
                      type="number"
                      value={vitals.heartRate}
                      onChange={(e) => setVitals({ ...vitals, heartRate: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Suhu</label>
                    <input
                      type="number"
                      step="0.1"
                      value={vitals.temperature}
                      onChange={(e) => setVitals({ ...vitals, temperature: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">RR</label>
                    <input
                      type="number"
                      value={vitals.respiratoryRate}
                      onChange={(e) => setVitals({ ...vitals, respiratoryRate: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">SpO2</label>
                    <input
                      type="number"
                      value={vitals.spo2 ?? 98}
                      onChange={(e) => setVitals({ ...vitals, spo2: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">BB kg</label>
                    <input
                      type="number"
                      step="0.5"
                      value={vitals.weightKg}
                      onChange={(e) => setVitals({ ...vitals, weightKg: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">TB cm</label>
                    <input
                      type="number"
                      value={vitals.heightCm}
                      onChange={(e) => setVitals({ ...vitals, heightCm: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <textarea
                  rows={2}
                  placeholder="Temuan fisik singkat (keadaan umum, kepala/leher, thorax, abdomen)..."
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBodyDiagram((v) => !v)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        showBodyDiagram || bodyMarkers.length > 0
                          ? 'vista-primary-button'
                          : 'vista-aero-button text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {showBodyDiagram
                        ? `Sembunyikan Bagan Tubuh (${bodyMarkers.length})`
                        : `Buka Bagan Tubuh (${bodyMarkers.length})`}
                    </button>

                    <label className="vista-aero-button px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      + Foto Hasil Pemeriksaan ({examPhotos.length}/6)
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleExamPhotosUpload(e)}
                      />
                    </label>
                  </div>
                </div>
              </section>
            </div>

            {/* OPTIONAL INLINE BODY REGION MAP */}
            {showBodyDiagram && (
              <BodyRegionDiagram
                markers={bodyMarkers}
                onChange={setBodyMarkers}
                onAppendSummaryToObjective={(summary: string) =>
                  setObjective((prev) =>
                    prev.trim()
                      ? `${prev.trim()}\n${summary}`
                      : summary
                  )
                }
              />
            )}

            {/* INLINE EXAM PHOTOS PREVIEW & CAPTION LIST */}
            {examPhotos.length > 0 && (
              <section className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Foto Hasil Pemeriksaan Klinis ({examPhotos.length}/6)
                  </div>
                  <label className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer">
                    + Tambah Foto Lagi
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleExamPhotosUpload(e)}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {examPhotos.map((ph) => (
                    <div
                      key={ph.id}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-start gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxPhoto({
                            title: ph.title,
                            dataUrl: ph.dataUrl,
                            notes: ph.notes,
                          })
                        }
                        className="w-16 h-16 rounded border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 cursor-pointer relative group"
                        title="Perbesar Foto"
                      >
                        <img
                          src={ph.dataUrl}
                          alt={ph.title}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center">
                          <Maximize2 className="w-3.5 h-3.5 text-white" />
                        </span>
                      </button>
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          value={ph.title}
                          placeholder="Judul foto (cth: Luka Lengan Kanan / EKG / Rontgen)"
                          onChange={(e) =>
                            setExamPhotos((prev) =>
                              prev.map((item) =>
                                item.id === ph.id ? { ...item, title: e.target.value } : item
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={ph.notes || ''}
                          placeholder="Catatan temuan foto (opsional)..."
                          onChange={(e) =>
                            setExamPhotos((prev) =>
                              prev.map((item) =>
                                item.id === ph.id ? { ...item, notes: e.target.value } : item
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                        />
                      </div>
                      <button
                        type="button"
                        title="Hapus foto"
                        onClick={() =>
                          setExamPhotos((prev) => prev.filter((item) => item.id !== ph.id))
                        }
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

          {/* BLOCK A: ASESMEN & SUGGESTIVE ICD-10 COMBOBOX */}
          <section
            ref={icdRef}
            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded text-xs font-mono font-bold flex items-center justify-center bg-amber-700 text-white shrink-0">
                  A
                </span>
                <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                  Asesmen — Diagnosis Kerja (ICD-10)
                </h3>
              </div>
              {(icd10Code || icd10Name) && (
                <button
                  type="button"
                  onClick={() => {
                    setIcd10Code('');
                    setIcd10Name('');
                    setIcdQuery('');
                  }}
                  className="text-[11px] text-slate-500 hover:text-red-600 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" /> Kosongkan Diagnosis
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 relative">
              <div className="sm:col-span-3">
                <input
                  type="text"
                  placeholder="Kode (I10)"
                  value={icd10Code}
                  onFocus={() => setIcdOpen(true)}
                  onChange={(e) => {
                    setIcd10Code(e.target.value);
                    setIcdQuery(e.target.value);
                    setIcdOpen(true);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-9 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Ketik diagnosis untuk saran ICD-10 (ISPA, Hipertensi, Gastritis, DM...)"
                  value={icd10Name}
                  onFocus={() => setIcdOpen(true)}
                  onChange={(e) => {
                    setIcd10Name(e.target.value);
                    setIcdQuery(e.target.value);
                    setIcdOpen(true);
                  }}
                  className="w-full pl-8 pr-8 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  aria-label="Tampilkan daftar ICD-10"
                  onClick={() => setIcdOpen((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {allowIcdSuggest && icdOpen && (
                <div className="vista-popover-in sm:col-span-12 absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {matchingIcd.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada saran kode cocok — diagnosis tetap dapat diketik manual.
                    </div>
                  ) : (
                    matchingIcd.map((icd) => (
                      <button
                        key={icd.code}
                        type="button"
                        onClick={() => {
                          setIcd10Code(icd.code);
                          setIcd10Name(icd.name);
                          setIcdOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-teal-50/70 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-400 mr-2">
                            {icd.code}
                          </span>
                          <span className="text-slate-900 dark:text-slate-100">{icd.name}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          {icd.category}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <input
              type="text"
              placeholder="Catatan asesmen tambahan / diagnosis banding (opsional)..."
              value={assessmentNote}
              onChange={(e) => setAssessmentNote(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </section>

          {/* BLOCK P: PLAN — RESEP OBAT SUGGESTIVE + EDUKASI */}
          <section className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded text-xs font-mono font-bold flex items-center justify-center bg-emerald-700 text-white shrink-0">
                  P
                </span>
                <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                  Plan — Resep Obat ({prescriptions.length} item) &amp; Rencana Terapi
                </h3>
              </div>

              <div className="flex items-center gap-1.5 flex-1 sm:max-w-sm" ref={drugRef}>
                <div className="relative flex-1">
                  <Pill className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Ketik nama obat (Paracetamol, Amox...)"
                    value={drugQuery}
                    onFocus={() => setDrugOpen(true)}
                    onChange={(e) => {
                      setDrugQuery(e.target.value);
                      setDrugOpen(true);
                    }}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                  {allowDrugAuto && drugOpen && (
                    <div className="vista-popover-in absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {matchingDrugs.map((item) => (
                        <button
                          key={item.drugName}
                          type="button"
                          onClick={() => handlePickDrugSuggestion(item)}
                          className="w-full text-left px-3 py-2 hover:bg-teal-50/70 dark:hover:bg-slate-800 text-xs cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {item.drugName}
                            </span>
                            {typeof item.stock === 'number' && (
                              <span
                                className={`font-mono text-[11px] tabular-nums ${
                                  item.stock > 10
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                Stok {item.stock} {item.unit}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.instructions}
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleAddEmptyDrug}
                        className="w-full text-left px-3 py-2 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        + Tambah baris obat bebas {drugQuery.trim() ? `"${drugQuery.trim()}"` : ''}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleAddEmptyDrug}
                  className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Baris
                </button>
              </div>
            </div>

            {prescriptions.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada item resep. Cari obat pada kolom di atas atau klik <strong>Salin Semua R/</strong> pada riwayat sebelah kiri.
              </div>
            ) : (
              <div className="space-y-2">
                {prescriptions.map((rx) => (
                  <div
                    key={rx.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <input
                      type="text"
                      placeholder="Nama Obat"
                      value={rx.drugName}
                      onChange={(e) => updateRx(rx.id, { drugName: e.target.value })}
                      className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={rx.quantity}
                      onChange={(e) => updateRx(rx.id, { quantity: Number(e.target.value) })}
                      className="sm:col-span-2 px-2 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      placeholder="Satuan"
                      value={rx.unit}
                      onChange={(e) => updateRx(rx.id, { unit: e.target.value })}
                      className="sm:col-span-2 px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      placeholder="Aturan Pakai"
                      value={rx.instructions}
                      onChange={(e) => updateRx(rx.id, { instructions: e.target.value })}
                      className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      aria-label="Hapus baris resep"
                      onClick={() => removeRx(rx.id)}
                      className="sm:col-span-1 p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded justify-self-end cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <input
              type="text"
              placeholder="Rencana terapi, edukasi pasien, kontrol ulang, atau rujukan..."
              value={planNote}
              onChange={(e) => setPlanNote(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </section>

          {/* Google Picker Supporting Document Attachments */}
          {allowDrivePicker && (
            <div className="pt-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Lampiran Penunjang Google Drive (Lab / Rontgen / Rujukan)
                </span>
                {googleAuthed ? (
                  <button
                    type="button"
                    onClick={() => void handleAttachFromPicker()}
                    className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Pilih Berkas dari Google Drive
                  </button>
                ) : (
                  <GoogleSignInButton
                    onClick={() => void handleGoogleConnect()}
                    loading={googleLoading}
                    label="Hubungkan Google Drive"
                  />
                )}
              </div>

              {attachments.length > 0 && (
                <div className="space-y-1.5">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs"
                    >
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-700 dark:text-teal-400 hover:underline truncate flex items-center gap-1.5"
                      >
                        <span>{att.name}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        className="text-red-600 dark:text-red-400 hover:underline shrink-0 cursor-pointer"
                      >
                        Lepas
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Save Actions Sticky Footer */}
          </div>
          <div className="shrink-0 px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-950/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex-1 min-w-[180px]">
              {feedback ? (
                <div
                  className={`px-2.5 py-1 rounded border text-xs truncate ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                  }`}
                  title={feedback.text}
                >
                  {feedback.text}
                </div>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dokter: {currentUser.fullName} · {poli}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveRecord({ completeQueue: false, syncSatusehat: false })}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Draft RM
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveRecord({ completeQueue: true, syncSatusehat: false })}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-800 dark:text-teal-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                Simpan &amp; Selesai
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveRecord({ completeQueue: true, syncSatusehat: true })}
                className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan & Kirim SATUSEHAT'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Photo Lightbox Preview Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-3xl w-full vista-window-frame rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {lightboxPhoto.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex flex-col items-center gap-3">
              <img
                src={lightboxPhoto.dataUrl}
                alt={lightboxPhoto.title}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
              {lightboxPhoto.notes && (
                <p className="text-xs text-slate-200 text-center max-w-xl">
                  {lightboxPhoto.notes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
