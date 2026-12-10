import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Bluetooth,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  MessageCircle,
  Monitor,
  Palette,
  Plus,
  Printer,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Smartphone,
  Tags,
  Trash2,
  Type,
  Upload,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import {
  CLINIC_FONT_OPTIONS,
  CLINIC_POLIS,
  VISTA_THEMES,
} from '../modules/registry.ts';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothPrinterStatus,
  getThermalPaperWidth,
  isBluetoothSupported,
  printTestBluetooth,
  setThermalPaperWidth,
  type ThermalPaperWidth,
} from '../lib/bluetoothPrint.ts';
import { DEFAULT_CLINIC_LOGO_URL } from '../lib/patientFormat.ts';
import {
  downloadTariffsExcel,
  mapRowsToTariffs,
  parseSpreadsheetFile,
  type ImportedTariffRow,
} from '../lib/excelImport.ts';
import { resizeImageFileToDataUrl } from '../lib/imageUtils.ts';
import { QrCodeBox } from './QrCodeBox.tsx';
import { TechnicalGuideView } from './TechnicalGuideView.tsx';
import type {
  AccountType,
  AppUpdateInfo,
  BackupSnapshot,
  ClinicAccount,
  ClinicFeatureFlags,
  ClinicFontId,
  ClinicModule,
  ClinicSettings,
  ClinicUiPreferences,
  ConnectedNode,
  InpatientBed,
  LabCategory,
  LabTestCatalogItem,
  NetworkConnectionInfo,
  ServiceTariffItem,
  ThemeId,
  UserRole,
} from '../types/clinic.ts';

const DEFAULT_FLAGS: ClinicFeatureFlags = {
  enableVoiceQueueCall: true,
  enableWaRegistration: true,
  enableOnlinePortal: true,
  enableSoapTemplates: true,
  enableIcd10Suggest: true,
  enableDrugAutocomplete: true,
  enableCopyPrescription: true,
  enableGoogleDrivePicker: true,
  enableDirectPharmacySales: true,
  enableSatusehatAutoHint: true,
  enableInpatientTtvChart: true,
  enableTtvEarlyWarning: true,
  enableAutoAccountingSync: true,
  enablePromoStatusAi: true,
  enableAutoLockIdle: false,
};

const DEFAULT_UI_PREFS: ClinicUiPreferences = {
  fontFamily: 'plus-jakarta',
  fontScale: 'normal',
  density: 'comfortable',
  animationsEnabled: true,
  clinicTagline: 'Layanan Medis Terpadu & Terpercaya',
  receiptFooterNote: 'Terima kasih atas kepercayaan Anda. Semoga lekas sembuh.',
  idleLockMinutes: 15,
  ttvAlertSystolic: 140,
  ttvAlertTemp: 38.0,
};

interface SettingsModulesViewProps {
  settings: ClinicSettings;
  currentUser: ClinicAccount;
  accounts: ClinicAccount[];
  modules: ClinicModule[];
  backups: BackupSnapshot[];
  connectedNodes: ConnectedNode[];
  networkInfo: NetworkConnectionInfo | null;
  labCatalog: LabTestCatalogItem[];
  serviceTariffs: ServiceTariffItem[];
  beds: InpatientBed[];
  onSettingsUpdated: (settings: ClinicSettings) => void;
  onNetworkRefresh?: () => void;
  onAccountAdded: (account: ClinicAccount) => void;
  onAccountUpdated: (account: ClinicAccount) => void;
  onModulesUpdated: (modules: ClinicModule[]) => void;
  onBackupCreated: (snapshot: BackupSnapshot) => void;
  onRestoreCompleted: () => void;
  onTariffsUpdated: (payload: {
    labCatalog: LabTestCatalogItem[];
    serviceTariffs: ServiceTariffItem[];
    beds: InpatientBed[];
  }) => void;
  onThemeImmediate: (theme: ThemeId, opacity: number) => void;
  onUiPrefsImmediate?: (prefs: ClinicUiPreferences) => void;
}

