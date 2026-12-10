import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Camera,
  ClipboardPlus,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  MapPin,
  Maximize2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  printMedicalRecordSummaryBluetooth,
  type ThermalPaperWidth,
} from '../lib/bluetoothPrint.ts';
import {
  DEFAULT_CLINIC_LOGO_URL,
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import { BodyRegionDiagram } from './BodyRegionDiagram.tsx';
import {
  downloadMedicalRecordsTemplateXlsx,
  downloadMedicalRecordsXls,
  downloadPatientsExcel,
  isTraumaMedicalRecord,
  mapRowsToMedicalRecords,
  mapRowsToPatients,
  parseSpreadsheetFile,
  type ImportedMedicalRecordRow,
  type ImportedPatientRow,
} from '../lib/excelImport.ts';
import { CLINIC_POLIS, COMMON_ICD10 } from '../modules/registry.ts';
import type {
  ClinicAccount,
  ClinicSettings,
  MedicalRecord,
  Patient,
  QueueEntry,
  VitalSigns,
} from '../types/clinic.ts';

interface PatientsViewProps {
  patients: Patient[];
  records: MedicalRecord[];
  currentUser: ClinicAccount;
  settings?: ClinicSettings;
  onPatientCreated: (patient: Patient) => void;
  onPatientUpdated?: (patient: Patient) => void;
  onPatientsImported?: (patients: Patient[]) => void;
  onRecordsImported?: (records: MedicalRecord[], patients?: Patient[]) => void;
  onOpenExam: (patientId: string) => void;
  onQueueAdded?: (entry: QueueEntry) => void;
  onGoToQueue?: () => void;
  onRecordUpdated?: (record: MedicalRecord) => void;
  onRecordDeleted?: (recordId: string) => void;
  onRecordsBulkDeleted?: (ids: string[]) => void;
  onPatientDeleted?: (patientId: string, cascadeRecords: boolean) => void;
}

type SubTab = 'patients' | 'records';
type PatientSort = 'newest' | 'name_asc' | 'name_desc' | 'norm_asc' | 'visits_desc';
type RecordSort =
  | 'date_desc'
  | 'date_asc'
  | 'name_asc'
  | 'name_desc'
  | 'norm_asc'
  | 'norm_desc'
  | 'poli_asc'
  | 'poli_desc'
  | 'icd_asc'
  | 'icd_desc'
  | 'rx_desc'
  | 'rx_asc';

function csvCell(value: unknown): string {
  const s = String(value ?? '').replace(/\r?\n/g, ' ');
  if (s.includes(',') || s.includes('"') || s.includes(';')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const PatientsView: React.FC<PatientsViewProps> = ({
  patients,
  records,
  currentUser,
  settings,
  onPatientCreated,
  onPatientUpdated,
  onPatientsImported,
  onRecordsImported,
  onOpenExam,
  onQueueAdded,
  onGoToQueue,
  onRecordUpdated,
  onRecordDeleted,
  onRecordsBulkDeleted,
  onPatientDeleted,
}) => {
  const canEditOrDeleteRecords =
    currentUser.role === 'dokter' || currentUser.role === 'server_admin';
  const canDeletePatients = currentUser.role === 'server_admin';

  const [subTab, setSubTab] = useState<SubTab>('patients');

  // === State Tab Indeks Pasien ===
  const [search, setSearch] = useState('');
  const [patientSort, setPatientSort] = useState<PatientSort>('newest');
  const [showAdd, setShowAdd] = useState(false);
  const [queuePatient, setQueuePatient] = useState<Patient | null>(null);
  const [queuePoli, setQueuePoli] = useState<string>(CLINIC_POLIS[0]);
  const [queueComplaint, setQueueComplaint] = useState('');
  const [queueSaving, setQueueSaving] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [parentName, setParentName] = useState('');
  const [nik, setNik] = useState('');
  const [ihsNumber, setIhsNumber] = useState('');
  const [birthDate, setBirthDate] = useState('1990-01-01');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [bloodType, setBloodType] = useState('O');
  const [allergiesText, setAllergiesText] = useState('');
  const [chronicText, setChronicText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Edit data pasien (termasuk Bin / Nama Orang Tua)
  const [editPatientTarget, setEditPatientTarget] = useState<Patient | null>(null);
  const [epFullName, setEpFullName] = useState('');
  const [epParentName, setEpParentName] = useState('');
  const [epNik, setEpNik] = useState('');
  const [epIhsNumber, setEpIhsNumber] = useState('');
  const [epBirthDate, setEpBirthDate] = useState('1990-01-01');
  const [epGender, setEpGender] = useState<'L' | 'P'>('L');
  const [epPhone, setEpPhone] = useState('');
  const [epAddress, setEpAddress] = useState('');
  const [epBloodType, setEpBloodType] = useState('O');
  const [epAllergiesText, setEpAllergiesText] = useState('');
  const [epChronicText, setEpChronicText] = useState('');
  const [epSaving, setEpSaving] = useState(false);
  const [epError, setEpError] = useState('');

  const [btPrintBusy, setBtPrintBusy] = useState(false);
  const [btPrintMsg, setBtPrintMsg] = useState<string | null>(null);
  const [rmPrintMode, setRmPrintMode] = useState<'a4' | ThermalPaperWidth>('a4');

  // Hapus pasien (server_admin)
  const [deletePatientTarget, setDeletePatientTarget] = useState<Patient | null>(null);
  const [cascadeDeleteRecords, setCascadeDeleteRecords] = useState(true);
  const [deletingPatient, setDeletingPatient] = useState(false);

  // Import Excel Pasien
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState<'skip' | 'update'>('skip');
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState<ImportedPatientRow[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  // Import Excel / XLS Rekam Medis (Unlimited)
  const [showRmImportModal, setShowRmImportModal] = useState(false);
  const [rmImportMode, setRmImportMode] = useState<'skip' | 'update' | 'always_insert'>('skip');
  const [rmImportFileName, setRmImportFileName] = useState('');
  const [rmImportRows, setRmImportRows] = useState<ImportedMedicalRecordRow[]>([]);
  const [rmImportWarnings, setRmImportWarnings] = useState<string[]>([]);
  const [rmImportError, setRmImportError] = useState('');
  const [rmImporting, setRmImporting] = useState(false);
  const [rmImportProgress, setRmImportProgress] = useState('');

  // === State Tab Daftar Rekam Medis ===
  const [rmSearch, setRmSearch] = useState('');
  const [rmSearchFocused, setRmSearchFocused] = useState(false);
  const [rmPoliFilter, setRmPoliFilter] = useState('ALL');
  const [rmStatusFilter, setRmStatusFilter] = useState<'ALL' | 'terkirim' | 'belum' | 'gagal'>('ALL');
  const [rmDateFrom, setRmDateFrom] = useState('');
  const [rmDateTo, setRmDateTo] = useState('');
  const [rmDatePreset, setRmDatePreset] = useState<'all' | 'today' | '7d' | 'month' | 'year' | 'custom'>('all');
  const [rmTraumaOnly, setRmTraumaOnly] = useState(false);
  const [rmVisualFilter, setRmVisualFilter] = useState<'ALL' | 'has_photos' | 'has_markers'>('ALL');
  const [rmSort, setRmSort] = useState<RecordSort>('date_desc');
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);
  const [rmNotice, setRmNotice] = useState<string | null>(null);

  // Modals Rekam Medis
  const [detailRecord, setDetailRecord] = useState<MedicalRecord | null>(null);
  const [detailLightboxPhoto, setDetailLightboxPhoto] = useState<{
    title: string;
    dataUrl: string;
    notes?: string;
  } | null>(null);
  const [editRecord, setEditRecord] = useState<MedicalRecord | null>(null);
  const [editPoli, setEditPoli] = useState<string>(CLINIC_POLIS[0]);
  const [editSubjective, setEditSubjective] = useState('');
  const [editObjective, setEditObjective] = useState('');
  const [editVitals, setEditVitals] = useState<VitalSigns>({
    systolic: 120,
    diastolic: 80,
    heartRate: 80,
    temperature: 36.6,
    respiratoryRate: 18,
    weightKg: 60,
    heightCm: 165,
    spo2: 98,
  });
  const [editIcdCode, setEditIcdCode] = useState('');
  const [editIcdName, setEditIcdName] = useState('');
  const [editAssessment, setEditAssessment] = useState('');
  const [editPlan, setEditPlan] = useState('');
  const [editDoctorName, setEditDoctorName] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const [deleteRecordTarget, setDeleteRecordTarget] = useState<MedicalRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const patientById = useMemo(() => {
    const map = new Map<string, Patient>();
    for (const p of patients) {
      map.set(p.id, p);
    }
    return map;
  }, [patients]);

  const visitCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      map.set(r.patientId, (map.get(r.patientId) || 0) + 1);
    }
    return map;
  }, [records]);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = !q
      ? [...patients]
      : patients.filter(
          (p) =>
            p.fullName.toLowerCase().includes(q) ||
            (p.parentName || '').toLowerCase().includes(q) ||
            p.noRm.toLowerCase().includes(q) ||
            p.nik.includes(q) ||
            p.phone.includes(q) ||
            p.birthDate.includes(q) ||
            (p.ihsNumber || '').toLowerCase().includes(q)
        );

    list.sort((a, b) => {
      if (patientSort === 'name_asc') return a.fullName.localeCompare(b.fullName, 'id');
      if (patientSort === 'name_desc') return b.fullName.localeCompare(a.fullName, 'id');
      if (patientSort === 'norm_asc') return a.noRm.localeCompare(b.noRm, 'id');
      if (patientSort === 'visits_desc') {
        const diff = (visitCountMap.get(b.id) || 0) - (visitCountMap.get(a.id) || 0);
        return diff !== 0 ? diff : a.fullName.localeCompare(b.fullName, 'id');
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    return list;
  }, [patients, search, patientSort, visitCountMap]);

  const formatLocalYmd = (d: Date) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const applyRmDatePreset = (preset: 'all' | 'today' | '7d' | 'month' | 'year') => {
    setRmDatePreset(preset);
    if (preset === 'all') {
      setRmDateFrom('');
      setRmDateTo('');
      return;
    }
    const now = new Date();
    const todayStr = formatLocalYmd(now);
    if (preset === 'today') {
      setRmDateFrom(todayStr);
      setRmDateTo(todayStr);
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setRmDateFrom(formatLocalYmd(start));
      setRmDateTo(todayStr);
    } else if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setRmDateFrom(formatLocalYmd(start));
      setRmDateTo(todayStr);
    } else if (preset === 'year') {
      const start = new Date(now.getFullYear(), 0, 1);
      setRmDateFrom(formatLocalYmd(start));
      setRmDateTo(todayStr);
    }
  };

  const filteredRecords = useMemo(() => {
    const tokens = rmSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = records.filter((r) => {
      if (rmPoliFilter !== 'ALL' && r.poli !== rmPoliFilter) return false;
      if (rmStatusFilter !== 'ALL' && r.satusehatStatus !== rmStatusFilter) return false;
      if (rmTraumaOnly && !isTraumaMedicalRecord(r)) return false;
      if (rmVisualFilter === 'has_photos' && (r.examPhotos?.length || 0) === 0) return false;
      if (rmVisualFilter === 'has_markers' && (r.bodyMarkers?.length || 0) === 0) return false;
      const dateStr = r.visitDate.slice(0, 10);
      if (rmDateFrom && dateStr < rmDateFrom) return false;
      if (rmDateTo && dateStr > rmDateTo) return false;

      if (tokens.length === 0) return true;
      const pat = patientById.get(r.patientId);
      const haystack = [
        pat?.fullName || '',
        pat?.parentName || '',
        pat?.noRm || '',
        pat?.nik || '',
        r.icd10Code,
        r.icd10Name,
        r.subjective,
        r.objective,
        r.assessmentNote,
        r.planNote,
        r.doctorName,
        r.poli,
        ...r.prescriptions.map((p) => `${p.drugName} ${p.dosage}`),
        ...(r.bodyMarkers || []).map((m) => `${m.regionLabel} ${m.note || ''}`),
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((tk) => haystack.includes(tk));
    });

    list.sort((a, b) => {
      const patA = patientById.get(a.patientId);
      const patB = patientById.get(b.patientId);
      switch (rmSort) {
        case 'date_asc':
          return a.visitDate.localeCompare(b.visitDate);
        case 'name_asc':
          return (patA?.fullName || '').localeCompare(patB?.fullName || '', 'id');
        case 'name_desc':
          return (patB?.fullName || '').localeCompare(patA?.fullName || '', 'id');
        case 'norm_asc':
          return (patA?.noRm || '').localeCompare(patB?.noRm || '', 'id');
        case 'norm_desc':
          return (patB?.noRm || '').localeCompare(patA?.noRm || '', 'id');
        case 'poli_asc':
          return a.poli.localeCompare(b.poli, 'id');
        case 'poli_desc':
          return b.poli.localeCompare(a.poli, 'id');
        case 'icd_asc':
          return a.icd10Code.localeCompare(b.icd10Code, 'id');
        case 'icd_desc':
          return b.icd10Code.localeCompare(a.icd10Code, 'id');
        case 'rx_desc':
          return b.prescriptions.length - a.prescriptions.length;
        case 'rx_asc':
          return a.prescriptions.length - b.prescriptions.length;
        case 'date_desc':
        default:
          return b.visitDate.localeCompare(a.visitDate);
      }
    });
    return list;
  }, [
    records,
    rmSearch,
    rmPoliFilter,
    rmStatusFilter,
    rmDateFrom,
    rmDateTo,
    rmTraumaOnly,
    rmVisualFilter,
    rmSort,
    patientById,
  ]);

  const rmSearchSuggestions = useMemo(() => {
    const q = rmSearch.trim().toLowerCase();
    if (!q) {
      return {
        patients: [] as Patient[],
        icds: [] as { code: string; name: string }[],
        drugs: [] as string[],
      };
    }

    const matchedPatients = patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          (p.parentName || '').toLowerCase().includes(q) ||
          p.noRm.toLowerCase().includes(q) ||
          p.nik.includes(q)
      )
      .slice(0, 4);

    const icdMap = new Map<string, string>();
    for (const r of records) {
      if (r.icd10Code) icdMap.set(r.icd10Code, r.icd10Name);
    }
    for (const c of COMMON_ICD10) {
      if (!icdMap.has(c.code)) icdMap.set(c.code, c.name);
    }
    const matchedIcds: { code: string; name: string }[] = [];
    for (const [code, name] of icdMap.entries()) {
      if (code.toLowerCase().includes(q) || name.toLowerCase().includes(q)) {
        matchedIcds.push({ code, name });
        if (matchedIcds.length >= 4) break;
      }
    }

    const drugSet = new Set<string>();
    for (const r of records) {
      for (const rx of r.prescriptions) {
        if (rx.drugName.toLowerCase().includes(q)) {
          drugSet.add(rx.drugName);
          if (drugSet.size >= 4) break;
        }
      }
      if (drugSet.size >= 4) break;
    }

    return {
      patients: matchedPatients,
      icds: matchedIcds,
      drugs: Array.from(drugSet),
    };
  }, [rmSearch, patients, records]);

  const traumaRecords = useMemo(
    () => records.filter((r) => isTraumaMedicalRecord(r)),
    [records]
  );

  const photoRecordsCount = useMemo(
    () => records.filter((r) => (r.examPhotos?.length || 0) > 0).length,
    [records]
  );

  const markerRecordsCount = useMemo(
    () => records.filter((r) => (r.bodyMarkers?.length || 0) > 0).length,
    [records]
  );

  const toggleHeaderSort = (asc: RecordSort, desc: RecordSort) => {
    setRmSort((prev) => (prev === asc ? desc : asc));
  };

  const renderSortIcon = (asc: RecordSort, desc: RecordSort) => {
    if (rmSort === asc) return <ArrowUp className="w-3 h-3 inline ml-1 text-teal-700 dark:text-teal-400" />;
    if (rmSort === desc) return <ArrowDown className="w-3 h-3 inline ml-1 text-teal-700 dark:text-teal-400" />;
    return <ArrowUpDown className="w-3 h-3 inline ml-1 opacity-40" />;
  };

  const allVisibleSelected =
    filteredRecords.length > 0 &&
    filteredRecords.every((r) => selectedRecordIds.includes(r.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredRecords.map((r) => r.id));
      setSelectedRecordIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedRecordIds, ...filteredRecords.map((r) => r.id)]);
      setSelectedRecordIds(Array.from(merged));
    }
  };

  const toggleSelectRecord = (id: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportFilteredCsv = () => {
    const header = [
      'ID Rekam Medis',
      'Tanggal Kunjungan',
      'No. RM',
      'Nama Pasien',
      'NIK',
      'Poli',
      'Dokter',
      'Kode ICD-10',
      'Diagnosis',
      'Subjektif (S)',
      'Objektif (O)',
      'TD (mmHg)',
      'Nadi',
      'Suhu',
      'RR',
      'SpO2',
      'Assessment (A)',
      'Plan (P)',
      'Jumlah Resep',
      'Obat Diresepkan',
      'Status SATUSEHAT',
    ];

    const rows = filteredRecords.map((r) => {
      const pat = patientById.get(r.patientId);
      const rxSummary = r.prescriptions
        .map((p) => `${p.drugName} (${p.dosage} x ${p.quantity})`)
        .join('; ');
      return [
        r.id,
        r.visitDate.slice(0, 16).replace('T', ' '),
        pat?.noRm || '-',
        pat?.fullName || r.patientId,
        pat?.nik || '-',
        r.poli,
        r.doctorName,
        r.icd10Code,
        r.icd10Name,
        r.subjective,
        r.objective,
        `${r.vitals.systolic}/${r.vitals.diastolic}`,
        r.vitals.heartRate,
        r.vitals.temperature,
        r.vitals.respiratoryRate,
        r.vitals.spo2 ?? '',
        r.assessmentNote,
        r.planNote,
        r.prescriptions.length,
        rxSummary,
        r.satusehatStatus,
      ]
        .map(csvCell)
        .join(',');
    });

    const csvContent = `\uFEFF${header.map(csvCell).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekam-medis-klinik-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openEditModal = (rec: MedicalRecord) => {
    setEditRecord(rec);
    setEditPoli(rec.poli);
    setEditSubjective(rec.subjective);
    setEditObjective(rec.objective);
    setEditVitals({ ...rec.vitals });
    setEditIcdCode(rec.icd10Code);
    setEditIcdName(rec.icd10Name);
    setEditAssessment(rec.assessmentNote);
    setEditPlan(rec.planNote);
    setEditDoctorName(rec.doctorName);
    setEditError('');
  };

  const handleSaveEditRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecord) return;
    setEditSaving(true);
    setEditError('');
    try {
      const updated = await apiFetch<MedicalRecord>(`/api/records/${editRecord.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          poli: editPoli,
          subjective: editSubjective,
          objective: editObjective,
          vitals: editVitals,
          icd10Code: editIcdCode,
          icd10Name: editIcdName,
          assessmentNote: editAssessment,
          planNote: editPlan,
          doctorName: editDoctorName,
        }),
      });
      onRecordUpdated?.(updated);
      setEditRecord(null);
      setRmNotice(`Rekam medis ${updated.id} berhasil diperbarui.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui rekam medis.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deleteRecordTarget) return;
    setDeletingRecord(true);
    try {
      await apiFetch(`/api/records/${deleteRecordTarget.id}`, {
        method: 'DELETE',
      });
      onRecordDeleted?.(deleteRecordTarget.id);
      setSelectedRecordIds((prev) => prev.filter((id) => id !== deleteRecordTarget.id));
      setRmNotice(`Rekam medis ${deleteRecordTarget.id} telah dihapus.`);
      setDeleteRecordTarget(null);
    } catch (err) {
      setRmNotice(err instanceof Error ? err.message : 'Gagal menghapus rekam medis.');
    } finally {
      setDeletingRecord(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedRecordIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiFetch<{ deletedIds: string[]; deletedCount: number }>(
        '/api/records/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedRecordIds }),
        }
      );
      onRecordsBulkDeleted?.(res.deletedIds);
      setSelectedRecordIds([]);
      setShowBulkDeleteModal(false);
      setRmNotice(`${res.deletedCount} rekam medis berhasil dihapus.`);
    } catch (err) {
      setRmNotice(err instanceof Error ? err.message : 'Gagal menghapus rekam medis terpilih.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleConfirmDeletePatient = async () => {
    if (!deletePatientTarget) return;
    setDeletingPatient(true);
    try {
      await apiFetch(
        `/api/patients/${deletePatientTarget.id}?cascadeRecords=${cascadeDeleteRecords ? 'true' : 'false'}`,
        { method: 'DELETE' }
      );
      onPatientDeleted?.(deletePatientTarget.id, cascadeDeleteRecords);
      setQueueNotice(
        `Pasien ${deletePatientTarget.fullName} (${deletePatientTarget.noRm}) berhasil dihapus${
          cascadeDeleteRecords ? ' beserta seluruh riwayat rekam medisnya' : ''
        }.`
      );
      setDeletePatientTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data pasien.');
    } finally {
      setDeletingPatient(false);
    }
  };

  const handleQuickQueueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queuePatient) return;
    setQueueSaving(true);
    setError('');
    try {
      const created = await apiFetch<QueueEntry>('/api/queue', {
        method: 'POST',
        body: JSON.stringify({
          patientId: queuePatient.id,
          poli: queuePoli,
          complaint: queueComplaint || 'Kunjungan ulang / kontrol',
          source: 'walk-in',
        }),
      });
      onQueueAdded?.(created);
      setQueueNotice(
        `${created.patientName} (${queuePatient.noRm}) terdaftar di ${created.poli} dengan No. Antrean ${created.queueNumber} (Kode ${created.bookingCode}).`
      );
      setQueuePatient(null);
      setQueueComplaint('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan pasien ke antrean.');
    } finally {
      setQueueSaving(false);
    }
  };

  const openEditPatientModal = (pat: Patient) => {
    setEditPatientTarget(pat);
    setEpFullName(pat.fullName);
    setEpParentName(pat.parentName || '');
    setEpNik(pat.nik || '');
    setEpIhsNumber(pat.ihsNumber || '');
    setEpBirthDate(pat.birthDate || '1990-01-01');
    setEpGender(pat.gender);
    setEpPhone(pat.phone || '');
    setEpAddress(pat.address || '');
    setEpBloodType(pat.bloodType || '-');
    setEpAllergiesText((pat.allergies || []).join(', '));
    setEpChronicText((pat.chronicConditions || []).join(', '));
    setEpError('');
  };

  const handleSaveEditPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPatientTarget) return;
    setEpSaving(true);
    setEpError('');
    try {
      const updated = await apiFetch<Patient>(`/api/patients/${editPatientTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          fullName: epFullName,
          parentName: epParentName,
          nik: epNik,
          ihsNumber: epIhsNumber || undefined,
          birthDate: epBirthDate,
          gender: epGender,
          phone: epPhone,
          address: epAddress,
          bloodType: epBloodType,
          allergies: epAllergiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          chronicConditions: epChronicText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      if (onPatientUpdated) {
        onPatientUpdated(updated);
      } else {
        onPatientsImported?.(patients.map((p) => (p.id === updated.id ? updated : p)));
      }
      setEditPatientTarget(null);
      setQueueNotice(`Data pasien ${formatPatientFullWithBin(updated)} berhasil diperbarui.`);
    } catch (err) {
      setEpError(err instanceof Error ? err.message : 'Gagal memperbarui data pasien.');
    } finally {
      setEpSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const created = await apiFetch<Patient>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          parentName: parentName.trim() || undefined,
          nik,
          ihsNumber: ihsNumber || undefined,
          birthDate,
          gender,
          phone,
          address,
          bloodType,
          allergies: allergiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          chronicConditions: chronicText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      onPatientCreated(created);
      setShowAdd(false);
      setFullName('');
      setParentName('');
      setNik('');
      setIhsNumber('');
      setPhone('');
      setAddress('');
      setAllergiesText('');
      setChronicText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pasien.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectPatientExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    setImportFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapped = mapRowsToPatients(parsed.records);
      if (mapped.validRows.length === 0) {
        setImportRows([]);
        setImportWarnings(mapped.warnings);
        setImportError(
          'Tidak ditemukan baris pasien yang valid. Pastikan ada kolom "Nama Lengkap" atau "Nama Pasien".'
        );
        return;
      }
      setImportRows(mapped.validRows);
      setImportWarnings(mapped.warnings);
    } catch (err) {
      setImportRows([]);
      setImportWarnings([]);
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const handleConfirmImportPatients = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    setImportError('');
    setImportProgress('');
    const CHUNK_SIZE = 1500;
    const total = importRows.length;
    const totalBatches = Math.max(1, Math.ceil(total / CHUNK_SIZE));
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let latestPatients: Patient[] = patients;

    try {
      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx += 1) {
        const start = batchIdx * CHUNK_SIZE;
        const chunk = importRows.slice(start, start + CHUNK_SIZE);
        const isLast = batchIdx === totalBatches - 1;
        setImportProgress(
          totalBatches > 1
            ? `Mengimpor batch ${batchIdx + 1}/${totalBatches} (${Math.min(
                start + chunk.length,
                total
              ).toLocaleString('id-ID')} / ${total.toLocaleString('id-ID')} baris)...`
            : `Mengimpor ${total.toLocaleString('id-ID')} baris...`
        );
        const res = await apiFetch<{
          insertedCount: number;
          updatedCount: number;
          skippedCount: number;
          errors: string[];
          patients: Patient[];
        }>('/api/patients/import', {
          method: 'POST',
          body: JSON.stringify({
            mode: importMode,
            returnList: isLast,
            rows: chunk,
          }),
        });
        totalInserted += res.insertedCount || 0;
        totalUpdated += res.updatedCount || 0;
        totalSkipped += res.skippedCount || 0;
        if (isLast && Array.isArray(res.patients)) {
          latestPatients = res.patients;
        }
      }

      onPatientsImported?.(latestPatients);
      setShowImportModal(false);
      setImportRows([]);
      setImportFileName('');
      setImportWarnings([]);
      setQueueNotice(
        `Import Excel selesai: ${totalInserted.toLocaleString('id-ID')} pasien baru ditambahkan, ${totalUpdated.toLocaleString('id-ID')} diperbarui, ${totalSkipped.toLocaleString('id-ID')} dilewati.`
      );
      setSubTab('patients');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal mengimpor data pasien.');
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const handleSelectRmExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRmImportError('');
    setRmImportFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapped = mapRowsToMedicalRecords(parsed.records);
      if (mapped.validRows.length === 0) {
        setRmImportRows([]);
        setRmImportWarnings(mapped.warnings);
        setRmImportError(
          'Tidak ditemukan baris rekam medis yang valid. Pastikan ada kolom "Nama Pasien" atau "No. RM".'
        );
        return;
      }
      setRmImportRows(mapped.validRows);
      setRmImportWarnings(mapped.warnings);
    } catch (err) {
      setRmImportRows([]);
      setRmImportWarnings([]);
      setRmImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel / .xls.');
    }
  };

  const handleConfirmImportRecords = async () => {
    if (rmImportRows.length === 0) return;
    setRmImporting(true);
    setRmImportError('');
    setRmImportProgress('');
    const CHUNK_SIZE = 1500;
    const total = rmImportRows.length;
    const totalBatches = Math.max(1, Math.ceil(total / CHUNK_SIZE));
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalCreatedPatients = 0;
    let latestRecords: MedicalRecord[] = records;
    let latestPatients: Patient[] = patients;

    try {
      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx += 1) {
        const start = batchIdx * CHUNK_SIZE;
        const chunk = rmImportRows.slice(start, start + CHUNK_SIZE);
        const isLast = batchIdx === totalBatches - 1;
        setRmImportProgress(
          totalBatches > 1
            ? `Mengimpor batch ${batchIdx + 1}/${totalBatches} (${Math.min(
                start + chunk.length,
                total
              ).toLocaleString('id-ID')} / ${total.toLocaleString('id-ID')} baris)...`
            : `Mengimpor ${total.toLocaleString('id-ID')} baris...`
        );
        const res = await apiFetch<{
          insertedCount: number;
          updatedCount: number;
          skippedCount: number;
          createdPatientsCount?: number;
          errors: string[];
          records: MedicalRecord[];
          patients: Patient[];
        }>('/api/records/import', {
          method: 'POST',
          body: JSON.stringify({
            mode: rmImportMode,
            returnList: isLast,
            rows: chunk,
          }),
        });
        totalInserted += res.insertedCount || 0;
        totalUpdated += res.updatedCount || 0;
        totalSkipped += res.skippedCount || 0;
        totalCreatedPatients += res.createdPatientsCount || 0;
        if (isLast) {
          if (Array.isArray(res.records)) latestRecords = res.records;
          if (Array.isArray(res.patients)) latestPatients = res.patients;
        }
      }

      onRecordsImported?.(latestRecords, latestPatients);
      setShowRmImportModal(false);
      setRmImportRows([]);
      setRmImportFileName('');
      setRmImportWarnings([]);
      setRmNotice(
        `Import Rekam Medis selesai: ${totalInserted.toLocaleString('id-ID')} RM baru, ${totalUpdated.toLocaleString('id-ID')} diperbarui, ${totalSkipped.toLocaleString('id-ID')} dilewati${
          totalCreatedPatients > 0
            ? `, serta ${totalCreatedPatients.toLocaleString('id-ID')} pasien baru otomatis dibuat`
            : ''
        }.`
      );
      setSubTab('records');
    } catch (err) {
      setRmImportError(err instanceof Error ? err.message : 'Gagal mengimpor data rekam medis.');
    } finally {
      setRmImporting(false);
      setRmImportProgress('');
    }
  };

  const detailPatient = detailRecord ? patientById.get(detailRecord.patientId) : undefined;

  return (
    <div className="space-y-4">
      {/* Navigasi Sub-Tab Indeks Pasien vs Manajemen Rekam Medis */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5 no-print">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('patients')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === 'patients'
                ? 'vista-primary-button font-semibold'
                : 'vista-aero-button text-slate-700 dark:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Indeks Pasien ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('records')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === 'records'
                ? 'vista-primary-button font-semibold'
                : 'vista-aero-button text-slate-700 dark:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Daftar Rekam Medis ({records.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportError('');
              setShowImportModal(true);
            }}
            className="vista-aero-button px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            Import Excel Pasien
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrasi Pasien Baru
          </button>
        </div>
      </div>

      {subTab === 'patients' && (
        <>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-lg">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari pasien: Nama, Bin/Nama Ortu, No. RM, NIK, No. HP, atau IHS..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Urutkan:
              </span>
              <select
                aria-label="Urutkan Daftar Pasien"
                value={patientSort}
                onChange={(e) => setPatientSort(e.target.value as PatientSort)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="newest">Terdaftar Terbaru</option>
                <option value="name_asc">Nama Pasien (A - Z)</option>
                <option value="name_desc">Nama Pasien (Z - A)</option>
                <option value="norm_asc">No. RM (Urut Naik)</option>
                <option value="visits_desc">Kunjungan Terbanyak</option>
              </select>
            </div>
          </div>

          {queueNotice && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
              <span>{queueNotice}</span>
              <div className="flex items-center gap-2">
                {onGoToQueue && (
                  <button
                    type="button"
                    onClick={onGoToQueue}
                    className="font-semibold underline cursor-pointer"
                  >
                    Buka Antrean
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQueueNotice(null)}
                  className="cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">No. RM &amp; IHS</th>
                    <th className="py-2.5 px-4">Nama &amp; NIK</th>
                    <th className="py-2.5 px-4">Kontak &amp; Alamat</th>
                    <th className="py-2.5 px-4">Alergi / Kronis</th>
                    <th className="py-2.5 px-4 text-right">Kunjungan / RM</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredPatients.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada pasien yang cocok dengan pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredPatients.map((p) => {
                      const visitCount = visitCountMap.get(p.id) || 0;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-mono tabular-nums">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {p.noRm}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {p.ihsNumber ? `IHS ${p.ihsNumber}` : 'IHS belum terpetakan'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                              {p.fullName}
                              {p.parentName && (
                                <span className="ml-1.5 text-xs font-normal text-teal-700 dark:text-teal-400">
                                  ({formatPatientBinLabel(p)})
                                </span>
                              )}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              NIK {p.nik || '-'} · {p.gender === 'L' ? 'L' : 'P'} · {p.birthDate}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs">
                            <div className="font-mono tabular-nums">{p.phone || '-'}</div>
                            <div className="truncate text-slate-500 dark:text-slate-400">
                              {p.address || '-'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-red-700 dark:text-red-400">
                              {p.allergies.length > 0
                                ? `Alergi: ${p.allergies.join(', ')}`
                                : 'Tidak ada alergi'}
                            </div>
                            {p.chronicConditions.length > 0 && (
                              <div className="text-amber-700 dark:text-amber-400">
                                {p.chronicConditions.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => {
                                setRmSearch(p.noRm);
                                setSubTab('records');
                              }}
                              title="Lihat daftar rekam medis pasien ini"
                              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              {visitCount} RM
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditPatientModal(p)}
                                title="Edit Biodata & Bin / Nama Orang Tua"
                                className="vista-aero-button px-2 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQueuePatient(p);
                                  setQueuePoli(CLINIC_POLIS[0]);
                                  setQueueComplaint('');
                                }}
                                className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <ClipboardPlus className="w-3.5 h-3.5" />
                                Antrean
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenExam(p.id)}
                                className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Stethoscope className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                EMR
                              </button>
                              {canDeletePatients && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletePatientTarget(p);
                                    setCascadeDeleteRecords(true);
                                  }}
                                  title="Hapus Data Pasien (Admin Server)"
                                  className="px-2 py-1.5 rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'records' && (
        <div className="space-y-3">
          {/* Bar Filter, Pencarian & Sortir Rekam Medis */}
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 no-print">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-4 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari multi-kata: Nama/RM, ICD-10, SOAP, area tubuh, obat..."
                  value={rmSearch}
                  onFocus={() => setRmSearchFocused(true)}
                  onBlur={() => setTimeout(() => setRmSearchFocused(false), 160)}
                  onChange={(e) => setRmSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                {rmSearch && (
                  <button
                    type="button"
                    aria-label="Bersihkan kata kunci pencarian RM"
                    onClick={() => setRmSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {rmSearchFocused &&
                  rmSearch.trim().length > 0 &&
                  (rmSearchSuggestions.patients.length > 0 ||
                    rmSearchSuggestions.icds.length > 0 ||
                    rmSearchSuggestions.drugs.length > 0) && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg max-h-72 overflow-y-auto p-2 space-y-2 text-xs">
                      {rmSearchSuggestions.patients.length > 0 && (
                        <div>
                          <div className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Pasien
                          </div>
                          {rmSearchSuggestions.patients.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setRmSearch(p.noRm);
                                setRmSearchFocused(false);
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-teal-50 dark:hover:bg-teal-950/40 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {formatPatientFullWithBin(p)}
                              </span>
                              <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400 shrink-0">
                                {p.noRm}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {rmSearchSuggestions.icds.length > 0 && (
                        <div>
                          <div className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Diagnosis ICD-10
                          </div>
                          {rmSearchSuggestions.icds.map((icd) => (
                            <button
                              key={icd.code}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setRmSearch(icd.code);
                                setRmSearchFocused(false);
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-teal-50 dark:hover:bg-teal-950/40 flex items-center gap-2 cursor-pointer"
                            >
                              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                                {icd.code}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300 truncate">
                                {icd.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {rmSearchSuggestions.drugs.length > 0 && (
                        <div>
                          <div className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Obat / Terapi
                          </div>
                          {rmSearchSuggestions.drugs.map((drug) => (
                            <button
                              key={drug}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setRmSearch(drug);
                                setRmSearchFocused(false);
                              }}
                              className="w-full text-left px-2 py-1.5 rounded hover:bg-teal-50 dark:hover:bg-teal-950/40 text-slate-800 dark:text-slate-200 truncate cursor-pointer"
                            >
                              {drug}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter Poli"
                  value={rmPoliFilter}
                  onChange={(e) => setRmPoliFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Semua Poli</option>
                  {CLINIC_POLIS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter Status SATUSEHAT"
                  value={rmStatusFilter}
                  onChange={(e) =>
                    setRmStatusFilter(e.target.value as 'ALL' | 'terkirim' | 'belum' | 'gagal')
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">SATUSEHAT: Semua</option>
                  <option value="terkirim">Terkirim</option>
                  <option value="belum">Belum Kirim</option>
                  <option value="gagal">Gagal</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="Tanggal Mulai"
                  value={rmDateFrom}
                  onChange={(e) => {
                    setRmDateFrom(e.target.value);
                    setRmDatePreset('custom');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="Tanggal Selesai"
                  value={rmDateTo}
                  onChange={(e) => {
                    setRmDateTo(e.target.value);
                    setRmDatePreset('custom');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Preset Rentang Tanggal & Filter Klinis Cepat */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400 mr-1">Periode:</span>
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'today', label: 'Hari Ini' },
                    { id: '7d', label: '7 Hari' },
                    { id: 'month', label: 'Bulan Ini' },
                    { id: 'year', label: 'Tahun Ini' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyRmDatePreset(preset.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      rmDatePreset === preset.id
                        ? 'vista-primary-button'
                        : 'vista-aero-button text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400 mr-1">Filter Cepat:</span>
                <button
                  type="button"
                  onClick={() => setRmTraumaOnly((v) => !v)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    rmTraumaOnly
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Trauma/Cedera ({traumaRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRmVisualFilter((prev) => (prev === 'has_photos' ? 'ALL' : 'has_photos'))
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                    rmVisualFilter === 'has_photos'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Camera className="w-3 h-3" />
                  Foto Klinis ({photoRecordsCount})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRmVisualFilter((prev) => (prev === 'has_markers' ? 'ALL' : 'has_markers'))
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                    rmVisualFilter === 'has_markers'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  Penanda Tubuh ({markerRecordsCount})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRmStatusFilter((prev) => (prev === 'belum' ? 'ALL' : 'belum'))
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    rmStatusFilter === 'belum'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Belum SATUSEHAT
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">Sortir RM:</span>
                <select
                  aria-label="Urutkan Rekam Medis"
                  value={rmSort}
                  onChange={(e) => setRmSort(e.target.value as RecordSort)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="date_desc">Tanggal Kunjungan (Terbaru)</option>
                  <option value="date_asc">Tanggal Kunjungan (Terlama)</option>
                  <option value="name_asc">Nama Pasien (A - Z)</option>
                  <option value="name_desc">Nama Pasien (Z - A)</option>
                  <option value="norm_asc">No. RM (Urut Naik)</option>
                  <option value="poli_asc">Poli Tujuan (A - Z)</option>
                  <option value="icd_asc">Kode ICD-10 (A - Z)</option>
                  <option value="rx_desc">Jumlah Resep (Terbanyak)</option>
                </select>
                {(rmSearch ||
                  rmPoliFilter !== 'ALL' ||
                  rmStatusFilter !== 'ALL' ||
                  rmDateFrom ||
                  rmDateTo ||
                  rmTraumaOnly ||
                  rmVisualFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setRmSearch('');
                      setRmPoliFilter('ALL');
                      setRmStatusFilter('ALL');
                      setRmDateFrom('');
                      setRmDateTo('');
                      setRmDatePreset('all');
                      setRmTraumaOnly(false);
                      setRmVisualFilter('ALL');
                    }}
                    className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Filter
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Menampilkan {filteredRecords.length} dari {records.length} RM
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRmImportError('');
                    setShowRmImportModal(true);
                  }}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Import RM (.xls / .xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadMedicalRecordsXls(
                      filteredRecords,
                      patients,
                      rmTraumaOnly ? 'Rekam_Medis_Trauma' : 'Rekam_Medis_Klinik'
                    );
                    setRmNotice(
                      `File Excel (.xls) berisi ${filteredRecords.length} rekam medis berhasil diunduh.`
                    );
                  }}
                  disabled={filteredRecords.length === 0}
                  className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel (.xls)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadMedicalRecordsXls(traumaRecords, patients, 'Rekam_Medis_Trauma');
                    setRmNotice(
                      `File Excel Trauma (.xls) berisi ${traumaRecords.length} kasus trauma/cedera berhasil diunduh.`
                    );
                  }}
                  disabled={traumaRecords.length === 0}
                  title="Export khusus kasus trauma / cedera (ICD-10 S/T & keluhan trauma)"
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  Export Trauma (.xls)
                </button>
                <button
                  type="button"
                  onClick={handleExportFilteredCsv}
                  disabled={filteredRecords.length === 0}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  CSV
                </button>
              </div>
            </div>
          </div>

          {rmNotice && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2 no-print">
              <span>{rmNotice}</span>
              <button
                type="button"
                onClick={() => setRmNotice(null)}
                className="cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bar Aksi Massal */}
          {selectedRecordIds.length > 0 && (
            <div className="p-2.5 px-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
              <span className="font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
                {selectedRecordIds.length} Rekam Medis dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRecordIds([])}
                  className="vista-aero-button px-2.5 py-1 rounded-md text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Bersihkan Pilihan
                </button>
                {canEditOrDeleteRecords && (
                  <button
                    type="button"
                    onClick={() => setShowBulkDeleteModal(true)}
                    className="px-3 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({selectedRecordIds.length})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Tabel Daftar Rekam Medis */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua rekam medis yang tampil"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="rounded cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('date_asc', 'date_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Tanggal {renderSortIcon('date_asc', 'date_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('name_asc', 'name_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Pasien {renderSortIcon('name_asc', 'name_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('norm_asc', 'norm_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        No. RM {renderSortIcon('norm_asc', 'norm_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('poli_asc', 'poli_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Poli &amp; Dokter {renderSortIcon('poli_asc', 'poli_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('icd_asc', 'icd_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        ICD-10 &amp; Diagnosis {renderSortIcon('icd_asc', 'icd_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => toggleHeaderSort('rx_asc', 'rx_desc')}
                        className="font-medium hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Resep {renderSortIcon('rx_asc', 'rx_desc')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada rekam medis yang sesuai filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec) => {
                      const pat = patientById.get(rec.patientId);
                      const checked = selectedRecordIds.includes(rec.id);
                      return (
                        <tr
                          key={rec.id}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                            checked ? 'bg-teal-50/50 dark:bg-teal-950/20' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Pilih RM ${rec.id}`}
                              checked={checked}
                              onChange={() => toggleSelectRecord(rec.id)}
                              className="rounded cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                            <div>{rec.visitDate.slice(0, 10)}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.visitDate.slice(11, 16)} · {rec.satusehatStatus}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {pat?.fullName || rec.patientId}
                              {pat?.parentName && (
                                <span className="ml-1 text-[11px] font-normal text-teal-700 dark:text-teal-400">
                                  ({formatPatientBinLabel(pat)})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                              S: {rec.subjective}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                            {pat?.noRm || '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {rec.poli}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.doctorName}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                              {rec.icd10Code}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
                              {rec.icd10Name}
                            </div>
                            {((rec.examPhotos?.length || 0) > 0 ||
                              (rec.bodyMarkers?.length || 0) > 0) && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 font-mono">
                                {(rec.examPhotos?.length || 0) > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-sky-700 dark:text-sky-400">
                                    <Camera className="w-3 h-3" />
                                    {rec.examPhotos?.length} Foto
                                  </span>
                                )}
                                {(rec.bodyMarkers?.length || 0) > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                                    <MapPin className="w-3 h-3" />
                                    {rec.bodyMarkers?.length} Pin
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                            {rec.prescriptions.length} item
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailRecord(rec)}
                                title="Lihat Detail & Cetak Rekam Medis"
                                className="vista-aero-button px-2 py-1 rounded-md text-xs text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                Detail
                              </button>
                              {canEditOrDeleteRecords && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(rec)}
                                  title="Edit SOAP & Diagnosis Rekam Medis"
                                  className="vista-aero-button px-2 py-1 rounded-md text-xs text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenExam(rec.patientId)}
                                title="Buka di Workspace Pemeriksaan 1-Tab"
                                className="vista-aero-button px-2 py-1 rounded-md text-xs text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Stethoscope className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                EMR
                              </button>
                              {canEditOrDeleteRecords && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteRecordTarget(rec)}
                                  title="Hapus Rekam Medis"
                                  className="px-2 py-1 rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail & Cetak Rekam Medis */}
      {detailRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                Detail Rekam Medis · {formatPatientFullWithBin(detailPatient, detailRecord.patientId)}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Ukuran Kertas Cetak RM"
                  value={rmPrintMode}
                  onChange={(e) => setRmPrintMode(e.target.value as 'a4' | ThermalPaperWidth)}
                  className="px-2 py-1 rounded text-[11px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                >
                  <option value="a4">Kertas A4</option>
                  <option value="58">Thermal 58mm</option>
                  <option value="80">Thermal 80mm</option>
                </select>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Printer Biasa
                </button>
                <button
                  type="button"
                  disabled={btPrintBusy}
                  onClick={async () => {
                    if (!settings) return;
                    setBtPrintBusy(true);
                    setBtPrintMsg(null);
                    try {
                      await printMedicalRecordSummaryBluetooth(detailRecord, detailPatient, settings);
                      setBtPrintMsg('Ringkasan RM terkirim ke printer Bluetooth.');
                    } catch (err) {
                      setBtPrintMsg(err instanceof Error ? err.message : 'Gagal mencetak ke printer Bluetooth.');
                    } finally {
                      setBtPrintBusy(false);
                    }
                  }}
                  className="vista-primary-button px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {btPrintBusy ? 'Mencetak...' : 'Bluetooth'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailRecord(null);
                    setBtPrintMsg(null);
                  }}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {btPrintMsg && (
              <div className="px-4 py-2 bg-teal-50 dark:bg-teal-950/50 border-b border-teal-200 dark:border-teal-800 text-[11px] text-teal-800 dark:text-teal-300 no-print">
                {btPrintMsg}
              </div>
            )}
            <div
              className={`p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-3.5 text-xs print-sheet ${
                rmPrintMode === '58'
                  ? 'print-thermal-58'
                  : rmPrintMode === '80'
                    ? 'print-thermal-80'
                    : ''
              }`}
            >
              {settings && (
                <div className="border-b-2 border-slate-800 dark:border-slate-700 pb-2.5 flex items-center gap-3">
                  <img
                    src={settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                    alt={settings.clinicName}
                    className="w-12 h-12 rounded object-contain border border-slate-200 bg-white shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-display text-sm font-bold uppercase text-slate-900 dark:text-white">
                      {settings.clinicName}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {settings.clinicAddress}, {settings.city} · Telp {settings.phone}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-700 dark:text-slate-300 shrink-0">
                    <div className="font-bold">RINGKASAN REKAM MEDIS</div>
                    <div>{detailPatient?.noRm || '-'}</div>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] text-slate-500">Pasien / Bin / No. RM</div>
                  <div className="font-sans font-semibold text-slate-900 dark:text-white">
                    {formatPatientFullWithBin(detailPatient, detailRecord.patientId)} ({detailPatient?.noRm || '-'})
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Tgl Kunjungan</div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {detailRecord.visitDate.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Poli &amp; Dokter</div>
                  <div className="font-sans font-semibold text-slate-900 dark:text-white">
                    {detailRecord.poli} · {detailRecord.doctorName}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Diagnosis ICD-10</div>
                  <div className="font-semibold text-teal-700 dark:text-teal-400">
                    {detailRecord.icd10Code} · {detailRecord.icd10Name}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-mono tabular-nums grid grid-cols-4 sm:grid-cols-7 gap-2">
                <div>TD: {detailRecord.vitals.systolic}/{detailRecord.vitals.diastolic}</div>
                <div>Nadi: {detailRecord.vitals.heartRate}</div>
                <div>Suhu: {detailRecord.vitals.temperature}°C</div>
                <div>RR: {detailRecord.vitals.respiratoryRate}</div>
                <div>BB: {detailRecord.vitals.weightKg}kg</div>
                <div>TB: {detailRecord.vitals.heightCm}cm</div>
                <div>SpO2: {detailRecord.vitals.spo2}%</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Subjektif (S)
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {detailRecord.subjective}
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Objektif (O)
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {detailRecord.objective}
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Assessment (A)
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {detailRecord.assessmentNote}
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Plan (P)
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {detailRecord.planNote}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Resep Obat ({detailRecord.prescriptions.length} item)
                </div>
                {detailRecord.prescriptions.length === 0 ? (
                  <p className="text-slate-500">Tidak ada resep obat.</p>
                ) : (
                  <ul className="space-y-1">
                    {detailRecord.prescriptions.map((rx, idx) => (
                      <li key={`${rx.drugName}-${idx}`} className="flex justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {rx.drugName} ({rx.dosage})
                        </span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {rx.instructions} · Qty {rx.quantity} {rx.unit} · {rx.notes || '-'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {((detailRecord.examPhotos?.length || 0) > 0 ||
                (detailRecord.bodyMarkers?.length || 0) > 0) && (
                <div className="space-y-3">
                  {(detailRecord.examPhotos?.length || 0) > 0 && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        Foto Hasil Pemeriksaan ({detailRecord.examPhotos?.length})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {detailRecord.examPhotos?.map((photo) => (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => setDetailLightboxPhoto(photo)}
                            className="text-left rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800/50 hover:border-teal-600 cursor-pointer group"
                          >
                            <div className="relative h-24 w-full bg-slate-200 dark:bg-slate-900">
                              <img
                                src={photo.dataUrl}
                                alt={photo.title}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute right-1.5 bottom-1.5 p-1 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity no-print">
                                <Maximize2 className="w-3 h-3" />
                              </span>
                            </div>
                            <div className="p-2">
                              <div className="font-semibold text-slate-900 dark:text-white truncate">
                                {photo.title}
                              </div>
                              {photo.notes && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {photo.notes}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(detailRecord.bodyMarkers?.length || 0) > 0 && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                        Penanda Wilayah Tubuh ({detailRecord.bodyMarkers?.length} titik)
                      </div>
                      <BodyRegionDiagram
                        markers={detailRecord.bodyMarkers || []}
                        onChange={() => {}}
                        readOnly
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Foto Hasil Pemeriksaan */}
      {detailLightboxPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={() => setDetailLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {detailLightboxPhoto.title}
              </span>
              <button
                type="button"
                onClick={() => setDetailLightboxPhoto(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-900 flex flex-col items-center justify-center gap-2 overflow-auto">
              <img
                src={detailLightboxPhoto.dataUrl}
                alt={detailLightboxPhoto.title}
                className="max-h-[70vh] w-auto rounded border border-slate-700 object-contain"
              />
              {detailLightboxPhoto.notes && (
                <p className="text-xs text-slate-200 text-center">{detailLightboxPhoto.notes}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit SOAP Rekam Medis */}
      {editRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Edit Rekam Medis · {patientById.get(editRecord.patientId)?.fullName || editRecord.id}
              </span>
              <button
                type="button"
                onClick={() => setEditRecord(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditRecord} className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-3 text-xs">
              {editError && (
                <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Poli Pemeriksaan
                  </label>
                  <select
                    value={editPoli}
                    onChange={(e) => setEditPoli(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {CLINIC_POLIS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dokter Pemeriksa
                  </label>
                  <input
                    type="text"
                    required
                    value={editDoctorName}
                    onChange={(e) => setEditDoctorName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Subjektif (S)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={editSubjective}
                    onChange={(e) => setEditSubjective(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Objektif (O)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={editObjective}
                    onChange={(e) => setEditObjective(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Sis</label>
                  <input
                    type="number"
                    value={editVitals.systolic}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, systolic: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Dia</label>
                  <input
                    type="number"
                    value={editVitals.diastolic}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, diastolic: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Nadi</label>
                  <input
                    type="number"
                    value={editVitals.heartRate}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, heartRate: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Suhu</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editVitals.temperature}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, temperature: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">RR</label>
                  <input
                    type="number"
                    value={editVitals.respiratoryRate}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, respiratoryRate: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">BB</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editVitals.weightKg}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, weightKg: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">TB</label>
                  <input
                    type="number"
                    value={editVitals.heightCm}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, heightCm: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">SpO2</label>
                  <input
                    type="number"
                    value={editVitals.spo2}
                    onChange={(e) =>
                      setEditVitals((v) => ({ ...v, spo2: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih Cepat ICD-10
                  </label>
                  <select
                    value={editIcdCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setEditIcdCode(code);
                      const found = COMMON_ICD10.find((c) => c.code === code);
                      if (found) setEditIcdName(found.name);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {!COMMON_ICD10.some((c) => c.code === editIcdCode) && (
                      <option value={editIcdCode}>{editIcdCode}</option>
                    )}
                    {COMMON_ICD10.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode ICD-10
                  </label>
                  <input
                    type="text"
                    required
                    value={editIcdCode}
                    onChange={(e) => setEditIcdCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Diagnosis
                  </label>
                  <input
                    type="text"
                    required
                    value={editIcdName}
                    onChange={(e) => setEditIcdName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Assessment (A)
                  </label>
                  <textarea
                    rows={2}
                    value={editAssessment}
                    onChange={(e) => setEditAssessment(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Plan (P)
                  </label>
                  <textarea
                    rows={2}
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditRecord(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Perubahan RM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus 1 Rekam Medis */}
      {deleteRecordTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Hapus Rekam Medis
              </span>
              <button
                type="button"
                onClick={() => setDeleteRecordTarget(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                Anda akan menghapus rekam medis kunjungan{' '}
                <strong className="font-mono">{deleteRecordTarget.visitDate.slice(0, 10)}</strong>{' '}
                milik{' '}
                <strong>
                  {patientById.get(deleteRecordTarget.patientId)?.fullName ||
                    deleteRecordTarget.patientId}
                </strong>{' '}
                ({deleteRecordTarget.icd10Code} · {deleteRecordTarget.poli}). Tindakan ini permanen.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteRecordTarget(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingRecord}
                  onClick={() => void handleConfirmDeleteRecord()}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {deletingRecord ? 'Menghapus...' : 'Ya, Hapus Rekam Medis'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Massal Rekam Medis */}
      {showBulkDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Hapus Massal Rekam Medis
              </span>
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                Anda akan menghapus permanen{' '}
                <strong className="tabular-nums">{selectedRecordIds.length} Rekam Medis</strong>{' '}
                yang terpilih. Pastikan Anda sudah membuat backup data sebelum melanjutkan.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleConfirmBulkDelete()}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {bulkDeleting ? 'Menghapus...' : `Hapus ${selectedRecordIds.length} RM`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pasien (Admin Server) */}
      {deletePatientTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Hapus Data Pasien
              </span>
              <button
                type="button"
                onClick={() => setDeletePatientTarget(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                Hapus pasien <strong>{deletePatientTarget.fullName}</strong> (No. RM{' '}
                <span className="font-mono">{deletePatientTarget.noRm}</span>)? Pasien ini memiliki{' '}
                <strong className="tabular-nums">
                  {visitCountMap.get(deletePatientTarget.id) || 0}
                </strong>{' '}
                catatan rekam medis.
              </p>
              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cascadeDeleteRecords}
                  onChange={(e) => setCascadeDeleteRecords(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  Ikut hapus seluruh riwayat rekam medis pasien ini secara permanen
                </span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletePatientTarget(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingPatient}
                  onClick={() => void handleConfirmDeletePatient()}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {deletingPatient ? 'Menghapus...' : 'Ya, Hapus Pasien'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Registrasi Pasien Baru */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Registrasi Pasien Baru
              </span>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 bg-white dark:bg-slate-900 space-y-3.5">
              {error && (
                <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bin / Binti (Nama Orang Tua)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: H. Mulyono"
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    NIK (16 Digit)
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tgl Lahir
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gender
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gol. Darah
                  </label>
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {['A', 'B', 'AB', 'O', '-'].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    No. HP
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    No. IHS SATUSEHAT (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: P1000482910"
                    value={ihsNumber}
                    onChange={(e) => setIhsNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Alamat Domisili
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Riwayat Alergi (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Penisilin, Udang"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Penyakit Kronis (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Hipertensi, Diabetes"
                    value={chronicText}
                    onChange={(e) => setChronicText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pasien'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Daftarkan Kembali Pasien Lama ke Antrean */}
      {queuePatient && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Daftarkan Pasien Lama ke Antrean
              </span>
              <button
                type="button"
                onClick={() => setQueuePatient(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleQuickQueueSubmit}
              className="p-5 bg-white dark:bg-slate-900 space-y-3.5 text-xs"
            >
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  {formatPatientFullWithBin(queuePatient)}
                </div>
                <div className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                  {queuePatient.noRm} · NIK {queuePatient.nik || '-'} · HP{' '}
                  {queuePatient.phone || '-'}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Poli Tujuan
                </label>
                <select
                  value={queuePoli}
                  onChange={(e) => setQueuePoli(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {CLINIC_POLIS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Keluhan Kunjungan Hari Ini
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Kontrol hipertensi / demam sejak kemarin"
                  value={queueComplaint}
                  onChange={(e) => setQueueComplaint(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQueuePatient(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={queueSaving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {queueSaving ? 'Mendaftarkan...' : 'Masukkan ke Antrean'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Import Data Pasien dari Excel */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Import Data Pasien dari File Excel (.xlsx / .xls / .csv · Unlimited)
              </span>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Format Kolom Excel Pasien
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Kolom yang didukung: No RM, Nama Lengkap (wajib), Bin / Nama Orang Tua, NIK, Tgl Lahir, Gender (L/P), No HP, Alamat, Gol Darah, Alergi, Penyakit Kronis, No IHS.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadPatientsExcel(patients, true)}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Template .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadPatientsExcel(patients, false)}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                    Export Pasien .xlsx
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih File Excel (.xlsx, .xls, atau .csv — Unlimited baris)
                  </label>
                  <input
                    type="file"
                    accept=".xlsx,.xlsm,.xls,.csv"
                    onChange={(e) => void handleSelectPatientExcel(e)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
                  />
                  {importFileName && (
                    <div className="text-[11px] text-slate-500 mt-1">
                      File: {importFileName} · {importRows.length.toLocaleString('id-ID')} baris siap impor
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jika No. RM / NIK Sudah Terdaftar
                  </label>
                  <select
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'skip' | 'update')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="skip">Lewati (Jangan timpa pasien lama)</option>
                    <option value="update">Perbarui data pasien lama sesuai Excel</option>
                  </select>
                </div>
              </div>

              {importError && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                  {importError}
                </div>
              )}

              {importWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-semibold">
                    {importWarnings.length} baris dilewati saat pembacaan:
                  </div>
                  <div className="max-h-20 overflow-y-auto text-[11px]">
                    {importWarnings.slice(0, 8).map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {importRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 flex justify-between">
                    <span>Pratinjau Data Pasien ({importRows.length} baris)</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      Menampilkan maks. 8 baris pertama
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-1.5 px-2.5">No. RM</th>
                          <th className="py-1.5 px-2.5">Nama Lengkap</th>
                          <th className="py-1.5 px-2.5">Bin / Orang Tua</th>
                          <th className="py-1.5 px-2.5">NIK</th>
                          <th className="py-1.5 px-2.5">Tgl Lahir</th>
                          <th className="py-1.5 px-2.5">L/P</th>
                          <th className="py-1.5 px-2.5">No. HP</th>
                          <th className="py-1.5 px-2.5">Alamat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {importRows.slice(0, 8).map((r, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500">
                              {r.noRm || '(Otomatis)'}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-white">
                              {r.fullName}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                              {r.parentName || '-'}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono">{r.nik || '-'}</td>
                            <td className="py-1.5 px-2.5 font-mono">{r.birthDate}</td>
                            <td className="py-1.5 px-2.5">{r.gender}</td>
                            <td className="py-1.5 px-2.5 font-mono">{r.phone || '-'}</td>
                            <td className="py-1.5 px-2.5 truncate max-w-[180px]">
                              {r.address || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importing || importRows.length === 0}
                  onClick={() => void handleConfirmImportPatients()}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {importing
                    ? importProgress || 'Mengimpor...'
                    : `Import ${importRows.length.toLocaleString('id-ID')} Data Pasien`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Import Data Rekam Medis dari Excel / .xls (Unlimited Baris) */}
      {showRmImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Import Data Rekam Medis (.xls / .xlsx / .csv · Unlimited Baris)
              </span>
              <button
                type="button"
                onClick={() => setShowRmImportModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Import Rekam Medis Tanpa Batas Baris (Auto-Batch)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Mendukung file hasil Export <code>.xls</code> aplikasi ini maupun file <code>.xlsx</code> / <code>.csv</code> dengan puluhan ribu baris. Pasien yang belum terdaftar akan otomatis dibuatkan No. RM.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadMedicalRecordsTemplateXlsx()}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Template RM .xlsx
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih File Rekam Medis (.xls, .xlsx, atau .csv — Unlimited)
                  </label>
                  <input
                    type="file"
                    accept=".xls,.xlsx,.xlsm,.csv"
                    onChange={(e) => void handleSelectRmExcel(e)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
                  />
                  {rmImportFileName && (
                    <div className="text-[11px] text-slate-500 mt-1">
                      File: {rmImportFileName} · {rmImportRows.length.toLocaleString('id-ID')} rekam medis siap impor
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jika ID RM / Kunjungan Pasien Sudah Ada
                  </label>
                  <select
                    value={rmImportMode}
                    onChange={(e) =>
                      setRmImportMode(e.target.value as 'skip' | 'update' | 'always_insert')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="skip">Lewati duplikat (tanggal &amp; diagnosis sama)</option>
                    <option value="update">Perbarui rekam medis lama jika cocok</option>
                    <option value="always_insert">Tambahkan semua baris sebagai RM baru</option>
                  </select>
                </div>
              </div>

              {rmImportError && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                  {rmImportError}
                </div>
              )}

              {rmImportWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-semibold">
                    {rmImportWarnings.length.toLocaleString('id-ID')} baris dilewati saat pembacaan:
                  </div>
                  <div className="max-h-20 overflow-y-auto text-[11px]">
                    {rmImportWarnings.slice(0, 8).map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {rmImportRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 flex justify-between">
                    <span>
                      Pratinjau Data Rekam Medis ({rmImportRows.length.toLocaleString('id-ID')} baris)
                    </span>
                    <span className="text-[11px] font-normal text-slate-500">
                      Menampilkan maks. 8 baris pertama
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-1.5 px-2.5">Tgl Kunjungan</th>
                          <th className="py-1.5 px-2.5">No. RM</th>
                          <th className="py-1.5 px-2.5">Nama Pasien</th>
                          <th className="py-1.5 px-2.5">Poli</th>
                          <th className="py-1.5 px-2.5">ICD-10 &amp; Diagnosis</th>
                          <th className="py-1.5 px-2.5">Keluhan / Terapi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {rmImportRows.slice(0, 8).map((r, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500 whitespace-nowrap">
                              {r.visitDate.slice(0, 10)}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500">
                              {r.noRm || '(Otomatis)'}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-white">
                              {r.patientName}
                            </td>
                            <td className="py-1.5 px-2.5">{r.poli}</td>
                            <td className="py-1.5 px-2.5">
                              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                                {r.icd10Code}
                              </span>{' '}
                              {r.icd10Name}
                            </td>
                            <td className="py-1.5 px-2.5 truncate max-w-[200px]">
                              {r.subjective}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRmImportModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={rmImporting || rmImportRows.length === 0}
                  onClick={() => void handleConfirmImportRecords()}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {rmImporting
                    ? rmImportProgress || 'Mengimpor...'
                    : `Import ${rmImportRows.length.toLocaleString('id-ID')} Rekam Medis`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Biodata Pasien & Bin / Nama Orang Tua */}
      {editPatientTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Edit Data Pasien · {editPatientTarget.noRm}
              </span>
              <button
                type="button"
                onClick={() => setEditPatientTarget(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditPatient} className="p-5 bg-white dark:bg-slate-900 space-y-3.5">
              {epError && (
                <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {epError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={epFullName}
                    onChange={(e) => setEpFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bin / Binti (Nama Orang Tua)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: H. Mulyono"
                    value={epParentName}
                    onChange={(e) => setEpParentName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    NIK (16 Digit)
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={epNik}
                    onChange={(e) => setEpNik(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tgl Lahir
                  </label>
                  <input
                    type="date"
                    value={epBirthDate}
                    onChange={(e) => setEpBirthDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gender
                  </label>
                  <select
                    value={epGender}
                    onChange={(e) => setEpGender(e.target.value as 'L' | 'P')}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gol. Darah
                  </label>
                  <select
                    value={epBloodType}
                    onChange={(e) => setEpBloodType(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {['A', 'B', 'AB', 'O', '-'].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    No. HP
                  </label>
                  <input
                    type="tel"
                    value={epPhone}
                    onChange={(e) => setEpPhone(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    No. IHS SATUSEHAT
                  </label>
                  <input
                    type="text"
                    value={epIhsNumber}
                    onChange={(e) => setEpIhsNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Alamat Domisili
                  </label>
                  <input
                    type="text"
                    value={epAddress}
                    onChange={(e) => setEpAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Riwayat Alergi (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={epAllergiesText}
                    onChange={(e) => setEpAllergiesText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Penyakit Kronis (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={epChronicText}
                    onChange={(e) => setEpChronicText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditPatientTarget(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={epSaving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {epSaving ? 'Menyimpan...' : 'Simpan Perubahan Pasien'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
