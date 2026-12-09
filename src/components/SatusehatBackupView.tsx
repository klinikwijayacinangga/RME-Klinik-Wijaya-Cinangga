import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Code2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import {
  downloadMedicalRecordsXls,
  isTraumaMedicalRecord,
} from '../lib/excelImport.ts';
import {
  downloadDriveFileText,
  getGoogleAccessToken,
  getGoogleUser,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  openGooglePicker,
  uploadJsonToGoogleDrive,
} from '../lib/googleAuth.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import type {
  BackupSnapshot,
  ClinicAccount,
  ClinicSettings,
  MedicalRecord,
  Patient,
} from '../types/clinic.ts';

interface SatusehatBackupViewProps {
  records: MedicalRecord[];
  patients: Patient[];
  backups: BackupSnapshot[];
  settings: ClinicSettings;
  currentUser: ClinicAccount;
  onRecordUpdated: (record: MedicalRecord) => void;
  onBackupCreated: (snapshot: BackupSnapshot) => void;
  onRestoreCompleted: () => void;
}

interface ParsedBackupPayload {
  backupFormat?: string;
  exportedAt?: string;
  patients?: Patient[];
  records?: MedicalRecord[];
  queue?: unknown[];
}

export const SatusehatBackupView: React.FC<SatusehatBackupViewProps> = ({
  records,
  patients,
  backups,
  settings,
  currentUser,
  onRecordUpdated,
  onBackupCreated,
  onRestoreCompleted,
}) => {
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [fhirPreview, setFhirPreview] = useState<string | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Google Workspace Picker & Drive Backup state
  const [googleAuthed, setGoogleAuthed] = useState(() => Boolean(getGoogleAccessToken()));
  const [googleEmail, setGoogleEmail] = useState<string | null>(
    () => getGoogleUser()?.email || null
  );
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);

  // Explicit user confirmation dialogs for mutating operations
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [pendingDriveRestore, setPendingDriveRestore] = useState<{
    fileName: string;
    fileId: string;
    payload: ParsedBackupPayload;
  } | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user) => {
        setGoogleAuthed(true);
        setGoogleEmail(user.email || user.displayName || 'Akun Google');
      },
      () => {
        setGoogleAuthed(false);
        setGoogleEmail(null);
      }
    );
    return () => unsub();
  }, []);

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const handleGoogleLogin = async () => {
    setGoogleAuthLoading(true);
    setStatusMessage(null);
    try {
      const res = await googleSignIn();
      setGoogleAuthed(true);
      setGoogleEmail(res.user.email || res.user.displayName || 'Akun Google');
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal masuk ke Google.',
      });
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleGoogleLogout = async () => {
    await googleSignOut();
    setGoogleAuthed(false);
    setGoogleEmail(null);
  };

  const handleConfirmUploadToDrive = async () => {
    setConfirmUploadOpen(false);
    setDriveBusy(true);
    setStatusMessage(null);
    try {
      const payload = await apiFetch<Record<string, unknown>>('/api/backups/export-payload');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const filename = `klinik-wijaya-rm-${stamp}.kwbackup.json`;
      const uploaded = await uploadJsonToGoogleDrive(
        filename,
        JSON.stringify(payload, null, 2)
      );
      setStatusMessage({
        type: 'ok',
        text: `Backup "${uploaded.name}" berhasil disimpan ke Google Drive (${patients.length} pasien, ${records.length} rekam medis).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah backup ke Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handlePickDriveBackup = async () => {
    setDriveBusy(true);
    setStatusMessage(null);
    try {
      const picked = await openGooglePicker({
        title: 'Pilih File Backup Rekam Medis (.kwbackup.json / .json) dari Google Drive',
        mimeTypes: 'application/json,text/plain',
      });
      if (!picked) {
        setDriveBusy(false);
        return;
      }
      const text = await downloadDriveFileText(picked.id);
      const parsed = JSON.parse(text) as ParsedBackupPayload;
      if (
        parsed.backupFormat !== 'klinik-wijaya-rm-v1' ||
        !Array.isArray(parsed.patients) ||
        !Array.isArray(parsed.records)
      ) {
        throw new Error(
          `File "${picked.name}" bukan arsip backup Klinik Wijaya yang valid (klinik-wijaya-rm-v1).`
        );
      }
      setPendingDriveRestore({
        fileName: picked.name,
        fileId: picked.id,
        payload: parsed,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file dari Google Picker.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmDriveRestore = async () => {
    if (!pendingDriveRestore) return;
    const { fileName, payload } = pendingDriveRestore;
    setPendingDriveRestore(null);
    setRestoring(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{ ok: boolean; patientCount: number; recordCount: number }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: JSON.stringify({ backupData: payload, mode: 'merge' }),
        }
      );
      setStatusMessage({
        type: 'ok',
        text: `Pemulihan dari Google Drive ("${fileName}") berhasil: ${res.patientCount} pasien & ${res.recordCount} rekam medis aktif.`,
      });
      onRestoreCompleted();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memulihkan data dari Google Drive.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleDispatch = async (recordId: string) => {
    setDispatchingId(recordId);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{
        record: MedicalRecord;
        result: { ok: boolean; message: string };
      }>(`/api/satusehat/dispatch/${recordId}`, { method: 'POST' });
      onRecordUpdated(res.record);
      setStatusMessage({
        type: res.result.ok ? 'ok' : 'err',
        text: res.result.message,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim ke SATUSEHAT.',
      });
    } finally {
      setDispatchingId(null);
    }
  };

  const handlePreviewFhir = async (recordId: string) => {
    try {
      const bundle = await apiFetch<Record<string, unknown>>(
        `/api/satusehat/preview/${recordId}`
      );
      setFhirPreview(JSON.stringify(bundle, null, 2));
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat FHIR bundle.',
      });
    }
  };

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    setStatusMessage(null);
    try {
      const snapshot = await apiFetch<BackupSnapshot>('/api/backups/create', {
        method: 'POST',
      });
      onBackupCreated(snapshot);
      setStatusMessage({
        type: 'ok',
        text: `Snapshot backup ${snapshot.filename} berhasil dibuat dengan checksum SHA-256.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat backup.',
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadProtected = async (url: string, fallbackName: string) => {
    try {
      const token = getAuthToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Gagal mengunduh berkas.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh file.',
      });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await apiFetch<{ ok: boolean; patientCount: number; recordCount: number }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: JSON.stringify({ backupData: parsed, mode: 'merge' }),
        }
      );
      setStatusMessage({
        type: 'ok',
        text: `Pemulihan berhasil: ${res.patientCount} pasien & ${res.recordCount} rekam medis aktif di server.`,
      });
      onRestoreCompleted();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'File backup tidak valid atau gagal dipulihkan.',
      });
    } finally {
      setRestoring(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {statusMessage && (
        <div
          className={`p-3.5 rounded-lg border text-xs ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Google Drive & Google Picker Cloud Backup */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Cloud className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Cadangan Cloud Google Drive &amp; Google Picker
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simpan arsip Rekam Medis langsung ke Google Drive klinik atau pilih file backup dari Google Drive menggunakan Google Picker.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!googleAuthed ? (
              <GoogleSignInButton
                onClick={() => void handleGoogleLogin()}
                loading={googleAuthLoading}
              />
            ) : (
              <>
                <span className="text-xs text-slate-600 dark:text-slate-300 mr-1">
                  Terhubung: <strong className="font-medium">{googleEmail}</strong>
                </span>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => setConfirmUploadOpen(true)}
                  className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Simpan Backup ke Drive
                </button>
                {currentUser.role === 'server_admin' && (
                  <button
                    type="button"
                    disabled={driveBusy || restoring}
                    onClick={() => void handlePickDriveBackup()}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Pilih Backup (Google Picker)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleGoogleLogout()}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Putuskan
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* SATUSEHAT FHIR R4 Center */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Integrasi SATUSEHAT Kemenkes (FHIR R4)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kode Faskes: <span className="font-mono">{settings.kodeFaskes}</span> · Org ID:{' '}
              <span className="font-mono">{settings.satusehatOrgId}</span> · Mode:{' '}
              <span className="font-semibold uppercase">{settings.satusehatEnv}</span> · Secret Key:{' '}
              {settings.hasSatusehatSecret ? 'Tersimpan aman di server' : 'Mode Simulasi Sandbox'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4">Tanggal &amp; Pasien</th>
                <th className="py-2.5 px-4">Diagnosis ICD-10</th>
                <th className="py-2.5 px-4">Resep</th>
                <th className="py-2.5 px-4">Status SATUSEHAT</th>
                <th className="py-2.5 px-4 text-right">Aksi FHIR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.slice(0, 15).map((rec) => {
                const pat = patientMap.get(rec.patientId);
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {pat?.fullName || rec.patientId}
                      </div>
                      <div className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {new Date(rec.visitDate).toLocaleDateString('id-ID')} · {rec.poli}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                        {rec.icd10Code}
                      </span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">{rec.icd10Name}</span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rec.prescriptions.length} item
                    </td>
                    <td className="py-3 px-4">
                      {rec.satusehatStatus === 'terkirim' ? (
                        <div>
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Terkirim
                          </div>
                          <div className="font-mono text-slate-500 dark:text-slate-400 truncate max-w-44">
                            {rec.satusehatEncounterId}
                          </div>
                        </div>
                      ) : rec.satusehatStatus === 'gagal' ? (
                        <span className="text-red-600 dark:text-red-400 font-medium">
                          Gagal: {rec.satusehatLastError || 'Cek data'}
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400">Menunggu Kirim</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handlePreviewFhir(rec.id)}
                          className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5" /> FHIR JSON
                        </button>
                        <button
                          type="button"
                          disabled={dispatchingId === rec.id}
                          onClick={() => void handleDispatch(rec.id)}
                          className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <CloudUpload className="w-3.5 h-3.5" />
                          {dispatchingId === rec.id
                            ? 'Mengirim...'
                            : rec.satusehatStatus === 'terkirim'
                            ? 'Kirim Ulang'
                            : 'Kirim SATUSEHAT'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backup & Restore Rekam Medis */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Backup &amp; Pemulihan Data Rekam Medis (Server Lokal)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cadangkan seluruh pasien, riwayat SOAP, resep, dan antrean dengan verifikasi checksum SHA-256.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={records.length === 0}
              onClick={() => {
                downloadMedicalRecordsXls(records, patients, 'Rekam_Medis_Klinik');
                setStatusMessage({
                  type: 'ok',
                  text: `Export Excel (.xls) berisi ${records.length} rekam medis berhasil diunduh.`,
                });
              }}
              className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Export RM (.xls)
            </button>
            <button
              type="button"
              onClick={() => {
                const traumaList = records.filter(isTraumaMedicalRecord);
                if (traumaList.length === 0) {
                  setStatusMessage({
                    type: 'err',
                    text: 'Belum ada rekam medis dengan kode ICD-10 S/T atau kata kunci trauma/cedera.',
                  });
                  return;
                }
                downloadMedicalRecordsXls(traumaList, patients, 'Rekam_Medis_Trauma');
                setStatusMessage({
                  type: 'ok',
                  text: `Export Excel Kasus Trauma (.xls) berisi ${traumaList.length} rekam medis berhasil diunduh.`,
                });
              }}
              className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              Export Trauma (.xls)
            </button>
            <button
              type="button"
              onClick={() =>
                void handleDownloadProtected(
                  '/api/export/csv',
                  'rekam-medis-klinik-wijaya.csv'
                )
              }
              className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              Export CSV
            </button>

            {currentUser.role === 'server_admin' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => fileInputRef.current?.click()}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  {restoring ? 'Memulihkan...' : 'Restore dari File'}
                </button>
              </>
            )}

            <button
              type="button"
              disabled={creatingBackup}
              onClick={() => void handleCreateBackup()}
              className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <DatabaseBackup className="w-3.5 h-3.5" />
              {creatingBackup ? 'Membuat Snapshot...' : 'Buat Backup Sekarang'}
            </button>
          </div>
        </div>

        {backups.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada snapshot backup tersimpan. Klik <strong>Buat Backup Sekarang</strong> untuk mencadangkan data Rekam Medis ke server dan mengunduh arsipnya.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {backups.map((b) => (
              <div
                key={b.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {b.filename}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {new Date(b.createdAt).toLocaleString('id-ID')} · {b.patientCount} pasien ·{' '}
                    {b.recordCount} RM · {(b.sizeBytes / 1024).toFixed(1)} KB · SHA-256:{' '}
                    {b.checksumSha256.slice(0, 12)}...
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleDownloadProtected(`/api/backups/${b.id}/download`, b.filename)
                  }
                  className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Arsip
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Dialog: Upload Backup to Google Drive */}
      {confirmUploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Unggah ke Google Drive
              </span>
              <button
                type="button"
                onClick={() => setConfirmUploadOpen(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p>
                Anda akan membuat dan mengunggah berkas backup baru berisi{' '}
                <strong>{patients.length} data pasien</strong> dan{' '}
                <strong>{records.length} rekam medis</strong> ke akun Google Drive{' '}
                <strong>{googleEmail}</strong>.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmUploadOpen(false)}
                  className="vista-aero-button px-3.5 py-2 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmUploadToDrive()}
                  className="vista-primary-button px-4 py-2 rounded-lg font-semibold cursor-pointer"
                >
                  Ya, Simpan ke Google Drive
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog: Restore Backup from Google Drive Picker */}
      {pendingDriveRestore && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Pulihkan Backup Google Drive
              </span>
              <button
                type="button"
                onClick={() => setPendingDriveRestore(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p>
                Pulihkan data dari file <strong>{pendingDriveRestore.fileName}</strong>? Data akan digabungkan dengan database klinik setelah snapshot keamanan dibuat otomatis:
              </p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 font-mono space-y-1">
                <div>Pasien dalam arsip: {pendingDriveRestore.payload.patients?.length ?? 0}</div>
                <div>Rekam medis dalam arsip: {pendingDriveRestore.payload.records?.length ?? 0}</div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDriveRestore(null)}
                  className="vista-aero-button px-3.5 py-2 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDriveRestore()}
                  className="vista-primary-button px-4 py-2 rounded-lg font-semibold cursor-pointer"
                >
                  Konfirmasi &amp; Pulihkan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FHIR Bundle Preview Modal */}
      {fhirPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Inspeksi Payload FHIR R4 — SATUSEHAT Kemenkes
              </span>
              <button
                type="button"
                onClick={() => setFhirPreview(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 text-emerald-300 font-mono text-xs overflow-auto max-h-[70vh]">
              <pre>{fhirPreview}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