export const SettingsModulesView: React.FC<SettingsModulesViewProps> = ({
  settings,
  currentUser,
  accounts,
  modules,
  backups,
  connectedNodes,
  networkInfo,
  labCatalog,
  serviceTariffs,
  beds,
  onSettingsUpdated,
  onNetworkRefresh,
  onAccountAdded,
  onAccountUpdated,
  onModulesUpdated,
  onBackupCreated,
  onRestoreCompleted,
  onTariffsUpdated,
  onThemeImmediate,
  onUiPrefsImmediate,
}) => {
  const isServerAdmin = currentUser.role === 'server_admin';
  const [settingsTab, setSettingsTab] = useState<
    'appearance' | 'features' | 'clinic' | 'network' | 'tariffs' | 'update_backup' | 'guide'
  >('appearance');
  const [fontCategoryFilter, setFontCategoryFilter] = useState<
    'Semua' | 'Sans Klinis' | 'Geometris' | 'Humanis' | 'Serif Klasik' | 'Klasik Desktop'
  >('Semua');
  const [tariffTab, setTariffTab] = useState<'lab' | 'service' | 'bed'>('lab');
  const [labDraftPrices, setLabDraftPrices] = useState<Record<string, number>>({});
  const [srvDraftPrices, setSrvDraftPrices] = useState<Record<string, number>>({});
  const [bedDraftPrices, setBedDraftPrices] = useState<Record<string, number>>({});
  const [newLabName, setNewLabName] = useState('');
  const [newLabCat, setNewLabCat] = useState<LabCategory>('Kimia Klinik');
  const [newLabUnit, setNewLabUnit] = useState('mg/dL');
  const [newLabRef, setNewLabRef] = useState('-');
  const [newLabPrice, setNewLabPrice] = useState(25000);
  const [newSrvName, setNewSrvName] = useState('');
  const [newSrvCat, setNewSrvCat] = useState<ServiceTariffItem['kategori']>('Tindakan');
  const [newSrvPrice, setNewSrvPrice] = useState(50000);
  const [savingTariffId, setSavingTariffId] = useState<string | null>(null);
  const [showTariffImportModal, setShowTariffImportModal] = useState(false);
  const [tariffImportFileName, setTariffImportFileName] = useState('');
  const [tariffImportRows, setTariffImportRows] = useState<ImportedTariffRow[]>([]);
  const [tariffImportWarnings, setTariffImportWarnings] = useState<string[]>([]);
  const [tariffImportError, setTariffImportError] = useState('');
  const [importingTariffs, setImportingTariffs] = useState(false);
  const [tariffImportProgress, setTariffImportProgress] = useState('');

  // Feature Flags & UI Preferences State
  const [featureFlags, setFeatureFlags] = useState<ClinicFeatureFlags>({
    ...DEFAULT_FLAGS,
    ...(settings.featureFlags || {}),
  });
  const [uiPrefs, setUiPrefs] = useState<ClinicUiPreferences>({
    ...DEFAULT_UI_PREFS,
    ...(settings.uiPreferences || {}),
  });
  const [savingFeatures, setSavingFeatures] = useState(false);

  // Faskes & SATUSEHAT Form
  const [clinicName, setClinicName] = useState(settings.clinicName);
  const [clinicAddress, setClinicAddress] = useState(settings.clinicAddress);
  const [city, setCity] = useState(settings.city);
  const [phone, setPhone] = useState(settings.phone);
  const [email, setEmail] = useState(settings.email);
  const [kodeFaskes, setKodeFaskes] = useState(settings.kodeFaskes);
  const [clinicLogoDataUrl, setClinicLogoDataUrl] = useState(settings.clinicLogoDataUrl || '');
  const [satusehatOrgId, setSatusehatOrgId] = useState(settings.satusehatOrgId);
  const [satusehatEnv, setSatusehatEnv] = useState(settings.satusehatEnv);
  const [satusehatClientId, setSatusehatClientId] = useState(settings.satusehatClientId);
  const [satusehatClientSecret, setSatusehatClientSecret] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber || '');
  const [whatsappGatewayEnabled, setWhatsappGatewayEnabled] = useState(
    settings.whatsappGatewayEnabled ?? true
  );
  const [publicServerUrl, setPublicServerUrl] = useState(settings.publicServerUrl || '');
  const [netModeTab, setNetModeTab] = useState<'wifi' | 'cellular'>('wifi');
  const [copiedTextKey, setCopiedTextKey] = useState<string>('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingSatusehat, setTestingSatusehat] = useState(false);

  // New Account Form (Server or Client)
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('dokter');
  const [newAccountType, setNewAccountType] = useState<AccountType>('client');
  const [newPoli, setNewPoli] = useState<string>(CLINIC_POLIS[0]);
  const [newSip, setNewSip] = useState('');
  const [newPhotoDataUrl, setNewPhotoDataUrl] = useState<string | undefined>(undefined);
  const [addingAccount, setAddingAccount] = useState(false);

  // Update Aplikasi & Backup Data State
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [restartingAfterUpdate, setRestartingAfterUpdate] = useState(false);
  const [confirmApplyUpdateOpen, setConfirmApplyUpdateOpen] = useState(false);
  const [updateRepoUrl, setUpdateRepoUrl] = useState(settings.updateRepoUrl || '');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(settings.autoBackupEnabled ?? true);
  const [backupIntervalHours, setBackupIntervalHours] = useState(settings.backupIntervalHours ?? 12);
  const [savingBackupCfg, setSavingBackupCfg] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{
    filename: string;
    patientCount: number;
    recordCount: number;
    payload: Record<string, unknown>;
  } | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement>(null);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Printer Biasa & Printer Thermal Bluetooth State
  const [btStatus, setBtStatus] = useState(() => getBluetoothPrinterStatus());
  const [btPaperWidth, setBtPaperWidth] = useState<ThermalPaperWidth>(() => getThermalPaperWidth());
  const [btBusy, setBtBusy] = useState(false);

  const handleConnectBtPrinter = async () => {
    setBtBusy(true);
    setNotice(null);
    try {
      const deviceName = await connectBluetoothPrinter();
      setBtStatus(getBluetoothPrinterStatus());
      setNotice({
        type: 'ok',
        text: `Printer Bluetooth "${deviceName}" berhasil terhubung dan siap cetak.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const handleDisconnectBtPrinter = () => {
    disconnectBluetoothPrinter();
    setBtStatus(getBluetoothPrinterStatus());
    setNotice({ type: 'ok', text: 'Koneksi printer Bluetooth diputuskan.' });
  };

  const handleTestBtPrint = async () => {
    setBtBusy(true);
    setNotice(null);
    try {
      setThermalPaperWidth(btPaperWidth);
      await printTestBluetooth({
        ...settings,
        clinicName,
        clinicAddress,
        city,
        phone,
      });
      setBtStatus(getBluetoothPrinterStatus());
      setNotice({
        type: 'ok',
        text: `Uji cetak thermal (${btPaperWidth}mm) berhasil dikirim ke printer Bluetooth.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal melakukan uji cetak Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const filteredFonts = useMemo(() => {
    if (fontCategoryFilter === 'Semua') return CLINIC_FONT_OPTIONS;
    return CLINIC_FONT_OPTIONS.filter((f) => f.category === fontCategoryFilter);
  }, [fontCategoryFilter]);

  const activeFlagCount = useMemo(
    () => Object.values(featureFlags).filter(Boolean).length,
    [featureFlags]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isServerAdmin) return;
    setSavingSettings(true);
    setNotice(null);
    try {
      const updated = await apiFetch<ClinicSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          clinicName,
          clinicAddress,
          city,
          phone,
          email,
          kodeFaskes,
          clinicLogoDataUrl,
          satusehatOrgId,
          satusehatEnv,
          satusehatClientId,
          satusehatClientSecret: satusehatClientSecret || undefined,
          whatsappNumber,
          whatsappGatewayEnabled,
          publicServerUrl,
        }),
      });
      onSettingsUpdated(updated);
      onNetworkRefresh?.();
      setSatusehatClientSecret('');
      setNotice({
        type: 'ok',
        text: 'Identitas klinik, logo, WhatsApp Gateway, alamat server seluler, dan kredensial SATUSEHAT berhasil disimpan.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClinicLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isServerAdmin) return;
    setNotice(null);
    try {
      const resized = await resizeImageFileToDataUrl(file, 512, 0.88);
      setClinicLogoDataUrl(resized);
      const updated = await apiFetch<ClinicSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ clinicLogoDataUrl: resized }),
      });
      onSettingsUpdated(updated);
      setNotice({
        type: 'ok',
        text: 'Logo klinik berhasil diperbarui dan langsung diterapkan di header, login, dan kop surat cetak.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengganti logo klinik.',
      });
    }
  };

  const handleResetClinicLogo = async () => {
    if (!isServerAdmin) return;
    setNotice(null);
    try {
      setClinicLogoDataUrl('');
      const updated = await apiFetch<ClinicSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ clinicLogoDataUrl: '' }),
      });
      onSettingsUpdated(updated);
      setNotice({
        type: 'ok',
        text: 'Logo klinik dikembalikan ke emblem bawaan Klinik Wijaya.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset logo klinik.',
      });
    }
  };

  const handleTestSatusehat = async () => {
    setTestingSatusehat(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; endpoint: string }>(
        '/api/satusehat/test',
        { method: 'POST' }
      );
      setNotice({
        type: res.ok ? 'ok' : 'err',
        text: `${res.message} (${res.endpoint})`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menguji koneksi SATUSEHAT.',
      });
    } finally {
      setTestingSatusehat(false);
    }
  };

  const handleThemeChange = async (theme: ThemeId, opacity: number) => {
    onThemeImmediate(theme, opacity);
    try {
      const updated = await apiFetch<ClinicSettings>('/api/settings/theme', {
        method: 'PUT',
        body: JSON.stringify({ activeTheme: theme, glassOpacity: opacity }),
      });
      onSettingsUpdated(updated);
    } catch {
      // visual change already applied
    }
  };

  const handleUiPrefsChange = async (patch: Partial<ClinicUiPreferences>, showSuccess = false) => {
    const nextPrefs: ClinicUiPreferences = { ...uiPrefs, ...patch };
    setUiPrefs(nextPrefs);
    onUiPrefsImmediate?.(nextPrefs);
    try {
      const updated = await apiFetch<ClinicSettings>('/api/settings/theme', {
        method: 'PUT',
        body: JSON.stringify({
          activeTheme: settings.activeTheme,
          glassOpacity: settings.glassOpacity,
          uiPreferences: nextPrefs,
        }),
      });
      onSettingsUpdated(updated);
      if (showSuccess) {
        setNotice({ type: 'ok', text: 'Font dan preferensi tampilan UI berhasil disimpan.' });
      }
    } catch (err) {
      if (showSuccess) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal menyimpan preferensi tampilan.',
        });
      }
    }
  };

  const handleSaveFeaturesAndThresholds = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isServerAdmin) return;
    setSavingFeatures(true);
    setNotice(null);
    try {
      const updated = await apiFetch<ClinicSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          featureFlags,
          uiPreferences: uiPrefs,
        }),
      });
      onSettingsUpdated(updated);
      onUiPrefsImmediate?.(updated.uiPreferences || uiPrefs);
      setNotice({
        type: 'ok',
        text: 'Pengaturan On/Off fitur, ambang peringatan dini TTV, dan keamanan otomatis berhasil disimpan.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan fitur.',
      });
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleResetFeaturesDefault = () => {
    setFeatureFlags(DEFAULT_FLAGS);
    setUiPrefs((prev) => ({
      ...prev,
      idleLockMinutes: DEFAULT_UI_PREFS.idleLockMinutes,
      ttvAlertSystolic: DEFAULT_UI_PREFS.ttvAlertSystolic,
      ttvAlertTemp: DEFAULT_UI_PREFS.ttvAlertTemp,
    }));
  };

  const handleNewAccountPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFileToDataUrl(file, 512, 0.84);
      setNewPhotoDataUrl(resized);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto akun.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleAccountPhotoUpload = async (
    acc: ClinicAccount,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const resized = await resizeImageFileToDataUrl(file, 512, 0.84);
      const updated = await apiFetch<ClinicAccount>(`/api/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ photoDataUrl: resized }),
      });
      onAccountUpdated(updated);
      setNotice({ type: 'ok', text: `Foto profil akun ${updated.fullName} berhasil diperbarui.` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah foto profil akun.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingAccount(true);
    setNotice(null);
    try {
      const created = await apiFetch<ClinicAccount>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          password: newPassword,
          fullName: newFullName,
          role: newRole,
          accountType: newRole === 'server_admin' ? 'server' : newAccountType,
          poli: newPoli,
          sipNumber: newSip || undefined,
          photoDataUrl: newPhotoDataUrl || undefined,
        }),
      });
      onAccountAdded(created);
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      setNewSip('');
      setNewPhotoDataUrl(undefined);
      setNotice({
        type: 'ok',
        text: `Akun ${created.accountType === 'server' ? 'Server' : 'Klien'} (${created.username}) siap digunakan di PC lain.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat akun baru.',
      });
    } finally {
      setAddingAccount(false);
    }
  };

  const handleToggleAccount = async (acc: ClinicAccount) => {
    try {
      const updated = await apiFetch<ClinicAccount>(`/api/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !acc.active }),
      });
      onAccountUpdated(updated);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    }
  };

  const handleToggleModule = async (modId: string) => {
    try {
      const updated = await apiFetch<ClinicModule[]>(`/api/modules/${modId}/toggle`, {
        method: 'PUT',
      });
      onModulesUpdated(updated);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status modul.',
      });
    }
  };

  const copyWithKey = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTextKey(key);
      setTimeout(() => setCopiedTextKey(''), 1800);
    } catch {
      setCopiedTextKey('');
    }
  };

  const handleSaveLabTariff = async (item: LabTestCatalogItem) => {
    const harga = labDraftPrices[item.id] ?? item.harga;
    setSavingTariffId(item.id);
    setNotice(null);
    try {
      const updated = await apiFetch<LabTestCatalogItem>(`/api/tariffs/lab/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ harga }),
      });
      onTariffsUpdated({
        labCatalog: labCatalog.map((l) => (l.id === updated.id ? updated : l)),
        serviceTariffs,
        beds,
      });
      setNotice({
        type: 'ok',
        text: `Tarif lab "${updated.namaPemeriksaan}" diperbarui menjadi Rp ${updated.harga.toLocaleString('id-ID')}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui tarif lab.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleToggleLabActive = async (item: LabTestCatalogItem) => {
    setSavingTariffId(item.id);
    try {
      const updated = await apiFetch<LabTestCatalogItem>(`/api/tariffs/lab/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ aktif: !item.aktif }),
      });
      onTariffsUpdated({
        labCatalog: labCatalog.map((l) => (l.id === updated.id ? updated : l)),
        serviceTariffs,
        beds,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status parameter lab.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleAddLabTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabName.trim()) return;
    setSavingTariffId('new-lab');
    setNotice(null);
    try {
      const created = await apiFetch<LabTestCatalogItem>('/api/tariffs/lab', {
        method: 'POST',
        body: JSON.stringify({
          namaPemeriksaan: newLabName,
          kategori: newLabCat,
          satuan: newLabUnit,
          nilaiRujukan: newLabRef,
          harga: newLabPrice,
        }),
      });
      onTariffsUpdated({
        labCatalog: [...labCatalog, created],
        serviceTariffs,
        beds,
      });
      setNewLabName('');
      setNotice({
        type: 'ok',
        text: `Parameter lab "${created.namaPemeriksaan}" berhasil ditambahkan.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah parameter lab.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleSaveServiceTariff = async (item: ServiceTariffItem) => {
    const harga = srvDraftPrices[item.id] ?? item.harga;
    setSavingTariffId(item.id);
    setNotice(null);
    try {
      const updated = await apiFetch<ServiceTariffItem>(`/api/tariffs/service/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ harga }),
      });
      onTariffsUpdated({
        labCatalog,
        serviceTariffs: serviceTariffs.map((s) => (s.id === updated.id ? updated : s)),
        beds,
      });
      setNotice({
        type: 'ok',
        text: `Tarif layanan "${updated.namaLayanan}" diperbarui menjadi Rp ${updated.harga.toLocaleString('id-ID')}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui tarif layanan.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleToggleServiceActive = async (item: ServiceTariffItem) => {
    setSavingTariffId(item.id);
    try {
      const updated = await apiFetch<ServiceTariffItem>(`/api/tariffs/service/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ aktif: !item.aktif }),
      });
      onTariffsUpdated({
        labCatalog,
        serviceTariffs: serviceTariffs.map((s) => (s.id === updated.id ? updated : s)),
        beds,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status layanan.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleSelectTariffsExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTariffImportError('');
    setTariffImportFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapped = mapRowsToTariffs(parsed.records, tariffTab);
      if (mapped.validRows.length === 0) {
        setTariffImportRows([]);
        setTariffImportWarnings(mapped.warnings);
        setTariffImportError(
          'Tidak ditemukan baris tarif harga yang valid. Pastikan ada kolom Kode/Nama dan Harga.'
        );
        return;
      }
      setTariffImportRows(mapped.validRows);
      setTariffImportWarnings(mapped.warnings);
    } catch (err) {
      setTariffImportRows([]);
      setTariffImportWarnings([]);
      setTariffImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const handleConfirmImportTariffs = async () => {
    if (tariffImportRows.length === 0) return;
    setImportingTariffs(true);
    setTariffImportError('');
    setTariffImportProgress('');
    const CHUNK_SIZE = 1500;
    const total = tariffImportRows.length;
    const totalBatches = Math.max(1, Math.ceil(total / CHUNK_SIZE));
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let latestLabCatalog = labCatalog;
    let latestServiceTariffs = serviceTariffs;
    let latestBeds = beds;

    try {
      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx += 1) {
        const start = batchIdx * CHUNK_SIZE;
        const chunk = tariffImportRows.slice(start, start + CHUNK_SIZE);
        const isLast = batchIdx === totalBatches - 1;
        setTariffImportProgress(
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
          labCatalog: LabTestCatalogItem[];
          serviceTariffs: ServiceTariffItem[];
          beds: InpatientBed[];
        }>('/api/tariffs/import', {
          method: 'POST',
          body: JSON.stringify({
            returnList: isLast,
            rows: chunk,
          }),
        });
        totalInserted += res.insertedCount || 0;
        totalUpdated += res.updatedCount || 0;
        totalSkipped += res.skippedCount || 0;
        if (isLast) {
          if (Array.isArray(res.labCatalog)) latestLabCatalog = res.labCatalog;
          if (Array.isArray(res.serviceTariffs)) latestServiceTariffs = res.serviceTariffs;
          if (Array.isArray(res.beds)) latestBeds = res.beds;
        }
      }

      onTariffsUpdated({
        labCatalog: latestLabCatalog,
        serviceTariffs: latestServiceTariffs,
        beds: latestBeds,
      });
      setShowTariffImportModal(false);
      setTariffImportRows([]);
      setTariffImportFileName('');
      setTariffImportWarnings([]);
      setNotice({
        type: 'ok',
        text: `Import Excel tarif harga selesai: ${totalInserted.toLocaleString('id-ID')} ditambahkan, ${totalUpdated.toLocaleString('id-ID')} diperbarui, ${totalSkipped.toLocaleString('id-ID')} dilewati.`,
      });
    } catch (err) {
      setTariffImportError(
        err instanceof Error ? err.message : 'Gagal mengimpor tarif harga dari Excel.'
      );
    } finally {
      setImportingTariffs(false);
      setTariffImportProgress('');
    }
  };

  const handleAddServiceTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSrvName.trim()) return;
    setSavingTariffId('new-srv');
    setNotice(null);
    try {
      const created = await apiFetch<ServiceTariffItem>('/api/tariffs/service', {
        method: 'POST',
        body: JSON.stringify({
          namaLayanan: newSrvName,
          kategori: newSrvCat,
          harga: newSrvPrice,
        }),
      });
      onTariffsUpdated({
        labCatalog,
        serviceTariffs: [...serviceTariffs, created],
        beds,
      });
      setNewSrvName('');
      setNotice({
        type: 'ok',
        text: `Tarif layanan "${created.namaLayanan}" berhasil ditambahkan.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah layanan.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleSaveBedTariff = async (bed: InpatientBed) => {
    const tarifPerHari = bedDraftPrices[bed.id] ?? bed.tarifPerHari;
    setSavingTariffId(bed.id);
    setNotice(null);
    try {
      const updated = await apiFetch<InpatientBed>(`/api/tariffs/bed/${bed.id}`, {
        method: 'PUT',
        body: JSON.stringify({ tarifPerHari }),
      });
      onTariffsUpdated({
        labCatalog,
        serviceTariffs,
        beds: beds.map((b) => (b.id === updated.id ? updated : b)),
      });
      setNotice({
        type: 'ok',
        text: `Tarif kamar "${updated.namaKamar}" diperbarui menjadi Rp ${updated.tarifPerHari.toLocaleString('id-ID')}/hari.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui tarif kamar.',
      });
    } finally {
      setSavingTariffId(null);
    }
  };

  const handleCheckUpdate = async (silent = false, customRepoUrl?: string) => {
    setCheckingUpdate(true);
    if (!silent) setNotice(null);
    try {
      const targetUrl = (customRepoUrl ?? updateRepoUrl).trim();
      const query = targetUrl ? `?url=${encodeURIComponent(targetUrl)}` : '';
      const info = await apiFetch<AppUpdateInfo>(`/api/app/update/check${query}`);
      setUpdateInfo(info);
      if (!silent) {
        setNotice({
          type: 'ok',
          text: info.hasUpdate
            ? `Pembaruan tersedia: v${info.latestVersion} (saat ini v${info.currentVersion}).`
            : `Pemeriksaan selesai: Klinik Wijaya v${info.currentVersion}. ${info.updateHint}`,
        });
      }
    } catch (err) {
      if (!silent) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memeriksa pembaruan aplikasi.',
        });
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleSaveUpdateAndBackupConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isServerAdmin) return;
    setSavingBackupCfg(true);
    setNotice(null);
    try {
      const updated = await apiFetch<ClinicSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          updateRepoUrl,
          autoBackupEnabled,
          backupIntervalHours,
        }),
      });
      onSettingsUpdated(updated);
      await handleCheckUpdate(false, updateRepoUrl);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan backup & update.',
      });
    } finally {
      setSavingBackupCfg(false);
    }
  };

  const handleApplyUpdate = async () => {
    setConfirmApplyUpdateOpen(false);
    setApplyingUpdate(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        applied: boolean;
        restarting?: boolean;
        installMode?: 'source_git' | 'source_folder' | 'packaged_readonly';
        version: string;
        commitSha?: string;
        safetySnapshot: BackupSnapshot;
        message: string;
      }>('/api/app/update/apply', {
        method: 'POST',
        body: JSON.stringify({
          repoUrl: updateRepoUrl.trim() || undefined,
        }),
      });
      onBackupCreated(res.safetySnapshot);

      if (!res.applied) {
        setNotice({ type: 'err', text: res.message });
        void handleCheckUpdate(true);
        return;
      }

      setNotice({ type: 'ok', text: res.message });
      if (res.restarting) {
        setRestartingAfterUpdate(true);
        // Wait briefly for server close/restart, then poll until new server responds and hard-reload UI
        setTimeout(() => {
          let attempts = 0;
          const timer = window.setInterval(async () => {
            attempts += 1;
            try {
              const ping = await fetch('/api/auth/status', { cache: 'no-store' });
              if (ping.ok) {
                window.clearInterval(timer);
                window.location.reload();
                return;
              }
            } catch {
              // server still restarting
            }
            if (attempts >= 45) {
              window.clearInterval(timer);
              setRestartingAfterUpdate(false);
              setNotice({
                type: 'err',
                text: 'Build pembaruan selesai, namun server belum merespons restart otomatis. Silakan muat ulang browser (F5) atau jalankan ./MULAI_KLINIK_WIJAYA_LINUX.sh.',
              });
            }
          }, 1000);
        }, 1600);
      } else {
        void handleCheckUpdate(true);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menjalankan proses pembaruan aplikasi.',
      });
    } finally {
      setApplyingUpdate(false);
    }
  };

  const handleCreateBackupNow = async () => {
    setCreatingBackup(true);
    setNotice(null);
    try {
      const snap = await apiFetch<BackupSnapshot>('/api/backups/create', { method: 'POST' });
      onBackupCreated(snap);
      setNotice({
        type: 'ok',
        text: `Snapshot backup ${snap.filename} (${snap.patientCount} pasien, ${snap.recordCount} RM) berhasil dibuat dengan checksum SHA-256.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat snapshot backup.',
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadProtected = async (url: string, filename: string) => {
    try {
      const token = getAuthToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Gagal mengunduh file cadangan.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh file cadangan.',
      });
    }
  };

  const handleExportFullJsonBackup = async () => {
    setNotice(null);
    try {
      const payload = await apiFetch<Record<string, unknown>>('/api/backups/export-payload');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const filename = `klinik-wijaya-full-${stamp}.kwbackup.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      setNotice({ type: 'ok', text: `Cadangan JSON lengkap (${filename}) berhasil diunduh.` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengekspor JSON backup.',
      });
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        backupFormat?: string;
        patients?: unknown[];
        records?: unknown[];
      };
      if (
        parsed.backupFormat !== 'klinik-wijaya-rm-v1' ||
        !Array.isArray(parsed.patients) ||
        !Array.isArray(parsed.records)
      ) {
        throw new Error('File bukan arsip backup Klinik Wijaya yang valid (klinik-wijaya-rm-v1).');
      }
      setRestoreMode('merge');
      setPendingRestoreFile({
        filename: file.name,
        patientCount: parsed.patients.length,
        recordCount: parsed.records.length,
        payload: parsed as Record<string, unknown>,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file backup.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestoreFile = async () => {
    if (!pendingRestoreFile) return;
    const { filename, payload } = pendingRestoreFile;
    setPendingRestoreFile(null);
    setRestoringBackup(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; patientCount: number; recordCount: number }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: JSON.stringify({ backupData: payload, mode: restoreMode }),
        }
      );
      setNotice({
        type: 'ok',
        text: `Pemulihan data dari "${filename}" berhasil (${res.patientCount} pasien, ${res.recordCount} RM aktif).`,
      });
      onRestoreCompleted();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memulihkan database dari file.',
      });
    } finally {
      setRestoringBackup(false);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div
          className={`p-3.5 rounded-lg border text-xs ${
            notice.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap gap-1.5">
        {[
          { id: 'appearance' as const, label: `Tampilan, ${CLINIC_FONT_OPTIONS.length} Font & Tema`, icon: Palette },
          {
            id: 'features' as const,
            label: `Fitur On/Off & Otomatisasi (${activeFlagCount}/15)`,
            icon: Sliders,
          },
          { id: 'clinic' as const, label: 'Identitas Faskes & SATUSEHAT', icon: KeyRound },
          {
            id: 'network' as const,
            label: `Multi-PC, HP & Foto Akun (${accounts.length})`,
            icon: Monitor,
          },
          { id: 'tariffs' as const, label: 'Master Tarif & Modul', icon: Tags },
          {
            id: 'update_backup' as const,
            label: `Update & Backup Data (${backups.length})`,
            icon: DatabaseBackup,
          },
          {
            id: 'guide' as const,
            label: 'Panduan Teknis & Server-Klien',
            icon: BookOpen,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSettingsTab(tab.id);
                if (tab.id === 'update_backup' && !updateInfo && !checkingUpdate) {
                  void handleCheckUpdate(true);
                }
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                active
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

      {/* TAB 1: TAMPILAN, 14 PILIHAN FONT & TEMA VISTA */}
      {settingsTab === 'appearance' && (
        <div className="space-y-5">
          {/* 1A. Pengaturan Jenis Font (14 Pilihan Font) */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Pilihan Jenis Huruf / Font Aplikasi ({CLINIC_FONT_OPTIONS.length} Jenis Font)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pilih gaya huruf yang paling nyaman dibaca untuk rekam medis, tabel apotek, dan formulir surat. Perubahan langsung diterapkan.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'Semua',
                    'Sans Klinis',
                    'Klasik Desktop',
                    'Geometris',
                    'Humanis',
                    'Serif Klasik',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFontCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      fontCategoryFilter === cat
                        ? 'vista-primary-button font-semibold'
                        : 'vista-aero-button text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredFonts.map((font) => {
                const active = (uiPrefs.fontFamily || 'plus-jakarta') === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => void handleUiPrefsChange({ fontFamily: font.id as ClinicFontId }, true)}
                    className={`p-3.5 rounded-lg border text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
                      active
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/75 dark:bg-teal-950/40 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className="text-sm font-bold text-slate-900 dark:text-white"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.name}
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">{font.category}</span>
                        {active && <Check className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
                      </div>
                    </div>
                    <div
                      className="text-xs text-slate-800 dark:text-slate-200 py-1.5 px-2 rounded bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 mb-1.5 truncate"
                      style={{ fontFamily: font.cssFamily }}
                    >
                      RM-0042 · dr. Andi — TD 120/80 mmHg · Paracetamol 3x1
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {font.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 1B. Skala Font, Kepadatan, Animasi & Catatan Struk */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Skala Ukuran Huruf
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'compact', label: 'Padat (14px)' },
                      { id: 'normal', label: 'Standar (16px)' },
                      { id: 'large', label: 'Besar (17.5px)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handleUiPrefsChange({ fontScale: opt.id }, true)}
                      className={`py-2 px-2 rounded-md font-medium cursor-pointer ${
                        uiPrefs.fontScale === opt.id
                          ? 'vista-primary-button font-semibold'
                          : 'vista-aero-button text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Kepadatan &amp; Animasi Layar
                </label>
                <div className="grid grid-cols-2 gap-1.5 mb-2">
                  {(
                    [
                      { id: 'comfortable', label: 'Nyaman' },
                      { id: 'compact', label: 'Ringkas' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => void handleUiPrefsChange({ density: d.id }, true)}
                      className={`py-1.5 px-2 rounded-md font-medium cursor-pointer ${
                        uiPrefs.density === d.id
                          ? 'vista-primary-button font-semibold'
                          : 'vista-aero-button text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uiPrefs.animationsEnabled}
                    onChange={(e) =>
                      void handleUiPrefsChange({ animationsEnabled: e.target.checked }, true)
                    }
                    className="rounded border-slate-300 text-teal-700"
                  />
                  Aktifkan animasi transisi &amp; kilau kaca Aero
                </label>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tagline Klinik (Header)
                  </label>
                  <input
                    type="text"
                    value={uiPrefs.clinicTagline}
                    onChange={(e) => setUiPrefs((p) => ({ ...p, clinicTagline: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Kaki Kwitansi &amp; Struk Apotek
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={uiPrefs.receiptFooterNote}
                      onChange={(e) =>
                        setUiPrefs((p) => ({ ...p, receiptFooterNote: e.target.value }))
                      }
                      className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUiPrefsChange({}, true)}
                      className="vista-primary-button px-3 py-1.5 rounded-md font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Simpan
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 1C. Theme Switcher (Available to all users) */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Tema UI Windows Vista Aero Glass ({VISTA_THEMES.length} Varian)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ubah tampilan kaca desktop &amp; mode terang/gelap kapan saja sesuai kenyamanan mata.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Transparansi Kaca ({settings.glassOpacity}%)
                </span>
                <input
                  type="range"
                  min={60}
                  max={95}
                  value={settings.glassOpacity}
                  onChange={(e) =>
                    void handleThemeChange(settings.activeTheme, Number(e.target.value))
                  }
                  className="w-28 accent-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {VISTA_THEMES.map((t) => {
                const active = settings.activeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleThemeChange(t.id, settings.glassOpacity)}
                    className={`p-3.5 rounded-lg border text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer ${
                      active
                        ? 'border-teal-700 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/40 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        {t.previewSwatches.map((hex) => (
                          <span
                            key={hex}
                            className="w-4 h-4 rounded-sm border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium">
                        <span
                          className={
                            t.isDark
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {t.isDark ? 'Gelap' : 'Terang'}
                        </span>
                        {active && <Check className="w-4 h-4 text-teal-700 dark:text-teal-400" />}
                      </div>
                    </div>
                    <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {t.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: KUSTOMISASI FITUR ON/OFF & SARAN OTOMATISASI KLINIK */}
      {settingsTab === 'features' && (
        <form
          onSubmit={handleSaveFeaturesAndThresholds}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Sakelar Fitur (On / Off), Peringatan Dini TTV &amp; Otomatisasi Klinik
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isServerAdmin
                    ? 'Aktifkan atau nonaktifkan fitur klinik sesuai SOP operasional tanpa mengubah kode aplikasi.'
                    : 'Mode baca: hanya Akun Server Admin yang dapat mengubah sakelar fitur global.'}
                </p>
              </div>
            </div>
            {isServerAdmin && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetFeaturesDefault}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Bawaan
                </button>
                <button
                  type="submit"
                  disabled={savingFeatures}
                  className="vista-primary-button px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingFeatures ? 'Menyimpan...' : 'Simpan Pengaturan Fitur'}
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              {
                groupTitle: 'A. Antrean, Daftar Online & Suara',
                items: [
                  {
                    key: 'enableVoiceQueueCall' as const,
                    label: 'Panggilan Suara Antrean (TTS Indonesia)',
                    desc: 'Membacakan nomor antrean & nama pasien lewat speaker ruang tunggu saat dipanggil.',
                  },
                  {
                    key: 'enableWaRegistration' as const,
                    label: 'Daftar Online & Notifikasi WhatsApp',
                    desc: 'Menampilkan format pesan daftar WA otomatis & tombol balas WhatsApp di antrean.',
                  },
                  {
                    key: 'enableOnlinePortal' as const,
                    label: 'Portal Pendaftaran Mandiri Pasien (Web & QR)',
                    desc: 'Mengizinkan pasien mendaftar langsung via link atau scan QR Code dari HP.',
                  },
                ],
              },
              {
                groupTitle: 'B. Pemeriksaan EMR 1-Tab & Resep',
                items: [
                  {
                    key: 'enableSoapTemplates' as const,
                    label: 'Template Cepat SOAP Poliklinik',
                    desc: 'Menampilkan tombol isian cepat keluhan & anjuran untuk kasus umum (ISPA, Hipertensi, dll).',
                  },
                  {
                    key: 'enableIcd10Suggest' as const,
                    label: 'Saran Kode Diagnosis ICD-10 Otomatis',
                    desc: 'Menampilkan autocomplete kode ICD-10 Kemenkes saat dokter mengetik diagnosis.',
                  },
                  {
                    key: 'enableDrugAutocomplete' as const,
                    label: 'Autocomplete Obat & Cek Stok Apotek Live',
                    desc: 'Menyarankan obat dari formularium & stok apotek saat mengetik resep.',
                  },
                  {
                    key: 'enableCopyPrescription' as const,
                    label: 'Salin Resep Kunjungan Sebelumnya (1-Klik)',
                    desc: 'Tombol copy resep dari panel riwayat 5+ kunjungan terakhir pada Pemeriksaan 1-Tab.',
                  },
                  {
                    key: 'enableGoogleDrivePicker' as const,
                    label: 'Lampiran Berkas Medis Google Drive',
                    desc: 'Integrasi unggah & pilih foto Rontgen/EKG/hasil lab dari Google Drive di lembar EMR.',
                  },
                  {
                    key: 'enableSatusehatAutoHint' as const,
                    label: 'Indikator Kesiapan Sinkronisasi SATUSEHAT',
                    desc: 'Menampilkan status kelengkapan NIK & ICD-10 sebelum pengiriman FHIR R4.',
                  },
                ],
              },
              {
                groupTitle: 'C. Apotek, Rawat Inap & Promosi WA AI',
                items: [
                  {
                    key: 'enableDirectPharmacySales' as const,
                    label: 'Beli Obat & BMHP Bebas (Tanpa Dokter)',
                    desc: 'Mengaktifkan kasir penjualan langsung di apotek untuk pasien beli obat/BMHP tanpa antre dokter.',
                  },
                  {
                    key: 'enableInpatientTtvChart' as const,
                    label: 'Grafik Perkembangan TTV Rawat Inap',
                    desc: 'Menampilkan grafik tren TD Sistol/Diastol, Nadi, Suhu & SpO2 pada pantauan rawat inap.',
                  },
                  {
                    key: 'enableTtvEarlyWarning' as const,
                    label: 'Peringatan Dini TTV Abnormal (Early Warning)',
                    desc: 'Menandai warna merah/ambang batas otomatis jika tensi atau suhu melewati batas aman.',
                  },
                  {
                    key: 'enablePromoStatusAi' as const,
                    label: 'Poster Promo Status WhatsApp Tim Bertugas (AI)',
                    desc: 'Menggabungkan foto dokter, perawat & admin piket hari ini menjadi poster Status WA.',
                  },
                ],
              },
              {
                groupTitle: 'D. Akuntansi, Pajak & Keamanan Kerja',
                items: [
                  {
                    key: 'enableAutoAccountingSync' as const,
                    label: 'Sinkronisasi Otomatis Kasir & Apotek ke Akuntansi',
                    desc: 'Mencatat otomatis setiap pelunasan tagihan & penjualan bebas apotek ke jurnal pemasukan.',
                  },
                  {
                    key: 'enableAutoLockIdle' as const,
                    label: 'Kunci Layar Otomatis Saat Tidak Aktif (Auto-Lock)',
                    desc: 'Mengeluarkan sesi staf otomatis setelah komputer ditinggal tanpa aktivitas sesuai durasi menit.',
                  },
                ],
              },
            ].map((group) => (
              <div
                key={group.groupTitle}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3"
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                  {group.groupTitle}
                </div>
                <div className="space-y-2.5">
                  {group.items.map((item) => {
                    const checked = featureFlags[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex items-start justify-between gap-3 p-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 cursor-pointer"
                      >
                        <div className="space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {item.desc}
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-2 pt-0.5">
                          <span
                            className={`text-[11px] font-mono font-bold ${
                              checked
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {checked ? 'ON' : 'OFF'}
                          </span>
                          <input
                            type="checkbox"
                            disabled={!isServerAdmin}
                            checked={checked}
                            onChange={(e) =>
                              setFeatureFlags((prev) => ({
                                ...prev,
                                [item.key]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 rounded border-slate-300 text-teal-700 cursor-pointer"
                          />
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Saran Fitur Tambahan: Ambang Batas Peringatan Dini TTV & Idle Lock */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Parameter Peringatan Dini Klinis (Early Warning) &amp; Keamanan Session
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Batas Alarm TD Sistolik Tinggi (mmHg)
                </label>
                <input
                  type="number"
                  min={110}
                  max={220}
                  disabled={!isServerAdmin}
                  value={uiPrefs.ttvAlertSystolic}
                  onChange={(e) =>
                    setUiPrefs((p) => ({ ...p, ttvAlertSystolic: Number(e.target.value) || 140 }))
                  }
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Batas Alarm Demam Suhu Tubuh (°C)
                </label>
                <input
                  type="number"
                  step={0.1}
                  min={36.5}
                  max={42}
                  disabled={!isServerAdmin}
                  value={uiPrefs.ttvAlertTemp}
                  onChange={(e) =>
                    setUiPrefs((p) => ({ ...p, ttvAlertTemp: Number(e.target.value) || 38.0 }))
                  }
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Durasi Kunci Otomatis Idle (Menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={!isServerAdmin}
                  value={uiPrefs.idleLockMinutes}
                  onChange={(e) =>
                    setUiPrefs((p) => ({ ...p, idleLockMinutes: Number(e.target.value) || 15 }))
                  }
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: Identitas Faskes & SATUSEHAT Credentials (Server Admin Only) */}
      {settingsTab === 'clinic' && (
      <form
        onSubmit={handleSaveSettings}
        className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Pengaturan Identitas Klinik &amp; Secret Key SATUSEHAT
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isServerAdmin
                  ? 'Secret Key disimpan terisolasi di server dan tidak dikirim ke klien.'
                  : 'Mode baca: hanya Akun Server yang berwenang mengubah konfigurasi Faskes & Secret Key.'}
              </p>
            </div>
          </div>

          {isServerAdmin && (
            <button
              type="button"
              disabled={testingSatusehat}
              onClick={() => void handleTestSatusehat()}
              className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
            >
              {testingSatusehat ? 'Menguji OAuth2...' : 'Uji Koneksi SATUSEHAT'}
            </button>
          )}
        </div>

        {/* Logo Klinik Uploader & Preview */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
              alt="Logo Klinik"
              className="w-14 h-14 rounded-lg object-cover border border-slate-300 dark:border-slate-700 bg-white shrink-0"
            />
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-white">
                Logo Resmi Klinik (Otomatis Link ke Semua Dokumen)
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Otomatis sinkron ke kop Surat Medis, Informed Consent, Kwitansi Kasir, Struk Apotek, Hasil Lab, Ringkasan Rekam Medis, Tiket Antrean, Laporan Keuangan, serta Login &amp; Portal Pasien.
              </p>
            </div>
          </div>
          {isServerAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                {clinicLogoDataUrl ? 'Ganti Logo Klinik' : 'Unggah Logo Klinik'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleClinicLogoUpload(e)}
                />
              </label>
              {clinicLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => void handleResetClinicLogo()}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Emblem Bawaan
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Klinik
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kode Faskes Kemenkes
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={kodeFaskes}
              onChange={(e) => setKodeFaskes(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              No. Telepon Klinik
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Alamat Lengkap Klinik
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={clinicAddress}
              onChange={(e) => setClinicAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kota / Kabupaten
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Environment SATUSEHAT
            </label>
            <select
              disabled={!isServerAdmin}
              value={satusehatEnv}
              onChange={(e) => setSatusehatEnv(e.target.value as 'sandbox' | 'production')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            >
              <option value="sandbox">Sandbox / Staging Kemenkes</option>
              <option value="production">Production Kemenkes</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Organization ID
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              value={satusehatOrgId}
              onChange={(e) => setSatusehatOrgId(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Client ID SATUSEHAT
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              placeholder="Client ID dari portal SATUSEHAT"
              value={satusehatClientId}
              onChange={(e) => setSatusehatClientId(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Secret Key {settings.hasSatusehatSecret ? `(${settings.satusehatSecretMasked})` : ''}
            </label>
            <input
              type="password"
              disabled={!isServerAdmin}
              placeholder={
                settings.hasSatusehatSecret
                  ? 'Kosongkan jika tidak diubah'
                  : 'Masukkan Secret Key'
              }
              value={satusehatClientSecret}
              onChange={(e) => setSatusehatClientSecret(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
        </div>

        {/* WhatsApp Gateway & Public Cellular Server URL */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nomor WhatsApp Resmi Klinik (Format 628...)
            </label>
            <input
              type="text"
              disabled={!isServerAdmin}
              placeholder="6281234567890"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Alamat Server Internet / Data Seluler (Tunnel / Domain)
            </label>
            <input
              type="url"
              disabled={!isServerAdmin}
              placeholder="https://klinik.contoh.trycloudflare.com"
              value={publicServerUrl}
              onChange={(e) => setPublicServerUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div className="pb-1.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isServerAdmin}
                checked={whatsappGatewayEnabled}
                onChange={(e) => setWhatsappGatewayEnabled(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Aktifkan Pendaftaran Antrean via WhatsApp
            </label>
          </div>
        </div>

        {isServerAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Klinik, WA & Jaringan'}
            </button>
          </div>
        )}
      </form>
      )}

      {/* Pengaturan Printer Biasa & Printer Thermal Bluetooth (di Tab Identitas Klinik) */}
      {settingsTab === 'clinic' && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Bluetooth className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Pengaturan Printer (Printer Biasa &amp; Printer Thermal Bluetooth)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hubungkan printer struk Bluetooth ESC/POS (58mm / 80mm) atau gunakan printer biasa A4/Thermal via dialog cetak sistem.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Lebar Kertas Thermal Default"
                value={btPaperWidth}
                onChange={(e) => {
                  const width = e.target.value as ThermalPaperWidth;
                  setBtPaperWidth(width);
                  setThermalPaperWidth(width);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="58">Thermal 58mm (32 kolom)</option>
                <option value="80">Thermal 80mm (48 kolom)</option>
              </select>
              {btStatus.connected ? (
                <button
                  type="button"
                  onClick={handleDisconnectBtPrinter}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 cursor-pointer"
                >
                  Putus Bluetooth ({btStatus.deviceName})
                </button>
              ) : (
                <button
                  type="button"
                  disabled={btBusy || !isBluetoothSupported()}
                  onClick={() => void handleConnectBtPrinter()}
                  className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {btBusy ? 'Menghubungkan...' : 'Hubungkan Printer Bluetooth'}
                </button>
              )}
              <button
                type="button"
                disabled={btBusy || !isBluetoothSupported()}
                onClick={() => void handleTestBtPrint()}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                Uji Cetak Bluetooth
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Uji Printer Biasa
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Bluetooth className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Status Printer Bluetooth Direct (Web Bluetooth ESC/POS)
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                {btStatus.connected ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    Terhubung ke: {btStatus.deviceName} (Siap cetak kwitansi, struk apotek, tiket antrean, &amp; ringkasan RM)
                  </span>
                ) : btStatus.deviceName ? (
                  <span>
                    Perangkat terakhir: <strong>{btStatus.deviceName}</strong> (klik Hubungkan atau langsung tekan tombol Bluetooth saat mencetak).
                  </span>
                ) : (
                  <span>Belum ada printer Bluetooth terhubung. Gunakan Chrome / Edge / Chromium untuk pairing BLE langsung.</span>
                )}
              </div>
              {!isBluetoothSupported() && (
                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                  Browser ini tidak mendukung Web Bluetooth API. Gunakan tombol <strong>Printer Biasa</strong> untuk mencetak via printer sistem (CUPS/Windows).
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                Printer Biasa (USB / Wi-Fi / Bluetooth OS Linux &amp; Windows)
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Semua dokumen (Kwitansi Kasir, Struk Apotek, Surat Medis, Informed Consent, Hasil Lab, Tiket Antrean, dan Ringkasan RM) mendukung pilihan kertas <strong>A4</strong>, <strong>Thermal 58mm</strong>, dan <strong>Thermal 80mm</strong> menggunakan tombol <strong>Printer Biasa</strong>.
              </p>
            </div>
          </div>

          {/* Printable Test Sheet Preview (hidden on screen, printed cleanly when testing Uji Printer Biasa) */}
          <div className="hidden print:block print-sheet p-5 bg-white text-slate-900 space-y-2 text-xs">
            <div className="flex items-center gap-3 border-b-2 border-slate-900 pb-2">
              <img
                src={clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                alt="Logo Klinik"
                className="w-12 h-12 object-contain rounded"
              />
              <div>
                <div className="font-bold text-base uppercase">{clinicName}</div>
                <div>{clinicAddress}{city ? `, ${city}` : ''}</div>
                <div>Telp {phone}</div>
              </div>
            </div>
            <div className="font-semibold pt-1">UJI CETAK KOP SURAT &amp; PRINTER KLINIK</div>
            <p>Konfigurasi printer biasa dan kop identitas klinik aktif dan siap digunakan.</p>
          </div>
        </div>
      )}

      {/* TAB 4: Konektivitas Multi-PC (Wi-Fi Router LAN), Data Seluler & HP + Akun */}
      {settingsTab === 'network' && (
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Koneksi Multi-PC, Wi-Fi Router, Data Seluler &amp; HP ({connectedNodes.length} Perangkat Aktif)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scan QR Code dari kamera HP atau buka alamat server di browser laptop klien lain.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNetModeTab('wifi')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                netModeTab === 'wifi'
                  ? 'vista-primary-button'
                  : 'vista-aero-button text-slate-800 dark:text-slate-100'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              Wi-Fi Router (LAN)
            </button>
            <button
              type="button"
              onClick={() => setNetModeTab('cellular')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                netModeTab === 'cellular'
                  ? 'vista-primary-button'
                  : 'vista-aero-button text-slate-800 dark:text-slate-100'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Data Seluler &amp; HP
            </button>
          </div>
        </div>

        {/* Network Mode Panels with Live QR Codes */}
        {netModeTab === 'wifi' ? (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Pastikan komputer server &amp; komputer/HP klien terhubung ke <strong>Wi-Fi Router yang sama</strong> di klinik (Windows Firewall port <span className="font-mono">{networkInfo?.port ?? 3000}</span> terbuka).
            </div>
            {networkInfo && networkInfo.lanUrls.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {networkInfo.lanUrls.map((ep) => (
                  <div
                    key={ep.address}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row items-center gap-4"
                  >
                    <QrCodeBox value={ep.url} size={116} label="Scan dari HP (Wi-Fi)" />
                    <div className="flex-1 min-w-0 space-y-2 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Adapter {ep.iface} · <span className="font-mono">{ep.address}</span>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-500">URL Workstation (Login Staf/HP):</div>
                        <div className="flex items-center gap-1.5">
                          <code className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] truncate flex-1">
                            {ep.url}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyWithKey(`ws-${ep.address}`, ep.url)}
                            className="vista-aero-button px-2 py-1 rounded text-[11px] cursor-pointer shrink-0"
                          >
                            {copiedTextKey === `ws-${ep.address}` ? 'Disalin' : 'Salin'}
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-500">URL Portal Pasien (Daftar Online):</div>
                        <div className="flex items-center gap-1.5">
                          <code className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] truncate flex-1">
                            {ep.portalUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyWithKey(`pt-${ep.address}`, ep.portalUrl)}
                            className="vista-aero-button px-2 py-1 rounded text-[11px] cursor-pointer shrink-0"
                          >
                            {copiedTextKey === `pt-${ep.address}` ? 'Disalin' : 'Salin'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <QrCodeBox value={window.location.origin} size={116} label="Scan URL Aktif" />
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Alamat Server Aktif: <span className="font-mono">{window.location.origin}</span>
                  </div>
                  <p>Gunakan IP lokal komputer server (contoh <code className="font-mono">http://192.168.1.10:3000</code>) saat dijalankan di PC klinik.</p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-5 flex flex-wrap justify-center gap-4">
                <QrCodeBox
                  value={networkInfo?.publicBaseUrl || window.location.origin}
                  size={120}
                  label="Workstation (4G/5G Seluler)"
                />
                <QrCodeBox
                  value={`${networkInfo?.publicBaseUrl || window.location.origin}/?portal=online`}
                  size={120}
                  label="Daftar Online Pasien"
                />
              </div>
              <div className="md:col-span-7 space-y-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Alamat Akses Internet / Data Seluler Aktif:
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs truncate flex-1 text-slate-900 dark:text-white">
                      {networkInfo?.publicBaseUrl || window.location.origin}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void copyWithKey(
                          'pub-url',
                          networkInfo?.publicBaseUrl || window.location.origin
                        )
                      }
                      className="vista-aero-button px-2.5 py-1.5 rounded text-xs cursor-pointer flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedTextKey === 'pub-url' ? 'Disalin' : 'Salin'}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <MessageCircle className="w-3 h-3 text-emerald-600" />
                    Endpoint Webhook WhatsApp Otomatis (Meta / Fonnte / Wablas):
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs truncate flex-1 text-slate-900 dark:text-white">
                      {networkInfo?.whatsappWebhookUrl || `${window.location.origin}/api/webhooks/whatsapp`}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void copyWithKey(
                          'wa-hook',
                          networkInfo?.whatsappWebhookUrl || `${window.location.origin}/api/webhooks/whatsapp`
                        )
                      }
                      className="vista-aero-button px-2.5 py-1.5 rounded text-xs cursor-pointer"
                    >
                      {copiedTextKey === 'wa-hook' ? 'Disalin' : 'Salin'}
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>Cara Terhubung Via Data Seluler (4G/5G):</strong> Jalankan{' '}
                  <code className="font-mono text-teal-700 dark:text-teal-400">
                    cloudflared tunnel --url http://localhost:3000
                  </code>{' '}
                  atau gunakan IP Publik / Tailscale, lalu tempelkan URL HTTPS-nya ke kolom{' '}
                  <strong>Alamat Server Internet / Data Seluler</strong> di atas agar dokter, klien luar klinik, dan HP seluler dapat langsung masuk.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Connected Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {connectedNodes.map((node) => (
            <div
              key={node.sessionId}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs"
            >
              <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                <span>{node.pcLabel}</span>
                <span className="text-teal-700 dark:text-teal-400">
                  {node.accountType === 'server' ? 'Server' : 'Klien'}
                </span>
              </div>
              <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                {node.fullName} (@{node.username})
              </div>
            </div>
          ))}
        </div>

        {isServerAdmin && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
            <form
              onSubmit={handleCreateAccount}
              className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <UserPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Tambah Akun Server / Klien Baru
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Kata sandi (min 6)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Nama Lengkap & Gelar (misal: dr. Ratna Sari)"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={newRole}
                  onChange={(e) => {
                    const role = e.target.value as UserRole;
                    setNewRole(role);
                    setNewAccountType(role === 'server_admin' ? 'server' : 'client');
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="dokter">Dokter (Akun Klien)</option>
                  <option value="perawat">Perawat (Akun Klien)</option>
                  <option value="loket">Petugas Loket (Akun Klien)</option>
                  <option value="server_admin">Admin (Akun Server)</option>
                </select>
                <select
                  value={newPoli}
                  onChange={(e) => setNewPoli(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {CLINIC_POLIS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="Loket Pendaftaran">Loket Pendaftaran</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="No. SIP Dokter (opsional)"
                value={newSip}
                onChange={(e) => setNewSip(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="vista-aero-button px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  {newPhotoDataUrl ? 'Ganti Foto Akun' : 'Upload Foto Akun'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleNewAccountPhotoUpload(e)}
                  />
                </label>
                {newPhotoDataUrl && (
                  <div className="flex items-center gap-2">
                    <img
                      src={newPhotoDataUrl}
                      alt="Pratinjau foto akun"
                      className="w-7 h-7 rounded object-cover border border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() => setNewPhotoDataUrl(undefined)}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={addingAccount}
                className="w-full vista-primary-button py-2 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {addingAccount ? 'Menambahkan...' : 'Buat Akun'}
              </button>
            </form>

            <div className="lg:col-span-7 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                    <th className="py-2 px-3">Foto &amp; Akun</th>
                    <th className="py-2 px-3">Tipe</th>
                    <th className="py-2 px-3">Unit</th>
                    <th className="py-2 px-3 text-right">Foto &amp; Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {accounts.map((acc) => (
                    <tr key={acc.id}>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          {acc.photoDataUrl ? (
                            <img
                              src={acc.photoDataUrl}
                              alt={acc.fullName}
                              className="w-8 h-8 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-teal-700/15 text-teal-800 dark:text-teal-300 font-display font-bold text-xs flex items-center justify-center shrink-0">
                              {acc.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {acc.fullName}
                            </div>
                            <div className="font-mono text-slate-500 dark:text-slate-400">
                              @{acc.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {acc.accountType === 'server' ? 'Server Admin' : `Klien (${acc.role})`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{acc.poli}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <label className="vista-aero-button px-2 py-1 rounded text-[11px] font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer">
                            <Camera className="w-3 h-3" />
                            {acc.photoDataUrl ? 'Ganti Foto' : 'Upload Foto'}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleAccountPhotoUpload(acc, e)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => void handleToggleAccount(acc)}
                            className={`text-xs font-medium cursor-pointer hover:underline ${
                              acc.active
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {acc.active ? 'Aktif (Nonaktifkan)' : 'Nonaktif (Aktifkan)'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      )}

      {/* TAB 5: Pengaturan Harga & Tarif + Arsitektur Modular */}
      {settingsTab === 'tariffs' && (
      <div className="space-y-5">
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Tags className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Pengaturan Harga &amp; Tarif Layanan Klinik
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isServerAdmin
                  ? 'Semua harga pemeriksaan lab satuan, konsultasi, tindakan, surat medis, dan tarif kamar otomatis sinkron ke Lab & Kasir.'
                  : 'Mode baca: hanya Akun Server yang dapat mengubah master tarif klinik.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'lab' as const, label: `Lab Terpisah (${labCatalog.length})` },
              { id: 'service' as const, label: `Konsultasi & Tindakan (${serviceTariffs.length})` },
              { id: 'bed' as const, label: `Kamar Ranap (${beds.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTariffTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  tariffTab === tab.id
                    ? 'vista-primary-button font-semibold'
                    : 'vista-aero-button text-slate-800 dark:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
            {isServerAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => void downloadTariffsExcel(labCatalog, serviceTariffs, beds)}
                  className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTariffImportError('');
                    setShowTariffImportModal(true);
                  }}
                  className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Import Excel Tarif
                </button>
              </>
            )}
          </div>
        </div>

        {tariffTab === 'lab' && (
          <div className="space-y-4">
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[380px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Parameter Pemeriksaan</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3">Satuan / Rujukan</th>
                    <th className="py-2 px-3">Harga (Rp)</th>
                    <th className="py-2 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {labCatalog.map((item) => {
                    const draft = labDraftPrices[item.id] ?? item.harga;
                    return (
                      <tr key={item.id} className={!item.aktif ? 'opacity-55' : ''}>
                        <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                          {item.kodeLab}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                          {item.namaPemeriksaan}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {item.kategori}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                          {item.satuan} ({item.nilaiRujukan})
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min={0}
                            step={500}
                            disabled={!isServerAdmin}
                            value={draft}
                            onChange={(e) =>
                              setLabDraftPrices((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value),
                              }))
                            }
                            className="w-28 px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          {isServerAdmin && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={savingTariffId === item.id}
                                onClick={() => void handleSaveLabTariff(item)}
                                className="vista-primary-button px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                disabled={savingTariffId === item.id}
                                onClick={() => void handleToggleLabActive(item)}
                                className="text-[11px] text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                              >
                                {item.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {isServerAdmin && (
              <form
                onSubmit={handleAddLabTest}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs"
              >
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tambah Parameter Lab Baru
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Trigliserida / HBsAg Rapid"
                    value={newLabName}
                    onChange={(e) => setNewLabName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={newLabCat}
                    onChange={(e) => setNewLabCat(e.target.value as LabCategory)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {['Hematologi', 'Kimia Klinik', 'Urinalisis', 'Imunoserologi', 'Mikrobiologi'].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Satuan &amp; Rujukan
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    <input
                      type="text"
                      placeholder="Satuan"
                      value={newLabUnit}
                      onChange={(e) => setNewLabUnit(e.target.value)}
                      className="w-full px-2 py-1.5 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      placeholder="Rujukan"
                      value={newLabRef}
                      onChange={(e) => setNewLabRef(e.target.value)}
                      className="w-full px-2 py-1.5 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={newLabPrice}
                    onChange={(e) => setNewLabPrice(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingTariffId === 'new-lab'}
                  className="vista-primary-button py-1.5 px-3 rounded font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Lab
                </button>
              </form>
            )}
          </div>
        )}

        {tariffTab === 'service' && (
          <div className="space-y-4">
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[380px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama Layanan / Tindakan / Surat</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3">Harga (Rp)</th>
                    <th className="py-2 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {serviceTariffs.map((item) => {
                    const draft = srvDraftPrices[item.id] ?? item.harga;
                    return (
                      <tr key={item.id} className={!item.aktif ? 'opacity-55' : ''}>
                        <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                          {item.kodeLayanan}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                          {item.namaLayanan}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {item.kategori}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            disabled={!isServerAdmin}
                            value={draft}
                            onChange={(e) =>
                              setSrvDraftPrices((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value),
                              }))
                            }
                            className="w-28 px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          {isServerAdmin && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={savingTariffId === item.id}
                                onClick={() => void handleSaveServiceTariff(item)}
                                className="vista-primary-button px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                disabled={savingTariffId === item.id}
                                onClick={() => void handleToggleServiceActive(item)}
                                className="text-[11px] text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                              >
                                {item.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {isServerAdmin && (
              <form
                onSubmit={handleAddServiceTariff}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs"
              >
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tambah Tarif Layanan / Tindakan Baru
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: EKG 12 Lead / Suntik KB 3 Bulan"
                    value={newSrvName}
                    onChange={(e) => setNewSrvName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={newSrvCat}
                    onChange={(e) =>
                      setNewSrvCat(e.target.value as ServiceTariffItem['kategori'])
                    }
                    className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {['Konsultasi', 'Tindakan', 'Surat Medis', 'Administrasi'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tarif (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={newSrvPrice}
                    onChange={(e) => setNewSrvPrice(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingTariffId === 'new-srv'}
                  className="vista-primary-button py-1.5 px-3 rounded font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Layanan
                </button>
              </form>
            )}
          </div>
        )}

        {tariffTab === 'bed' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                  <th className="py-2 px-3">Kode Kamar</th>
                  <th className="py-2 px-3">Nama Kamar</th>
                  <th className="py-2 px-3">Kelas</th>
                  <th className="py-2 px-3">Tarif Per Hari (Rp)</th>
                  <th className="py-2 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {beds.map((bed) => {
                  const draft = bedDraftPrices[bed.id] ?? bed.tarifPerHari;
                  return (
                    <tr key={bed.id}>
                      <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                        {bed.kodeKamar}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                        {bed.namaKamar}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{bed.kelas}</td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          disabled={!isServerAdmin}
                          value={draft}
                          onChange={(e) =>
                            setBedDraftPrices((prev) => ({
                              ...prev,
                              [bed.id]: Number(e.target.value),
                            }))
                          }
                          className="w-32 px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        {isServerAdmin && (
                          <button
                            type="button"
                            disabled={savingTariffId === bed.id}
                            onClick={() => void handleSaveBedTariff(bed)}
                            className="vista-primary-button px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            Simpan Tarif
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Modular Architecture & Future Upgrades */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-2">
          <Puzzle className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Arsitektur Modular — Upgrade &amp; Ekstensi Fitur Masa Depan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aktifkan modul ekstensi kapan saja tanpa mengubah struktur rekam medis inti.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {modules.map((mod) => (
            <div
              key={mod.id}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {mod.name}
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    v{mod.version}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{mod.description}</p>
              </div>
              <div className="shrink-0">
                {mod.category === 'core' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> Inti Aktif
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!isServerAdmin}
                    onClick={() => void handleToggleModule(mod.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer disabled:opacity-50 ${
                      mod.enabled
                        ? 'vista-primary-button'
                        : 'vista-aero-button text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {mod.enabled ? 'Terpasang' : 'Pasang Modul'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>
      )}

      {/* TAB 6: UPDATE APLIKASI & BACKUP / RESTORE DATA */}
      {settingsTab === 'update_backup' && (
        <div className="space-y-5">
          {/* 6A. Pemeriksaan & Pembaruan Versi Aplikasi */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <RefreshCw
                  className={`w-4 h-4 text-teal-700 dark:text-teal-400 ${
                    checkingUpdate ? 'animate-spin' : ''
                  }`}
                />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Pembaruan Aplikasi Klinik Wijaya
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Periksa ketersediaan versi baru, lihat catatan rilis, dan buat cadangan pengaman otomatis sebelum memperbarui aplikasi.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={() => void handleCheckUpdate(false)}
                  className="vista-aero-button px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  {checkingUpdate ? 'Memeriksa...' : 'Periksa Pembaruan'}
                </button>
                {isServerAdmin && (
                  <button
                    type="button"
                    disabled={applyingUpdate}
                    onClick={() => setConfirmApplyUpdateOpen(true)}
                    className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {applyingUpdate
                      ? 'Memproses Update...'
                      : updateInfo?.hasUpdate
                      ? `Update ke v${updateInfo.latestVersion}`
                      : 'Update Aplikasi Sekarang'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Versi &amp; Mode Instalasi</div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                  v{updateInfo?.currentVersion || '1.0.0'}
                  {updateInfo?.localCommitSha ? ` (${updateInfo.localCommitSha})` : ''}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {updateInfo?.installMode === 'source_git'
                    ? 'Mode Folder Git (Auto-Update & Restart Aktif)'
                    : updateInfo?.installMode === 'source_folder'
                    ? 'Mode Folder Sumber ZIP (Auto-Update GitHub Aktif)'
                    : updateInfo?.installMode === 'packaged_readonly'
                    ? 'Mode Paket Installer (.deb/.AppImage/.exe — Read-Only)'
                    : updateInfo?.releaseChannel || 'Stabil (Desktop & LAN)'}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Status Pembaruan</div>
                <div className="flex items-center gap-1.5 font-semibold text-sm">
                  {updateInfo?.hasUpdate ? (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                        Tersedia v{updateInfo.latestVersion}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Aplikasi Sudah Terbaru
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Terakhir dicek:{' '}
                  {updateInfo?.checkedAt || settings.lastUpdateCheckedAt
                    ? new Date(
                        updateInfo?.checkedAt || settings.lastUpdateCheckedAt || ''
                      ).toLocaleString('id-ID')
                    : 'Belum pernah dicek'}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Catatan Rilis Terakhir</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {updateInfo?.releaseNotes || 'Klinik Wijaya EMR & Manajemen Klinik'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {updateInfo?.updateHint ||
                    'Masukkan alamat repositori GitHub (contoh: akun/klinik-wijaya) lalu klik Periksa Pembaruan.'}
                </div>
                {updateInfo?.publishedAt && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pembaruan GitHub: {new Date(updateInfo.publishedAt).toLocaleString('id-ID')}
                    {updateInfo.remoteCommitSha ? ` · Commit ${updateInfo.remoteCommitSha}` : ''}
                  </div>
                )}
              </div>
            </div>

            {restartingAfterUpdate && (
              <div className="p-3.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs text-sky-900 dark:text-sky-200 flex items-center gap-2.5">
                <RefreshCw className="w-4 h-4 animate-spin text-sky-700 dark:text-sky-400 shrink-0" />
                <div>
                  <div className="font-semibold">Server Sedang Restart Otomatis...</div>
                  <div className="text-[11px] opacity-90">
                    Versi terbaru sudah selesai dikompilasi. Halaman akan dimuat ulang otomatis begitu server aktif kembali agar fitur baru langsung berjalan.
                  </div>
                </div>
              </div>
            )}

            {updateInfo && (updateInfo.releasePageUrl || (updateInfo.assets && updateInfo.assets.length > 0)) && (
              <div className="p-3.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-teal-900 dark:text-teal-200">
                    Rilis Online Terdeteksi ({updateInfo.sourceMode === 'github' ? 'GitHub Releases / Repository' : updateInfo.sourceMode === 'manifest' ? 'Manifest HTTPS' : 'Sumber Pembaruan Lokal'})
                  </div>
                  <div className="text-[11px] text-teal-800 dark:text-teal-300">
                    Unduh installer Linux Mint / Desktop terbaru langsung dari rilis resmi atau jalankan update otomatis jika instalasi berbasis Git.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {updateInfo.assets?.map((asset) => (
                    <a
                      key={asset.downloadUrl}
                      href={asset.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="vista-primary-button px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {asset.name} ({(asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                    </a>
                  ))}
                  {updateInfo.releasePageUrl && (
                    <a
                      href={updateInfo.releasePageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka Halaman Rilis
                    </a>
                  )}
                </div>
              </div>
            )}

            {updateInfo && updateInfo.changelog.length > 0 && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-1.5 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Ringkasan Pembaruan Fitur:
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                  {updateInfo.changelog.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Pengaturan URL Sumber Update & Auto Backup */}
            <form
              onSubmit={handleSaveUpdateAndBackupConfig}
              className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="md:col-span-5">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Repositori GitHub / URL Manifest Update Online
                </label>
                <input
                  type="text"
                  disabled={!isServerAdmin}
                  placeholder="owner/repo atau https://github.com/akun/klinik-wijaya"
                  value={updateRepoUrl}
                  onChange={(e) => setUpdateRepoUrl(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div className="md:col-span-3 pb-1.5">
                <label className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isServerAdmin}
                    checked={autoBackupEnabled}
                    onChange={(e) => setAutoBackupEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  Aktifkan Backup Otomatis Berkala
                </label>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Interval Backup
                </label>
                <select
                  disabled={!isServerAdmin || !autoBackupEnabled}
                  value={backupIntervalHours}
                  onChange={(e) => setBackupIntervalHours(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                >
                  {[6, 12, 24, 48].map((h) => (
                    <option key={h} value={h}>
                      Setiap {h} jam
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                {isServerAdmin && (
                  <button
                    type="submit"
                    disabled={savingBackupCfg}
                    className="w-full vista-primary-button px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingBackupCfg ? 'Menyimpan...' : 'Simpan & Cek Online'}
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* 6B. Backup Data Lengkap & Pemulihan (Restore) */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <DatabaseBackup className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Pusat Backup &amp; Pemulihan Data Klinik
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cadangkan data pasien, rekam medis, apotek, kasir, akuntansi, lab, rawat inap, dan surat medis dengan verifikasi SHA-256.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleExportFullJsonBackup()}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Export JSON Lengkap
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDownloadProtected(
                      '/api/export/csv',
                      'rekam-medis-klinik-wijaya.csv'
                    )
                  }
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  Export CSV RM
                </button>
                {isServerAdmin && (
                  <>
                    <input
                      ref={restoreFileInputRef}
                      type="file"
                      accept=".json"
                      onChange={(e) => void handleSelectRestoreFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={restoringBackup}
                      onClick={() => restoreFileInputRef.current?.click()}
                      className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                      {restoringBackup ? 'Memulihkan...' : 'Restore dari File'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={creatingBackup}
                  onClick={() => void handleCreateBackupNow()}
                  className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <DatabaseBackup className="w-3.5 h-3.5" />
                  {creatingBackup ? 'Membuat Snapshot...' : 'Buat Backup Sekarang'}
                </button>
              </div>
            </div>

            {backups.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada snapshot backup di server. Klik <strong>Buat Backup Sekarang</strong> atau{' '}
                <strong>Export JSON Lengkap</strong> untuk menyimpan cadangan data klinik.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-96 overflow-y-auto">
                {backups.map((b) => (
                  <div
                    key={b.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {b.filename}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {new Date(b.createdAt).toLocaleString('id-ID')} · {b.createdBy} ·{' '}
                        {b.patientCount} pasien · {b.recordCount} RM ·{' '}
                        {(b.sizeBytes / 1024).toFixed(1)} KB · SHA-256:{' '}
                        {b.checksumSha256.slice(0, 12)}...
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadProtected(`/api/backups/${b.id}/download`, b.filename)
                      }
                      className="vista-aero-button px-3 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Unduh Arsip
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: PANDUAN TEKNIS & SERVER-KLIEN */}
      {settingsTab === 'guide' && (
        <TechnicalGuideView
          networkInfo={networkInfo}
          settings={settings}
          onOpenNetworkTab={() => setSettingsTab('network')}
        />
      )}

      {/* Confirmation Modal: Apply App Update */}
      {confirmApplyUpdateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Pembaruan Aplikasi
              </span>
              <button
                type="button"
                onClick={() => setConfirmApplyUpdateOpen(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p>
                Sistem akan membuat <strong>snapshot backup pengaman otomatis</strong>, mengunduh pembaruan terbaru dari GitHub, mengompilasi ulang frontend &amp; backend, lalu <strong>me-restart server aplikasi secara otomatis</strong> (~10–20 detik). Data pasien dan rekam medis tetap aman tersimpan.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmApplyUpdateOpen(false)}
                  className="vista-aero-button px-3.5 py-2 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyUpdate()}
                  className="vista-primary-button px-4 py-2 rounded-lg font-semibold cursor-pointer"
                >
                  Buat Backup &amp; Update
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Restore Data from File */}
      {pendingRestoreFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Pulihkan Data Backup
              </span>
              <button
                type="button"
                onClick={() => setPendingRestoreFile(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 font-mono space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white truncate">
                  {pendingRestoreFile.filename}
                </div>
                <div>
                  Pasien dalam arsip: {pendingRestoreFile.patientCount} · Rekam Medis:{' '}
                  {pendingRestoreFile.recordCount}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Pilih Mode Pemulihan:
                </div>
                <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="mt-0.5 text-teal-700"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Gabungkan (Merge — Aman)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hanya menambahkan data pasien dan rekam medis yang belum ada di server.
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="mt-0.5 text-teal-700"
                  />
                  <div>
                    <div className="font-semibold text-red-700 dark:text-red-400">
                      Timpa Penuh (Replace)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Mengganti data saat ini dengan isi arsip backup (snapshot pengaman dibuat otomatis sebelumnya).
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRestoreFile(null)}
                  className="vista-aero-button px-3.5 py-2 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmRestoreFile()}
                  className="vista-primary-button px-4 py-2 rounded-lg font-semibold cursor-pointer"
                >
                  Pulihkan Data Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Import Excel Tarif Harga Lab, Layanan & Kamar */}
      {showTariffImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Import Harga &amp; Tarif Layanan Klinik (.xlsx / .xls / .csv · Unlimited)
              </span>
              <button
                type="button"
                onClick={() => setShowTariffImportModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Export &amp; Edit Harga di Excel
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Kolom: Jenis (lab/service/bed), Kode, Nama, Kategori, Satuan, Nilai Rujukan, Harga (Rp), Aktif.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadTariffsExcel(labCatalog, serviceTariffs, beds)}
                  className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Download / Export Tarif .xlsx
                </button>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pilih File Excel (.xlsx, .xls, atau .csv — Unlimited baris)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xlsm,.xls,.csv"
                  onChange={(e) => void handleSelectTariffsExcel(e)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
                />
                {tariffImportFileName && (
                  <div className="text-[11px] text-slate-500 mt-1">
                    File: {tariffImportFileName} · {tariffImportRows.length.toLocaleString('id-ID')} baris tarif siap impor
                  </div>
                )}
              </div>

              {tariffImportError && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                  {tariffImportError}
                </div>
              )}

              {tariffImportWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px]">
                  {tariffImportWarnings.length} baris dilewati saat pembacaan.
                </div>
              )}

              {tariffImportRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 flex justify-between">
                    <span>Pratinjau Tarif Harga ({tariffImportRows.length} baris)</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      Menampilkan maks. 10 baris pertama
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-1.5 px-2.5">Jenis</th>
                          <th className="py-1.5 px-2.5">Kode</th>
                          <th className="py-1.5 px-2.5">Nama Layanan / Lab / Kamar</th>
                          <th className="py-1.5 px-2.5 text-right">Harga (Rp)</th>
                          <th className="py-1.5 px-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {tariffImportRows.slice(0, 10).map((r, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2.5 uppercase font-mono">{r.target}</td>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500">
                              {r.code || '(Otomatis)'}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-white">
                              {r.name}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                              Rp {r.harga.toLocaleString('id-ID')}
                            </td>
                            <td className="py-1.5 px-2.5">{r.aktif ? 'Aktif' : 'Nonaktif'}</td>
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
                  onClick={() => setShowTariffImportModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importingTariffs || tariffImportRows.length === 0}
                  onClick={() => void handleConfirmImportTariffs()}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {importingTariffs
                    ? tariffImportProgress || 'Mengimpor...'
                    : `Import ${tariffImportRows.length.toLocaleString('id-ID')} Tarif Harga`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
