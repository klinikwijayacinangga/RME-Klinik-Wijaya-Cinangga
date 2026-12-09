import React, { useMemo, useState } from 'react';
import {
  BriefcaseMedical,
  CalendarCheck2,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ImagePlus,
  LogIn,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { resizeImageFileToDataUrl } from '../lib/imageUtils.ts';
import {
  STAFF_MEDIS_PROFESSIONS,
  STAFF_NON_MEDIS_PROFESSIONS,
} from '../modules/registry.ts';
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClinicSettings,
  DailyStaffFeeEntry,
  StaffCategory,
  StaffMember,
} from '../types/clinic.ts';

interface StaffServicesViewProps {
  staffMembers: StaffMember[];
  staffFeeLogs: DailyStaffFeeEntry[];
  attendanceLogs: AttendanceRecord[];
  settings: ClinicSettings;
  onStaffUpdated: (members: StaffMember[], feeLogs: DailyStaffFeeEntry[]) => void;
  onAttendanceUpdated: (logs: AttendanceRecord[]) => void;
}

function formatRp(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

const ATT_STATUS_LABEL: Record<AttendanceStatus, string> = {
  hadir: 'Hadir Tepat Waktu',
  terlambat: 'Terlambat',
  izin: 'Izin',
  sakit: 'Sakit',
  cuti: 'Cuti',
};

const ATT_STATUS_COLOR: Record<AttendanceStatus, string> = {
  hadir: 'text-emerald-700 dark:text-emerald-400',
  terlambat: 'text-amber-700 dark:text-amber-400',
  izin: 'text-sky-700 dark:text-sky-400',
  sakit: 'text-rose-700 dark:text-rose-400',
  cuti: 'text-slate-600 dark:text-slate-300',
};

function StaffAvatar({ member, size = 'md' }: { member?: StaffMember; size?: 'sm' | 'md' | 'lg' }) {
  const cls =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-14 h-14 text-base'
      : 'w-9 h-9 text-xs';
  if (member?.photoDataUrl) {
    return (
      <img
        src={member.photoDataUrl}
        alt={member.nama}
        className={`${cls} rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
      />
    );
  }
  const initials = (member?.nama || '?')
    .replace(/^(dr\.|drg\.|ns\.)\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
  return (
    <div
      className={`${cls} rounded-lg bg-teal-700/15 dark:bg-teal-400/15 text-teal-800 dark:text-teal-300 border border-teal-700/25 font-display font-bold flex items-center justify-center shrink-0`}
    >
      {initials || 'ST'}
    </div>
  );
}

export const StaffServicesView: React.FC<StaffServicesViewProps> = ({
  staffMembers,
  staffFeeLogs,
  attendanceLogs,
  settings,
  onStaffUpdated,
  onAttendanceUpdated,
}) => {
  const allowPromoAi = settings.featureFlags?.enablePromoStatusAi !== false;
  const [subTab, setSubTab] = useState<'attendance' | 'fees' | 'staff' | 'promo'>('attendance');
  const [catFilter, setCatFilter] = useState<'all' | StaffCategory>('all');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Quick Clock-In Bar State
  const [clockStaffId, setClockStaffId] = useState(staffMembers[0]?.id || '');
  const [clockShift, setClockShift] = useState<AttendanceRecord['shift']>('Pagi');
  const [clockNote, setClockNote] = useState('');

  // Leave / Izin / Sakit / Cuti Modal
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveStaffId, setLeaveStaffId] = useState(staffMembers[0]?.id || '');
  const [leaveDate, setLeaveDate] = useState(new Date().toISOString().slice(0, 10));
  const [leaveShift, setLeaveShift] = useState<AttendanceRecord['shift']>('Pagi');
  const [leaveStatus, setLeaveStatus] = useState<AttendanceStatus>('izin');
  const [leaveNote, setLeaveNote] = useState('');

  // Add/Edit Staff Member Modal
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [nama, setNama] = useState('');
  const [kategori, setKategori] = useState<StaffCategory>('medis');
  const [profesi, setProfesi] = useState<string>(STAFF_MEDIS_PROFESSIONS[0]);
  const [sipOrStr, setSipOrStr] = useState('');
  const [noHp, setNoHp] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [jasaHarian, setJasaHarian] = useState(150000);
  const [jasaPerTindakan, setJasaPerTindakan] = useState(10000);
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffMember | null>(null);
  const [deletingStaff, setDeletingStaff] = useState(false);

  // Daily Fee Entry Modal
  const [showFeeModal, setShowFeeModal] = useState(false);
  const [feeDate, setFeeDate] = useState(new Date().toISOString().slice(0, 10));
  const [feeStaffId, setFeeStaffId] = useState(staffMembers[0]?.id || '');
  const [feeShift, setFeeShift] = useState<DailyStaffFeeEntry['shift']>('Pagi');
  const [feeDailyRate, setFeeDailyRate] = useState(staffMembers[0]?.jasaHarian || 0);
  const [feePatientCount, setFeePatientCount] = useState(0);
  const [feeActionRate, setFeeActionRate] = useState(staffMembers[0]?.jasaPerTindakan || 0);
  const [feeBonus, setFeeBonus] = useState(0);
  const [feeNote, setFeeNote] = useState('');
  const [feeMarkPaid, setFeeMarkPaid] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  const onDutyTodayIds = useMemo(() => {
    const ids = attendanceLogs
      .filter((a) => a.tanggal === today && (a.status === 'hadir' || a.status === 'terlambat'))
      .map((a) => a.staffId);
    const unique = Array.from(new Set(ids));
    if (unique.length > 0) return unique.slice(0, 6);
    return staffMembers.filter((s) => s.aktif).slice(0, 4).map((s) => s.id);
  }, [attendanceLogs, staffMembers, today]);

  // AI WA Status Promo Poster State
  const [promoStaffIds, setPromoStaffIds] = useState<string[]>(onDutyTodayIds);
  const [promoAspectRatio, setPromoAspectRatio] = useState<'9:16' | '3:4' | '1:1'>('9:16');
  const [promoHeadline, setPromoHeadline] = useState(
    `Tim Medis Siaga Hari Ini di ${settings.clinicName}`
  );
  const [promoNotes, setPromoNotes] = useState(
    'Pemeriksaan Dokter Umum, Gigi, KIA, Laboratorium Cepat & Apotek Lengkap — Daftar Mudah via WhatsApp!'
  );
  const [promoHours, setPromoHours] = useState('Buka Setiap Hari · 07.00 - 21.00 WIB');
  const [promoContact, setPromoContact] = useState(
    `Daftar WA: ${settings.whatsappNumber || settings.phone || '-'}`
  );
  const [generatingPoster, setGeneratingPoster] = useState(false);
  const [posterResult, setPosterResult] = useState<{
    imageDataUrl: string;
    captionText: string;
    modelUsed: string;
    staffCount: number;
  } | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const staffById = useMemo(() => new Map(staffMembers.map((s) => [s.id, s])), [staffMembers]);

  const attendanceTodayStats = useMemo(() => {
    const todayLogs = attendanceLogs.filter((a) => a.tanggal === today);
    return {
      hadir: todayLogs.filter((a) => a.status === 'hadir').length,
      terlambat: todayLogs.filter((a) => a.status === 'terlambat').length,
      tidakMasuk: todayLogs.filter((a) => ['izin', 'sakit', 'cuti'].includes(a.status)).length,
    };
  }, [attendanceLogs, today]);

  const monthlyRecap = useMemo(() => {
    return staffMembers.map((m) => {
      const logs = attendanceLogs.filter(
        (a) => a.staffId === m.id && a.tanggal.startsWith(currentMonth)
      );
      return {
        staff: m,
        hadir: logs.filter((a) => a.status === 'hadir').length,
        terlambat: logs.filter((a) => a.status === 'terlambat').length,
        izinSakitCuti: logs.filter((a) => ['izin', 'sakit', 'cuti'].includes(a.status)).length,
        totalShift: logs.length,
      };
    });
  }, [staffMembers, attendanceLogs, currentMonth]);

  const handleClockIn = async () => {
    const targetId = clockStaffId || staffMembers[0]?.id;
    if (!targetId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const rec = await apiFetch<AttendanceRecord>('/api/attendance/clock-in', {
        method: 'POST',
        body: JSON.stringify({
          staffId: targetId,
          shift: clockShift,
          keterangan: clockNote,
        }),
      });
      onAttendanceUpdated([rec, ...attendanceLogs]);
      setClockNote('');
      setFeedback({
        type: 'ok',
        text: `Absen masuk ${rec.nama} pukul ${rec.jamMasuk} (${ATT_STATUS_LABEL[rec.status]}) berhasil dicatat.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen masuk.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClockOut = async (id: string) => {
    setFeedback(null);
    try {
      const updated = await apiFetch<AttendanceRecord>(`/api/attendance/${id}/clock-out`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      onAttendanceUpdated(attendanceLogs.map((a) => (a.id === id ? updated : a)));
      setFeedback({
        type: 'ok',
        text: `Absen pulang ${updated.nama} tercatat pukul ${updated.jamPulang}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen pulang.',
      });
    }
  };

  const handleSyncToFee = async (id: string) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{
        attendance: AttendanceRecord;
        feeEntry: DailyStaffFeeEntry;
      }>(`/api/attendance/${id}/sync-fee`, { method: 'POST' });
      onAttendanceUpdated(attendanceLogs.map((a) => (a.id === id ? res.attendance : a)));
      const exists = staffFeeLogs.some((f) => f.id === res.feeEntry.id);
      if (!exists) {
        onStaffUpdated(staffMembers, [res.feeEntry, ...staffFeeLogs]);
      }
      setFeedback({
        type: 'ok',
        text: `Absensi ${res.attendance.nama} disinkronkan ke Rekap Jasa Harian (${formatRp(res.feeEntry.totalJasa)}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan absensi ke jasa harian.',
      });
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = leaveStaffId || staffMembers[0]?.id;
    if (!targetId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const rec = await apiFetch<AttendanceRecord>('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          staffId: targetId,
          tanggal: leaveDate,
          shift: leaveShift,
          status: leaveStatus,
          jamMasuk: '-',
          keterangan: leaveNote,
        }),
      });
      onAttendanceUpdated([rec, ...attendanceLogs]);
      setShowLeaveModal(false);
      setLeaveNote('');
      setFeedback({
        type: 'ok',
        text: `Catatan ${ATT_STATUS_LABEL[rec.status]} untuk ${rec.nama} (${rec.tanggal}) tersimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat izin/cuti.',
      });
    } finally {
      setSaving(false);
    }
  };

  const openNewStaff = (defaultKat: StaffCategory = 'medis') => {
    setEditingStaff(null);
    setNama('');
    setKategori(defaultKat);
    setProfesi(
      defaultKat === 'medis' ? STAFF_MEDIS_PROFESSIONS[0] : STAFF_NON_MEDIS_PROFESSIONS[0]
    );
    setSipOrStr('');
    setNoHp('');
    setPhotoDataUrl(undefined);
    setJasaHarian(defaultKat === 'medis' ? 150000 : 90000);
    setJasaPerTindakan(defaultKat === 'medis' ? 10000 : 0);
    setShowStaffModal(true);
  };

  const openEditStaff = (member: StaffMember) => {
    setEditingStaff(member);
    setNama(member.nama);
    setKategori(member.kategori);
    setProfesi(member.profesi);
    setSipOrStr(member.sipOrStr || '');
    setNoHp(member.noHp);
    setPhotoDataUrl(member.photoDataUrl);
    setJasaHarian(member.jasaHarian);
    setJasaPerTindakan(member.jasaPerTindakan);
    setShowStaffModal(true);
  };

  const handleStaffModalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFileToDataUrl(file, 512, 0.84);
      setPhotoDataUrl(resized);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto pegawai.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleQuickStaffPhotoUpload = async (
    member: StaffMember,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const resized = await resizeImageFileToDataUrl(file, 512, 0.84);
      const updated = await apiFetch<StaffMember>(`/api/staff/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ photoDataUrl: resized }),
      });
      onStaffUpdated(
        staffMembers.map((s) => (s.id === updated.id ? updated : s)),
        staffFeeLogs
      );
      setFeedback({ type: 'ok', text: `Foto ${updated.nama} berhasil diperbarui.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah foto pegawai.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleTogglePromoStaff = (id: string) => {
    setPromoStaffIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const handleGeneratePromoPoster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (promoStaffIds.length === 0) {
      setFeedback({ type: 'err', text: 'Pilih minimal 1 staf yang sedang bertugas.' });
      return;
    }
    setGeneratingPoster(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        imageDataUrl: string;
        captionText: string;
        modelUsed: string;
        staffCount: number;
      }>('/api/ai/promo-poster', {
        method: 'POST',
        body: JSON.stringify({
          staffIds: promoStaffIds,
          aspectRatio: promoAspectRatio,
          headline: promoHeadline,
          promoNotes,
          operatingHours: promoHours,
          contactInfo: promoContact,
        }),
      });
      setPosterResult(res);
      setFeedback({
        type: 'ok',
        text: `Poster Promo Status WA (${res.staffCount} staf bertugas) berhasil dibuat oleh AI.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat poster promo Status WA.',
      });
    } finally {
      setGeneratingPoster(false);
    }
  };

  const handleCopyCaption = async () => {
    if (!posterResult?.captionText) return;
    try {
      await navigator.clipboard.writeText(posterResult.captionText);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      setCopiedCaption(false);
    }
  };

  const openNewFee = () => {
    const activeFirst = staffMembers.find((s) => s.aktif) || staffMembers[0];
    setFeeDate(new Date().toISOString().slice(0, 10));
    setFeeStaffId(activeFirst?.id || '');
    setFeeDailyRate(activeFirst?.jasaHarian || 0);
    setFeeActionRate(activeFirst?.jasaPerTindakan || 0);
    setFeePatientCount(0);
    setFeeBonus(0);
    setFeeNote('');
    setFeeMarkPaid(false);
    setShowFeeModal(true);
  };

  const handleSelectFeeStaff = (id: string) => {
    setFeeStaffId(id);
    const found = staffMembers.find((s) => s.id === id);
    if (found) {
      setFeeDailyRate(found.jasaHarian);
      setFeeActionRate(found.jasaPerTindakan);
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      if (editingStaff) {
        const updated = await apiFetch<StaffMember>(`/api/staff/members/${editingStaff.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nama,
            kategori,
            profesi,
            sipOrStr,
            noHp,
            photoDataUrl: photoDataUrl || '',
            jasaHarian,
            jasaPerTindakan,
          }),
        });
        onStaffUpdated(
          staffMembers.map((s) => (s.id === updated.id ? updated : s)),
          staffFeeLogs
        );
        setFeedback({ type: 'ok', text: `Data, foto & tarif ${updated.nama} berhasil diperbarui.` });
      } else {
        const created = await apiFetch<StaffMember>('/api/staff/members', {
          method: 'POST',
          body: JSON.stringify({
            nama,
            kategori,
            profesi,
            sipOrStr,
            noHp,
            photoDataUrl: photoDataUrl || undefined,
            jasaHarian,
            jasaPerTindakan,
          }),
        });
        onStaffUpdated([created, ...staffMembers], staffFeeLogs);
        setFeedback({ type: 'ok', text: `${created.nama} (${created.profesi}) ditambahkan.` });
      }
      setShowStaffModal(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data tenaga klinik.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    try {
      const updated = await apiFetch<StaffMember>(`/api/staff/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ aktif: !member.aktif }),
      });
      onStaffUpdated(
        staffMembers.map((s) => (s.id === updated.id ? updated : s)),
        staffFeeLogs
      );
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status pegawai.',
      });
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!deleteStaffTarget) return;
    setDeletingStaff(true);
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean; id: string }>(
        `/api/staff/members/${deleteStaffTarget.id}`,
        { method: 'DELETE' }
      );
      const nextMembers = staffMembers.filter((s) => s.id !== deleteStaffTarget.id);
      onStaffUpdated(nextMembers, staffFeeLogs);
      if (clockStaffId === deleteStaffTarget.id) setClockStaffId(nextMembers[0]?.id || '');
      if (leaveStaffId === deleteStaffTarget.id) setLeaveStaffId(nextMembers[0]?.id || '');
      if (feeStaffId === deleteStaffTarget.id) setFeeStaffId(nextMembers[0]?.id || '');
      setPromoStaffIds((prev) => prev.filter((id) => id !== deleteStaffTarget.id));
      setFeedback({
        type: 'ok',
        text: `Data ${deleteStaffTarget.nama} (${deleteStaffTarget.profesi}) telah dihapus dari daftar SDM.`,
      });
      setDeleteStaffTarget(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus data dokter/karyawan.',
      });
    } finally {
      setDeletingStaff(false);
    }
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await apiFetch<DailyStaffFeeEntry>('/api/staff/fees', {
        method: 'POST',
        body: JSON.stringify({
          tanggal: feeDate,
          staffId: feeStaffId,
          shift: feeShift,
          jasaHarian: feeDailyRate,
          jumlahPasien: feePatientCount,
          jasaPerTindakan: feeActionRate,
          bonusLain: feeBonus,
          catatan: feeNote,
          markPaid: feeMarkPaid,
        }),
      });
      onStaffUpdated(staffMembers, [created, ...staffFeeLogs]);
      setShowFeeModal(false);
      setFeedback({
        type: 'ok',
        text: `Jasa harian ${created.nama} (${formatRp(created.totalJasa)}) tersimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan entri jasa harian.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePayFee = async (entryId: string) => {
    setFeedback(null);
    try {
      const updated = await apiFetch<DailyStaffFeeEntry>(`/api/staff/fees/${entryId}/pay`, {
        method: 'PATCH',
      });
      onStaffUpdated(
        staffMembers,
        staffFeeLogs.map((f) => (f.id === updated.id ? updated : f))
      );
      setFeedback({ type: 'ok', text: `Jasa harian ${updated.nama} ditandai Sudah Dibayar.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses pembayaran jasa.',
      });
    }
  };

  const medisCount = useMemo(
    () => staffMembers.filter((s) => s.kategori === 'medis' && s.aktif).length,
    [staffMembers]
  );
  const nonMedisCount = useMemo(
    () => staffMembers.filter((s) => s.kategori === 'non_medis' && s.aktif).length,
    [staffMembers]
  );
  const unpaidTotal = useMemo(
    () =>
      staffFeeLogs
        .filter((f) => f.statusBayar === 'belum_dibayar')
        .reduce((sum, f) => sum + f.totalJasa, 0),
    [staffFeeLogs]
  );
  const paidTotal = useMemo(
    () =>
      staffFeeLogs
        .filter((f) => f.statusBayar === 'dibayar')
        .reduce((sum, f) => sum + f.totalJasa, 0),
    [staffFeeLogs]
  );

  const filteredAttendance = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendanceLogs.filter((a) => {
      if (catFilter !== 'all' && a.kategori !== catFilter) return false;
      if (dateFilter && a.tanggal !== dateFilter) return false;
      if (!q) return true;
      return (
        a.nama.toLowerCase().includes(q) ||
        a.profesi.toLowerCase().includes(q) ||
        (a.keterangan || '').toLowerCase().includes(q)
      );
    });
  }, [attendanceLogs, catFilter, dateFilter, search]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffMembers.filter((s) => {
      if (catFilter !== 'all' && s.kategori !== catFilter) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.profesi.toLowerCase().includes(q) ||
        s.kodePegawai.toLowerCase().includes(q)
      );
    });
  }, [staffMembers, catFilter, search]);

  const filteredFees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffFeeLogs.filter((f) => {
      if (catFilter !== 'all' && f.kategori !== catFilter) return false;
      if (dateFilter && f.tanggal !== dateFilter) return false;
      if (!q) return true;
      return (
        f.nama.toLowerCase().includes(q) ||
        f.profesi.toLowerCase().includes(q) ||
        f.catatan.toLowerCase().includes(q)
      );
    });
  }, [staffFeeLogs, catFilter, dateFilter, search]);

  const estimatedNewFeeTotal =
    (Number(feeDailyRate) || 0) +
    (Number(feePatientCount) || 0) * (Number(feeActionRate) || 0) +
    (Number(feeBonus) || 0);

  return (
    <div className="space-y-4">
      {/* KPI SDM, Absensi Hari Ini & Jasa Harian */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Hadir Hari Ini</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {attendanceTodayStats.hadir}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Terlambat: {attendanceTodayStats.terlambat} · Izin/Cuti: {attendanceTodayStats.tidakMasuk}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tenaga Medis Aktif</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {medisCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Dokter, Perawat, Bidan, Analis</div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tenaga Non-Medis</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {nonMedisCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Loket, Kasir, Keamanan, CS</div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Jasa Belum Dibayar</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatRp(unpaidTotal)}
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Jasa Sudah Dibayar</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatRp(paidTotal)}
          </div>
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

      {/* Control Bar */}
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'attendance'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <CalendarCheck2 className="w-3.5 h-3.5" />
            Absensi Karyawan ({attendanceLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('fees')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'fees'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Jasa Harian ({staffFeeLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('staff')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'staff'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <BriefcaseMedical className="w-3.5 h-3.5" />
            Data SDM &amp; Foto ({staffMembers.length})
          </button>
          {allowPromoAi && (
            <button
              type="button"
              onClick={() => setSubTab('promo')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'promo'
                  ? 'vista-primary-button'
                  : 'vista-aero-button text-slate-800 dark:text-slate-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Promo Status WA (AI)
            </button>
          )}
        </div>

        {subTab !== 'promo' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | StaffCategory)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Kategori</option>
              <option value="medis">Tenaga Medis</option>
              <option value="non_medis">Tenaga Non-Medis</option>
            </select>

            {subTab !== 'staff' && (
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari nama atau profesi..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white w-44 sm:w-48"
              />
            </div>

            {subTab === 'attendance' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLeaveStaffId(staffMembers[0]?.id || '');
                    setShowLeaveModal(true);
                  }}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Input Izin / Sakit / Cuti
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('staff');
                    openNewStaff('medis');
                  }}
                  className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Input Dokter / Karyawan
                </button>
              </div>
            )}
            {subTab === 'fees' && (
              <button
                type="button"
                onClick={openNewFee}
                className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Jasa Harian
              </button>
            )}
            {subTab === 'staff' && (
              <button
                type="button"
                onClick={() => openNewStaff('medis')}
                className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Input Dokter / Karyawan Baru
              </button>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: ABSENSI KARYAWAN */}
      {subTab === 'attendance' && (
        <div className="space-y-4">
          {/* Quick Absen Masuk Bar */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pegawai / Tenaga Klinik
              </label>
              <select
                value={clockStaffId || staffMembers[0]?.id || ''}
                onChange={(e) => setClockStaffId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {staffMembers
                  .filter((s) => s.aktif)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama} — {s.profesi}
                    </option>
                  ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift Tugas
              </label>
              <select
                value={clockShift}
                onChange={(e) => setClockShift(e.target.value as AttendanceRecord['shift'])}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="Pagi">Pagi (08:00)</option>
                <option value="Siang">Siang (14:00)</option>
                <option value="Malam">Malam (21:00)</option>
                <option value="Full Day">Full Day</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan Shift (Opsional)
              </label>
              <input
                type="text"
                placeholder="Misal: Jaga Poli Umum / Loket Utama"
                value={clockNote}
                onChange={(e) => setClockNote(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClockIn()}
                className="vista-primary-button w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                Absen Masuk
              </button>
            </div>
          </div>

          {/* Attendance Log Table */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-medium text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">Tanggal &amp; Shift</th>
                    <th className="py-2.5 px-4">Nama &amp; Profesi</th>
                    <th className="py-2.5 px-4">Jam Masuk / Pulang</th>
                    <th className="py-2.5 px-4">Status Kehadiran</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAttendance.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Belum ada data absensi untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredAttendance.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-white">{a.tanggal}</div>
                          <div className="text-slate-500">Shift {a.shift}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <StaffAvatar member={staffById.get(a.staffId)} size="sm" />
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">{a.nama}</div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {a.kategori === 'medis' ? 'Tenaga Medis' : 'Non-Medis'} · {a.profesi}
                                {a.keterangan ? ` · ${a.keterangan}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-teal-600" />
                            {a.jamMasuk}
                          </span>
                          {' — '}
                          <span>{a.jamPulang || 'Belum Pulang'}</span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`font-semibold ${ATT_STATUS_COLOR[a.status]}`}>
                            {ATT_STATUS_LABEL[a.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!a.jamPulang && ['hadir', 'terlambat'].includes(a.status) && (
                              <button
                                type="button"
                                onClick={() => void handleClockOut(a.id)}
                                className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <LogOut className="w-3 h-3" /> Pulang
                              </button>
                            )}
                            {['hadir', 'terlambat'].includes(a.status) &&
                              (a.syncedToFee ? (
                                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  Tercatat di Jasa
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleSyncToFee(a.id)}
                                  className="vista-primary-button px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                                >
                                  Catat ke Jasa Harian
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Monthly Attendance Summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-800 dark:text-slate-200">
              Rekap Kehadiran Bulan {currentMonth}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-4">Pegawai</th>
                    <th className="py-2 px-4 text-right">Hadir Tepat</th>
                    <th className="py-2 px-4 text-right">Terlambat</th>
                    <th className="py-2 px-4 text-right">Izin / Sakit / Cuti</th>
                    <th className="py-2 px-4 text-right">Total Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {monthlyRecap.map((r) => (
                    <tr key={r.staff.id}>
                      <td className="py-2 px-4 font-sans">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {r.staff.nama}
                        </span>{' '}
                        <span className="text-slate-500 dark:text-slate-400">
                          · {r.staff.profesi}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                        {r.hadir}
                      </td>
                      <td className="py-2 px-4 text-right text-amber-700 dark:text-amber-400">
                        {r.terlambat}
                      </td>
                      <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                        {r.izinSakitCuti}
                      </td>
                      <td className="py-2 px-4 text-right font-bold text-slate-900 dark:text-white">
                        {r.totalShift}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JASA HARIAN */}
      {subTab === 'fees' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Tanggal &amp; Shift</th>
                  <th className="py-2.5 px-4">Nama &amp; Kategori</th>
                  <th className="py-2.5 px-4 text-right">Jasa Harian</th>
                  <th className="py-2.5 px-4 text-right">Pasien / Tindakan</th>
                  <th className="py-2.5 px-4 text-right">Total Jasa</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredFees.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-white">{f.tanggal}</div>
                      <div className="text-slate-500">Shift {f.shift}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{f.nama}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {f.kategori === 'medis' ? 'Tenaga Medis' : 'Non-Medis'} · {f.profesi}
                        {f.catatan ? ` · ${f.catatan}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {formatRp(f.jasaHarian)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {f.jumlahPasien} × {formatRp(f.jasaPerTindakan)}
                      {f.bonusLain > 0 ? ` (+${formatRp(f.bonusLain)})` : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatRp(f.totalJasa)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          f.statusBayar === 'dibayar'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {f.statusBayar === 'dibayar' ? 'Sudah Dibayar' : 'Belum Dibayar'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {f.statusBayar === 'belum_dibayar' && (
                        <button
                          type="button"
                          onClick={() => void handlePayFee(f.id)}
                          className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Bayar Jasa
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DATA SDM & FOTO */}
      {subTab === 'staff' && (
        <div className="space-y-3">
          <div className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-700 dark:text-slate-300">
              Total SDM terdaftar: <strong className="text-slate-900 dark:text-white">{staffMembers.length}</strong>{' '}
              ({staffMembers.filter((s) => s.kategori === 'medis').length} Medis ·{' '}
              {staffMembers.filter((s) => s.kategori === 'non_medis').length} Non-Medis)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openNewStaff('medis')}
                className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                + Dokter / Tenaga Medis
              </button>
              <button
                type="button"
                onClick={() => openNewStaff('non_medis')}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                + Karyawan Non-Medis
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-medium text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">Kode</th>
                    <th className="py-2.5 px-4">Foto, Nama &amp; Profesi</th>
                    <th className="py-2.5 px-4">Kategori</th>
                    <th className="py-2.5 px-4 text-right">Tarif Jasa Harian</th>
                    <th className="py-2.5 px-4 text-right">Jasa / Pasien</th>
                    <th className="py-2.5 px-4 text-right">Aksi &amp; Foto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Belum ada data dokter atau karyawan yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                          {s.kodePegawai}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <StaffAvatar member={s} size="md" />
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">{s.nama}</div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {s.profesi}
                                {s.sipOrStr ? ` · ${s.sipOrStr}` : ''} · {s.noHp || '-'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              s.kategori === 'medis'
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {s.kategori === 'medis' ? 'Tenaga Medis' : 'Tenaga Non-Medis'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatRp(s.jasaHarian)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatRp(s.jasaPerTindakan)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <label className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer">
                              <Camera className="w-3 h-3" />
                              {s.photoDataUrl ? 'Ganti Foto' : 'Upload Foto'}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => void handleQuickStaffPhotoUpload(s, e)}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => openEditStaff(s)}
                              className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                            >
                              Edit &amp; Foto
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(s)}
                              className={`text-xs font-medium cursor-pointer hover:underline ${
                                s.aktif
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {s.aktif ? 'Aktif' : 'Nonaktif'}
                            </button>
                            <button
                              type="button"
                              title={`Hapus ${s.nama}`}
                              onClick={() => setDeleteStaffTarget(s)}
                              className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: POSTER PROMO STATUS WHATSAPP (AI GABUNG FOTO STAF BERTUGAS) */}
      {subTab === 'promo' && allowPromoAi && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleGeneratePromoPoster}
            className="lg:col-span-7 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  Generator Poster Status WhatsApp (AI)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gabungkan foto dokter, perawat, bidan, dan admin yang sedang bertugas hari ini menjadi poster promosi siap unggah ke Status WA Klinik.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromoStaffIds(onDutyTodayIds)}
                className="vista-aero-button px-2.5 py-1.5 rounded-md text-[11px] font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer"
              >
                Pilih Staf Piket Hari Ini
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  1. Pilih Tim yang Ditampilkan di Poster ({promoStaffIds.length}/6 dipilih)
                </span>
                <span className="text-[11px] text-slate-500">
                  Foto diunggah di tab Data SDM &amp; Foto
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {staffMembers
                  .filter((s) => s.aktif)
                  .map((s) => {
                    const checked = promoStaffIds.includes(s.id);
                    const onDuty = onDutyTodayIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`p-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'border-teal-600 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePromoStaff(s.id)}
                          className="rounded border-slate-300 text-teal-700"
                        />
                        <StaffAvatar member={s} size="sm" />
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {s.nama}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {s.profesi}
                            {onDuty ? ' · Bertugas Hari Ini' : ''}
                            {!s.photoDataUrl ? ' · (Belum ada foto)' : ''}
                          </div>
                        </div>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Format Rasio Poster
                </label>
                <select
                  value={promoAspectRatio}
                  onChange={(e) => setPromoAspectRatio(e.target.value as '9:16' | '3:4' | '1:1')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="9:16">9:16 — Status WhatsApp / Story</option>
                  <option value="3:4">3:4 — Feed / Portrait Klinik</option>
                  <option value="1:1">1:1 — Persegi Broadcast WA</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Utama Poster
                </label>
                <input
                  type="text"
                  required
                  value={promoHeadline}
                  onChange={(e) => setPromoHeadline(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Layanan / Promo yang Ditonjolkan
              </label>
              <textarea
                rows={2}
                value={promoNotes}
                onChange={(e) => setPromoNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jam Operasional Klinik
                </label>
                <input
                  type="text"
                  value={promoHours}
                  onChange={(e) => setPromoHours(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kontak Pendaftaran WhatsApp
                </label>
                <input
                  type="text"
                  value={promoContact}
                  onChange={(e) => setPromoContact(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="submit"
                disabled={generatingPoster || promoStaffIds.length === 0}
                className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <ImagePlus className="w-4 h-4" />
                {generatingPoster
                  ? 'AI Sedang Menggabungkan Foto & Mendesain Poster...'
                  : 'Gabungkan Foto & Buat Poster Status WA (AI)'}
              </button>
            </div>
          </form>

          {/* Right Preview & Share Panel */}
          <div className="lg:col-span-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Pratinjau Poster &amp; Caption Status WhatsApp
            </div>

            {posterResult ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2 flex justify-center">
                  <img
                    src={posterResult.imageDataUrl}
                    alt="Poster Promo Status WhatsApp Klinik"
                    className="max-h-[430px] w-auto rounded-md object-contain shadow-sm"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={posterResult.imageDataUrl}
                    download={`promo-status-wa-${today}.png`}
                    className="vista-primary-button px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Poster (PNG)
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyCaption()}
                    className="vista-aero-button px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedCaption ? 'Caption Disalin' : 'Salin Caption WA'}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(posterResult.captionText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vista-aero-button px-3 py-2 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Buka WhatsApp
                  </a>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  {posterResult.captionText}
                </div>
              </div>
            ) : (
              <div className="p-8 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <ImagePlus className="w-8 h-8 mx-auto text-slate-400" />
                <div className="font-medium text-slate-700 dark:text-slate-300">
                  Belum ada poster yang digenerate
                </div>
                <p>
                  Pilih dokter, perawat, dan admin yang bertugas di sebelah kiri lalu klik tombol buat poster AI.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Input Izin / Sakit / Cuti */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Catat Izin / Sakit / Cuti Karyawan
              </span>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitLeave} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pegawai
                </label>
                <select
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {staffMembers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama} ({s.profesi})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={leaveDate}
                    onChange={(e) => setLeaveDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Shift
                  </label>
                  <select
                    value={leaveShift}
                    onChange={(e) => setLeaveShift(e.target.value as AttendanceRecord['shift'])}
                    className="w-full px-2 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Pagi">Pagi</option>
                    <option value="Siang">Siang</option>
                    <option value="Malam">Malam</option>
                    <option value="Full Day">Full Day</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={leaveStatus}
                    onChange={(e) => setLeaveStatus(e.target.value as AttendanceStatus)}
                    className="w-full px-2 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="izin">Izin</option>
                    <option value="sakit">Sakit</option>
                    <option value="cuti">Cuti</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Alasan / Keterangan
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Keperluan keluarga / Surat dokter"
                  value={leaveNote}
                  onChange={(e) => setLeaveNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  Simpan Catatan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Tenaga Medis & Non-Medis */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {editingStaff
                  ? `Edit Data: ${editingStaff.nama}`
                  : 'Entri Tenaga Medis / Non-Medis Baru'}
              </span>
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setKategori('medis');
                    if (!(STAFF_MEDIS_PROFESSIONS as readonly string[]).includes(profesi)) {
                      setProfesi(STAFF_MEDIS_PROFESSIONS[0]);
                    }
                    if (!editingStaff) {
                      setJasaHarian(150000);
                      setJasaPerTindakan(10000);
                    }
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    kategori === 'medis'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  Dokter / Tenaga Medis
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKategori('non_medis');
                    if (!(STAFF_NON_MEDIS_PROFESSIONS as readonly string[]).includes(profesi)) {
                      setProfesi(STAFF_NON_MEDIS_PROFESSIONS[0]);
                    }
                    if (!editingStaff) {
                      setJasaHarian(90000);
                      setJasaPerTindakan(0);
                    }
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    kategori === 'non_medis'
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  Karyawan Non-Medis
                </button>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <StaffAvatar
                  member={{
                    id: editingStaff?.id || 'draft',
                    kodePegawai: editingStaff?.kodePegawai || 'NEW',
                    nama: nama || 'Pegawai Baru',
                    kategori,
                    profesi,
                    noHp,
                    photoDataUrl,
                    jasaHarian,
                    jasaPerTindakan,
                    aktif: true,
                    createdAt: '',
                  }}
                  size="lg"
                />
                <div className="flex-1 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Foto Profil Dokter / Perawat / Admin
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="vista-aero-button px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      {photoDataUrl ? 'Ganti Foto' : 'Unggah Foto'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleStaffModalPhotoUpload(e)}
                      />
                    </label>
                    {photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoDataUrl(undefined)}
                        className="text-red-600 dark:text-red-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap &amp; Gelar
                </label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: dr. Siti Rahayu / Ahmad Fauzi"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Profesi / Jabatan
                  </label>
                  <select
                    value={profesi}
                    onChange={(e) => setProfesi(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {(kategori === 'medis'
                      ? STAFF_MEDIS_PROFESSIONS
                      : STAFF_NON_MEDIS_PROFESSIONS
                    ).map((p) => (
                      <option key={p} value={p}>
                        {p}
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
                    value={noHp}
                    onChange={(e) => setNoHp(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {kategori === 'medis' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor SIP / STR (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sipOrStr}
                    onChange={(e) => setSipOrStr(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tarif Jasa Harian / Uang Duduk (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jasaHarian}
                    onChange={(e) => setJasaHarian(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jasa Per Pasien / Tindakan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jasaPerTindakan}
                    onChange={(e) => setJasaPerTindakan(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Catat Jasa Harian */}
      {showFeeModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Catat Jasa Harian Medis / Non-Medis
              </span>
              <button
                type="button"
                onClick={() => setShowFeeModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFee} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pegawai (Medis / Non-Medis)
                  </label>
                  <select
                    value={feeStaffId}
                    onChange={(e) => handleSelectFeeStaff(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {staffMembers
                      .filter((s) => s.aktif)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nama} ({s.profesi})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal
                    </label>
                    <input
                      type="date"
                      value={feeDate}
                      onChange={(e) => setFeeDate(e.target.value)}
                      className="w-full px-2 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Shift
                    </label>
                    <select
                      value={feeShift}
                      onChange={(e) =>
                        setFeeShift(e.target.value as DailyStaffFeeEntry['shift'])
                      }
                      className="w-full px-2 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Pagi">Pagi</option>
                      <option value="Siang">Siang</option>
                      <option value="Malam">Malam</option>
                      <option value="Full Day">Full Day</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jasa Harian (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={feeDailyRate}
                    onChange={(e) => setFeeDailyRate(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jml Pasien/Aksi
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={feePatientCount}
                    onChange={(e) => setFeePatientCount(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jasa / Pasien
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={feeActionRate}
                    onChange={(e) => setFeeActionRate(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bonus/Lembur
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={feeBonus}
                    onChange={(e) => setFeeBonus(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <input
                type="text"
                placeholder="Catatan shift / unit pelayanan..."
                value={feeNote}
                onChange={(e) => setFeeNote(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={feeMarkPaid}
                    onChange={(e) => setFeeMarkPaid(e.target.checked)}
                  />
                  Tandai Langsung Dibayar
                </label>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Total Jasa Hari Ini</div>
                  <div className="text-lg font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                    {formatRp(estimatedNewFeeTotal)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFeeModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Jasa Harian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Hapus Dokter / Karyawan */}
      {deleteStaffTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5">
                <Trash2 className="w-4 h-4" />
                Hapus Data Dokter / Karyawan
              </span>
              <button
                type="button"
                onClick={() => setDeleteStaffTarget(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <StaffAvatar member={deleteStaffTarget} size="md" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {deleteStaffTarget.nama}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {deleteStaffTarget.kodePegawai} · {deleteStaffTarget.profesi}
                  </div>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Data pegawai dan fotonya akan dihapus dari daftar SDM aktif. Catatan historis absensi dan rekap jasa yang sudah tersimpan sebelumnya tetap aman untuk arsip klinik.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteStaffTarget(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingStaff}
                  onClick={() => void handleConfirmDeleteStaff()}
                  className="px-4 py-2 rounded-lg font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
                >
                  {deletingStaff ? 'Menghapus...' : 'Ya, Hapus Data SDM'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
