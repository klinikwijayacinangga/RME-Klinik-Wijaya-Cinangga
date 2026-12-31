import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BedDouble,
  BookOpen,
  BriefcaseMedical,
  Calculator,
  ClipboardList,
  CloudUpload,
  Copy,
  FileCheck2,
  FlaskConical,
  Globe,
  LogOut,
  Menu,
  Monitor,
  Palette,
  Pill,
  Puzzle,
  QrCode,
  Receipt,
  Settings,
  Smartphone,
  Stethoscope,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { AuthWindow } from './components/AuthWindow.tsx';
import { OnlineRegistrationPortal } from './components/OnlineRegistrationPortal.tsx';
import { QueueView } from './components/QueueView.tsx';
import { ExaminationWorkspace } from './components/ExaminationWorkspace.tsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.tsx';
import { PatientsView } from './components/PatientsView.tsx';
import { SatusehatBackupView } from './components/SatusehatBackupView.tsx';
import { SettingsModulesView } from './components/SettingsModulesView.tsx';
import { PharmacyView } from './components/PharmacyView.tsx';
import { LabView } from './components/LabView.tsx';
import { BillingView } from './components/BillingView.tsx';
import { InpatientView } from './components/InpatientView.tsx';
import { LettersScreeningView } from './components/LettersScreeningView.tsx';
import { StaffServicesView } from './components/StaffServicesView.tsx';
import { AccountingView } from './components/AccountingView.tsx';
import { QrCodeBox } from './components/QrCodeBox.tsx';
import { TechnicalGuideView } from './components/TechnicalGuideView.tsx';
import { apiFetch, applyVistaTheme, setAuthToken } from './lib/api.ts';
import { CLINIC_FONT_OPTIONS, VISTA_THEMES } from './modules/registry.ts';
import type {
  AccountingEntry,
  AttendanceRecord,
  BackupSnapshot,
  BillingInvoice,
  ClinicAccount,
  ClinicAnalytics,
  ClinicDocument,
  ClinicModule,
  ClinicSettings,
  ClinicUiPreferences,
  ClinicalScreening,
  ConnectedNode,
  DailyStaffFeeEntry,
  DirectPharmacySale,
  InpatientAdmission,
  InpatientBed,
  InventoryItem,
  LabOrder,
  LabTestCatalogItem,
  MedicalLetter,
  MedicalRecord,
  NetworkConnectionInfo,
  Patient,
  QueueEntry,
  ServiceTariffItem,
  StaffMember,
  TaxSettings,
  ThemeId,
} from './types/clinic.ts';

type NavTab =
  | 'queue'
  | 'exam'
  | 'letters'
  | 'inpatient'
  | 'pharmacy'
  | 'lab'
  | 'billing'
  | 'staff'
  | 'accounting'
  | 'analytics'
  | 'patients'
  | 'satusehat'
  | 'settings';

interface BootstrapResponse {
  user: ClinicAccount;
  settings: ClinicSettings;
  accounts: ClinicAccount[];
  patients: Patient[];
  records: MedicalRecord[];
  queue: QueueEntry[];
  backups: BackupSnapshot[];
  modules: ClinicModule[];
  inventory: InventoryItem[];
  directSales?: DirectPharmacySale[];
  labOrders: LabOrder[];
  invoices: BillingInvoice[];
  beds: InpatientBed[];
  admissions: InpatientAdmission[];
  letters: MedicalLetter[];
  clinicDocuments?: ClinicDocument[];
  screenings: ClinicalScreening[];
  staffMembers: StaffMember[];
  staffFeeLogs: DailyStaffFeeEntry[];
  labCatalog: LabTestCatalogItem[];
  serviceTariffs: ServiceTariffItem[];
  attendanceLogs: AttendanceRecord[];
  accountingEntries: AccountingEntry[];
  taxSettings: TaxSettings;
  networkInfo: NetworkConnectionInfo;
  analytics: ClinicAnalytics;
  connectedNodes: ConnectedNode[];
}

function applyUiPreferences(prefs?: ClinicUiPreferences) {
  const root = document.documentElement;
  const activeFont = prefs?.fontFamily || 'plus-jakarta';
  for (const font of CLINIC_FONT_OPTIONS) {
    root.classList.toggle(`font-family-${font.id}`, font.id === activeFont);
  }
  const scale = prefs?.fontScale || 'normal';
  root.classList.toggle('font-compact', scale === 'compact');
  root.classList.toggle('font-normal', scale === 'normal');
  root.classList.toggle('font-large', scale === 'large');
  root.classList.toggle('ui-no-anim', prefs?.animationsEnabled === false);
}

export default function App() {
  const [portalMode, setPortalMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('portal') === 'online';
  });

  const [authStatusLoaded, setAuthStatusLoaded] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [bootClinicName, setBootClinicName] = useState('Klinik Wijaya');
  const [bootClinicLogo, setBootClinicLogo] = useState('');
  const [previewTheme, setPreviewTheme] = useState<ThemeId>('aero-aurora');

  const [token, setToken] = useState<string | null>(null);
  const [pcLabel, setPcLabel] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'HP-Mobile-Klinik' : 'PC-Klinik'
  );
  const [currentUser, setCurrentUser] = useState<ClinicAccount | null>(null);
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [accounts, setAccounts] = useState<ClinicAccount[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [modules, setModules] = useState<ClinicModule[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [directSales, setDirectSales] = useState<DirectPharmacySale[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [beds, setBeds] = useState<InpatientBed[]>([]);
  const [admissions, setAdmissions] = useState<InpatientAdmission[]>([]);
  const [letters, setLetters] = useState<MedicalLetter[]>([]);
  const [clinicDocuments, setClinicDocuments] = useState<ClinicDocument[]>([]);
  const [screenings, setScreenings] = useState<ClinicalScreening[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [staffFeeLogs, setStaffFeeLogs] = useState<DailyStaffFeeEntry[]>([]);
  const [labCatalog, setLabCatalog] = useState<LabTestCatalogItem[]>([]);
  const [serviceTariffs, setServiceTariffs] = useState<ServiceTariffItem[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>([]);
  const [accountingEntries, setAccountingEntries] = useState<AccountingEntry[]>([]);
  const [taxSettings, setTaxSettings] = useState<TaxSettings>({
    npwpKlinik: '',
    namaWajibPajak: 'Klinik Wijaya',
    pphFinalPersen: 0.5,
    pph21Persen: 2.5,
    ppnPersen: 0,
    updatedAt: new Date().toISOString(),
  });
  const [networkInfo, setNetworkInfo] = useState<NetworkConnectionInfo | null>(null);
  const [analytics, setAnalytics] = useState<ClinicAnalytics | null>(null);
  const [connectedNodes, setConnectedNodes] = useState<ConnectedNode[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('queue');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const [examPatientId, setExamPatientId] = useState<string>('');
  const examPatientIdRef = useRef<string>('');
  examPatientIdRef.current = examPatientId;
  const [examQueueId, setExamQueueId] = useState<string | undefined>(undefined);
  const [examPoli, setExamPoli] = useState<string | undefined>(undefined);
  const [examComplaint, setExamComplaint] = useState<string | undefined>(undefined);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const checkAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<{
        needsSetup: boolean;
        clinicName: string;
        clinicLogoDataUrl?: string;
        activeTheme: ThemeId;
      }>('/api/auth/status');
      setNeedsSetup(status.needsSetup);
      setBootClinicName(status.clinicName || 'Klinik Wijaya');
      setBootClinicLogo(status.clinicLogoDataUrl || '');
      setPreviewTheme(status.activeTheme || 'aero-aurora');
      applyVistaTheme(status.activeTheme || 'aero-aurora', 78);
    } catch {
      applyVistaTheme('aero-aurora', 78);
    } finally {
      setAuthStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const refreshNetworkInfo = useCallback(async () => {
    if (!token) return;
    try {
      const info = await apiFetch<NetworkConnectionInfo>('/api/network/info');
      setNetworkInfo(info);
    } catch {
      // ignore
    }
  }, [token]);

  const loadBootstrap = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const data = await apiFetch<BootstrapResponse>('/api/bootstrap');
      setCurrentUser(data.user);
      setSettings(data.settings);
      setAccounts(data.accounts);
      setPatients(data.patients);
      setRecords(data.records);
      setQueue(data.queue);
      setBackups(data.backups);
      setModules(data.modules);
      setInventory(data.inventory || []);
      setDirectSales(data.directSales || []);
      setLabOrders(data.labOrders || []);
      setInvoices(data.invoices || []);
      setBeds(data.beds || []);
      setAdmissions(data.admissions || []);
      setLetters(data.letters || []);
      setClinicDocuments(data.clinicDocuments || []);
      setScreenings(data.screenings || []);
      setStaffMembers(data.staffMembers || []);
      setStaffFeeLogs(data.staffFeeLogs || []);
      setLabCatalog(data.labCatalog || []);
      setServiceTariffs(data.serviceTariffs || []);
      setAttendanceLogs(data.attendanceLogs || []);
      setAccountingEntries(data.accountingEntries || []);
      if (data.taxSettings) setTaxSettings(data.taxSettings);
      if (data.networkInfo) setNetworkInfo(data.networkInfo);
      setAnalytics(data.analytics);
      setConnectedNodes(data.connectedNodes);
      if (!examPatientIdRef.current && data.patients.length > 0) {
        setExamPatientId(data.patients[0].id);
      }
      applyVistaTheme(data.settings.activeTheme, data.settings.glassOpacity);
      applyUiPreferences(data.settings.uiPreferences);
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void loadBootstrap();

    const es = new EventSource(
      `/api/events?token=${encodeURIComponent(token)}&pc=${encodeURIComponent(pcLabel)}`
    );

    es.addEventListener('queue:updated', (e) => {
      const nextQueue = JSON.parse((e as MessageEvent).data) as QueueEntry[];
      setQueue(nextQueue);
    });

    es.addEventListener('record:saved', (e) => {
      const rec = JSON.parse((e as MessageEvent).data) as MedicalRecord;
      setRecords((prev) => {
        const exists = prev.some((r) => r.id === rec.id);
        return exists ? prev.map((r) => (r.id === rec.id ? rec : r)) : [rec, ...prev];
      });
    });

    es.addEventListener('record:deleted', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as { id: string };
      setRecords((prev) => prev.filter((r) => r.id !== payload.id));
    });

    es.addEventListener('records:updated', (e) => {
      const nextRecords = JSON.parse((e as MessageEvent).data) as MedicalRecord[];
      setRecords(nextRecords);
    });

    es.addEventListener('backups:updated', (e) => {
      const nextBackups = JSON.parse((e as MessageEvent).data) as BackupSnapshot[];
      setBackups(nextBackups);
    });

    es.addEventListener('patient:updated', (e) => {
      const pat = JSON.parse((e as MessageEvent).data) as Patient;
      setPatients((prev) => {
        const exists = prev.some((p) => p.id === pat.id);
        return exists ? prev.map((p) => (p.id === pat.id ? pat : p)) : [pat, ...prev];
      });
    });

    es.addEventListener('patients:updated', (e) => {
      const nextPatients = JSON.parse((e as MessageEvent).data) as Patient[];
      setPatients(nextPatients);
    });

    es.addEventListener('patient:deleted', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {
        id: string;
        cascadeRecords?: boolean;
      };
      setPatients((prev) => prev.filter((p) => p.id !== payload.id));
      if (payload.cascadeRecords) {
        setRecords((prev) => prev.filter((r) => r.patientId !== payload.id));
      }
    });

    es.addEventListener('inventory:updated', (e) => {
      setInventory(JSON.parse((e as MessageEvent).data) as InventoryItem[]);
    });

    es.addEventListener('direct-sales:updated', (e) => {
      setDirectSales(JSON.parse((e as MessageEvent).data) as DirectPharmacySale[]);
    });

    es.addEventListener('lab:updated', (e) => {
      setLabOrders(JSON.parse((e as MessageEvent).data) as LabOrder[]);
    });

    es.addEventListener('invoices:updated', (e) => {
      setInvoices(JSON.parse((e as MessageEvent).data) as BillingInvoice[]);
    });

    es.addEventListener('inpatient:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {
        beds: InpatientBed[];
        admissions: InpatientAdmission[];
      };
      setBeds(payload.beds);
      setAdmissions(payload.admissions);
    });

    es.addEventListener('letters:updated', (e) => {
      setLetters(JSON.parse((e as MessageEvent).data) as MedicalLetter[]);
    });

    es.addEventListener('documents:updated', (e) => {
      setClinicDocuments(JSON.parse((e as MessageEvent).data) as ClinicDocument[]);
    });

    es.addEventListener('screenings:updated', (e) => {
      setScreenings(JSON.parse((e as MessageEvent).data) as ClinicalScreening[]);
    });

    es.addEventListener('staff:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {
        staffMembers: StaffMember[];
        staffFeeLogs: DailyStaffFeeEntry[];
      };
      setStaffMembers(payload.staffMembers);
      setStaffFeeLogs(payload.staffFeeLogs);
    });

    es.addEventListener('attendance:updated', (e) => {
      setAttendanceLogs(JSON.parse((e as MessageEvent).data) as AttendanceRecord[]);
    });

    es.addEventListener('accounting:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {
        accountingEntries: AccountingEntry[];
        taxSettings: TaxSettings;
      };
      setAccountingEntries(payload.accountingEntries);
      if (payload.taxSettings) setTaxSettings(payload.taxSettings);
    });

    es.addEventListener('tariffs:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {
        labCatalog: LabTestCatalogItem[];
        serviceTariffs: ServiceTariffItem[];
        beds: InpatientBed[];
      };
      setLabCatalog(payload.labCatalog);
      setServiceTariffs(payload.serviceTariffs);
      setBeds(payload.beds);
    });

    es.addEventListener('settings:updated', (e) => {
      const nextSettings = JSON.parse((e as MessageEvent).data) as ClinicSettings;
      setSettings(nextSettings);
      applyVistaTheme(nextSettings.activeTheme, nextSettings.glassOpacity);
      applyUiPreferences(nextSettings.uiPreferences);
    });

    es.addEventListener('modules:updated', (e) => {
      const nextModules = JSON.parse((e as MessageEvent).data) as ClinicModule[];
      setModules(nextModules);
    });

    es.addEventListener('nodes:updated', (e) => {
      const nodes = JSON.parse((e as MessageEvent).data) as ConnectedNode[];
      setConnectedNodes(nodes);
    });

    es.addEventListener('analytics:refresh', (e) => {
      const nextAnalytics = JSON.parse((e as MessageEvent).data) as ClinicAnalytics;
      setAnalytics(nextAnalytics);
    });

    return () => {
      es.close();
    };
  }, [token, pcLabel, loadBootstrap]);

  const handleAuthenticated = (newToken: string, user: ClinicAccount, label: string) => {
    setAuthToken(newToken);
    setToken(newToken);
    setCurrentUser(user);
    setPcLabel(label);
    setNeedsSetup(false);
  };

  const handleLogout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setCurrentUser(null);
    setSettings(null);
    setMobileMenuOpen(false);
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    if (!token || !settings?.featureFlags?.enableAutoLockIdle) return;
    const mins = Math.max(1, settings.uiPreferences?.idleLockMinutes || 15);
    const timeoutMs = mins * 60 * 1000;
    let timer = window.setTimeout(() => {
      handleLogout();
    }, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        handleLogout();
      }, timeoutMs);
    };

    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [
    token,
    settings?.featureFlags?.enableAutoLockIdle,
    settings?.uiPreferences?.idleLockMinutes,
    handleLogout,
  ]);

  const handleQuickThemeSwitch = async (nextTheme: ThemeId) => {
    const opacity = settings?.glassOpacity ?? 78;
    applyVistaTheme(nextTheme, opacity);
    setPreviewTheme(nextTheme);
    if (settings) {
      setSettings({ ...settings, activeTheme: nextTheme });
    }
    if (token) {
      try {
        const updated = await apiFetch<ClinicSettings>('/api/settings/theme', {
          method: 'PUT',
          body: JSON.stringify({ activeTheme: nextTheme, glassOpacity: opacity }),
        });
        setSettings(updated);
      } catch {
        // local theme already updated
      }
    }
  };

  const handleStartExam = (
    patientId: string,
    queueId?: string,
    poli?: string,
    complaint?: string
  ) => {
    setExamPatientId(patientId);
    setExamQueueId(queueId);
    setExamPoli(poli);
    setExamComplaint(complaint);
    setActiveTab('exam');
    setMobileMenuOpen(false);
  };

  const isModEnabled = useCallback(
    (modId: string) => {
      const found = modules.find((m) => m.id === modId);
      return found ? found.enabled : true;
    },
    [modules]
  );

  const navItems = useMemo(() => {
    const all: Array<{
      id: NavTab;
      label: string;
      shortLabel: string;
      group: 'pelayanan' | 'penunjang' | 'manajemen';
      icon: typeof ClipboardList;
      moduleId?: string;
      iconColor: string;
      badgeBg: string;
    }> = [
      { id: 'queue', label: 'Antrean & WA', shortLabel: 'Antrean', group: 'pelayanan', icon: ClipboardList, iconColor: 'text-sky-600 dark:text-sky-400', badgeBg: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-800/60' },
      { id: 'exam', label: 'Pemeriksaan 1-Tab', shortLabel: 'Periksa', group: 'pelayanan', icon: Stethoscope, iconColor: 'text-teal-600 dark:text-teal-400', badgeBg: 'bg-teal-50 dark:bg-teal-950/50 border-teal-200/80 dark:border-teal-800/60' },
      { id: 'patients', label: 'Pasien & Rekam Medis', shortLabel: 'Rekam Medis', group: 'pelayanan', icon: Users, iconColor: 'text-blue-600 dark:text-blue-400', badgeBg: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800/60' },
      { id: 'inpatient', label: 'Rawat Inap', shortLabel: 'Ranap', group: 'pelayanan', icon: BedDouble, moduleId: 'rawat-inap', iconColor: 'text-rose-600 dark:text-rose-400', badgeBg: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800/60' },
      { id: 'letters', label: 'Surat, Consent & Dok', shortLabel: 'Surat & Dok', group: 'pelayanan', icon: FileCheck2, moduleId: 'surat-skrining', iconColor: 'text-indigo-600 dark:text-indigo-400', badgeBg: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200/80 dark:border-indigo-800/60' },
      { id: 'pharmacy', label: 'Apotek & Stok', shortLabel: 'Apotek', group: 'penunjang', icon: Pill, moduleId: 'apotek-stok', iconColor: 'text-emerald-600 dark:text-emerald-400', badgeBg: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-800/60' },
      { id: 'lab', label: 'Laboratorium (LIS)', shortLabel: 'Lab', group: 'penunjang', icon: FlaskConical, moduleId: 'lab-lis', iconColor: 'text-violet-600 dark:text-violet-400', badgeBg: 'bg-violet-50 dark:bg-violet-950/50 border-violet-200/80 dark:border-violet-800/60' },
      { id: 'billing', label: 'Kasir & Tagihan', shortLabel: 'Kasir', group: 'penunjang', icon: Receipt, moduleId: 'kasir-billing', iconColor: 'text-amber-600 dark:text-amber-400', badgeBg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/60' },
      { id: 'accounting', label: 'Akuntansi & Pajak', shortLabel: 'Akuntansi', group: 'penunjang', icon: Calculator, moduleId: 'akuntansi-keuangan', iconColor: 'text-emerald-600 dark:text-emerald-400', badgeBg: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-800/60' },
      { id: 'staff', label: 'SDM, Absensi & Jasa', shortLabel: 'Absensi', group: 'manajemen', icon: BriefcaseMedical, moduleId: 'sdm-jasa', iconColor: 'text-cyan-600 dark:text-cyan-400', badgeBg: 'bg-cyan-50 dark:bg-cyan-950/50 border-cyan-200/80 dark:border-cyan-800/60' },
      { id: 'analytics', label: 'Analitik Medis', shortLabel: 'Analitik', group: 'manajemen', icon: Activity, iconColor: 'text-teal-600 dark:text-teal-400', badgeBg: 'bg-teal-50 dark:bg-teal-950/50 border-teal-200/80 dark:border-teal-800/60' },
      { id: 'satusehat', label: 'SATUSEHAT & Backup', shortLabel: 'SATUSEHAT', group: 'manajemen', icon: CloudUpload, iconColor: 'text-blue-600 dark:text-blue-400', badgeBg: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800/60' },
      { id: 'settings', label: 'Pengaturan & Jaringan', shortLabel: 'Setting', group: 'manajemen', icon: Settings, iconColor: 'text-slate-600 dark:text-slate-300', badgeBg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700' },
    ];
    return all.filter((item) => !item.moduleId || isModEnabled(item.moduleId));
  }, [isModEnabled]);

  const activeNavMeta = useMemo(
    () => navItems.find((n) => n.id === activeTab) || navItems[0],
    [navItems, activeTab]
  );

  const mobileBottomItems = useMemo(() => {
    const preferred: NavTab[] = ['queue', 'exam', 'staff', 'accounting'];
    return preferred
      .map((id) => navItems.find((n) => n.id === id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
  }, [navItems]);

  const activeAddons = modules.filter((m) => m.category !== 'core' && m.enabled);

  const primaryLanUrl = networkInfo?.lanUrls?.[0]?.url || window.location.origin;
  const primaryPublicUrl = networkInfo?.publicBaseUrl || window.location.origin;

  const copyText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      setCopiedKey('');
    }
  };

  return (
    <div
      className="min-h-screen w-full relative overflow-x-hidden"
      style={{ background: 'var(--kw-shell-bg)' }}
    >
      {portalMode ? (
        <OnlineRegistrationPortal onBackToStaff={() => setPortalMode(false)} />
      ) : !authStatusLoaded ? (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-slate-700 dark:text-slate-200 text-sm font-medium">
          <div className="w-8 h-8 rounded-full border-3 border-slate-300 dark:border-slate-700 border-t-teal-600 animate-spin" />
          <span>Menghubungkan ke Server Klinik Wijaya...</span>
        </div>
      ) : !token || !currentUser || !settings ? (
        loadingWorkspace ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-slate-700 dark:text-slate-200 text-sm font-medium">
            <div className="w-8 h-8 rounded-full border-3 border-slate-300 dark:border-slate-700 border-t-teal-600 animate-spin" />
            <span>Memuat workstation klinik...</span>
          </div>
        ) : (
          <AuthWindow
            needsSetup={needsSetup}
            clinicName={bootClinicName}
            clinicLogoDataUrl={bootClinicLogo}
            activeTheme={previewTheme}
            onThemePreview={(t) => void handleQuickThemeSwitch(t)}
            onAuthenticated={handleAuthenticated}
            onOpenOnlinePortal={() => setPortalMode(true)}
          />
        )
      ) : (
        /* Modern High-Speed Clinical Workspace Shell (Zero Backdrop-Blur Lag) */
        <div className="min-h-screen flex flex-col lg:flex-row">
          {/* Vibrant Left Sidebar (Desktop) */}
          <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen overflow-y-auto no-print">
            <div>
              {/* Brand Header */}
              <div className="p-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-3">
                  <img
                    src={
                      settings.clinicLogoDataUrl ||
                      '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'
                    }
                    alt={`Logo ${settings.clinicName}`}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shadow-xs shrink-0 bg-white"
                  />
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate leading-tight">
                      {settings.clinicName}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      Faskes {settings.kodeFaskes}
                    </div>
                  </div>
                </div>
                <div className="h-1 w-full rounded-full mt-3.5 kw-brand-bar opacity-90" />
              </div>

              {/* Grouped Navigation */}
              <nav className="p-3 space-y-4">
                {(['pelayanan', 'penunjang', 'manajemen'] as const).map((grp) => {
                  const groupItems = navItems.filter((item) => item.group === grp);
                  if (groupItems.length === 0) return null;
                  const heading =
                    grp === 'pelayanan'
                      ? 'Pelayanan Klinis'
                      : grp === 'penunjang'
                        ? 'Penunjang & Keuangan'
                        : 'Manajemen & Sistem';
                  return (
                    <div key={grp} className="space-y-1">
                      <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {heading}
                      </div>
                      {groupItems.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveTab(item.id)}
                            className={`group w-full px-2.5 py-2 rounded-xl text-[13px] flex items-center gap-2.5 transition-all whitespace-nowrap cursor-pointer text-left ${
                              active
                                ? 'vista-primary-button font-bold'
                                : 'font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                                active ? 'bg-white/20 border-white/30' : item.badgeBg
                              }`}
                            >
                              <Icon
                                className={`w-3.5 h-3.5 ${active ? 'text-white' : item.iconColor}`}
                              />
                            </span>
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </nav>
            </div>

            {/* Active Extensions & Multi-PC Sync Card */}
            <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
              {activeAddons.length > 0 && (
                <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 text-[11px]">
                    <Puzzle className="w-3.5 h-3.5" style={{ color: 'var(--aero-accent)' }} />
                    {activeAddons.length} Modul Aktif
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 line-clamp-2">
                    {activeAddons.map((m) => m.name.replace('Modul ', '')).join(' · ')}
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/70 space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-100 text-[11px]">
                  <span className="flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5" style={{ color: 'var(--aero-accent)' }} />
                    Multi-PC &amp; HP
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--aero-accent)' }}>
                    {connectedNodes.length} Node
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {pcLabel}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void refreshNetworkInfo();
                      setShowQrModal(true);
                    }}
                    className="vista-aero-button py-1.5 px-2 rounded-lg text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <QrCode className="w-3 h-3" style={{ color: 'var(--aero-accent)' }} />
                    QR HP
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortalMode(true)}
                    className="vista-aero-button py-1.5 px-2 rounded-lg text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Globe className="w-3 h-3" style={{ color: 'var(--aero-accent)' }} />
                    Portal
                  </button>
                </div>
              </div>
            </div>
          </aside>

          {/* Right Workspace Column */}
          <div className="flex-1 flex flex-col min-w-0 min-h-screen">
            {/* Sleek Top Navigation Header */}
            <header className="sticky top-0 z-30 h-14 px-3 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 sm:gap-4 no-print shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  aria-label="Buka Menu Modul"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden vista-aero-button p-2 rounded-lg text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <img
                  src={
                    settings.clinicLogoDataUrl ||
                    '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg'
                  }
                  alt={`Logo ${settings.clinicName}`}
                  referrerPolicy="no-referrer"
                  className="lg:hidden w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                    <span className="lg:hidden">{settings.clinicName}</span>
                    <span className="hidden lg:inline">{activeNavMeta?.label || settings.clinicName}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 mr-1">
                  {currentUser.photoDataUrl && (
                    <img
                      src={currentUser.photoDataUrl}
                      alt={currentUser.fullName}
                      className="w-5 h-5 rounded-md object-cover shrink-0"
                    />
                  )}
                  <span className="font-semibold truncate max-w-[160px]">{currentUser.fullName}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {currentUser.accountType === 'server' ? 'Server' : 'Klien'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void refreshNetworkInfo();
                    setShowGuideModal(true);
                  }}
                  title="Petunjuk Teknis Penggunaan & Koneksi Server-Klien"
                  className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span className="hidden md:inline">Panduan</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void refreshNetworkInfo();
                    setShowQrModal(true);
                  }}
                  title="QR Koneksi HP, Wi-Fi & Data Seluler"
                  className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" style={{ color: 'var(--aero-accent)' }} />
                  <span className="hidden sm:inline">Jaringan</span>
                </button>

                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5">
                  <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--aero-accent)' }} />
                  <select
                    aria-label="Ubah Tema UI"
                    value={settings.activeTheme}
                    onChange={(e) => void handleQuickThemeSwitch(e.target.value as ThemeId)}
                    className="text-xs font-semibold bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer max-w-[96px] sm:max-w-[140px]"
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
                  onClick={handleLogout}
                  className="vista-aero-button px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            </header>

            {/* Main Clinical Content Viewport */}
            <main
              className={`flex-1 pb-24 lg:pb-8 overflow-y-auto ${
                settings.uiPreferences?.density === 'compact'
                  ? 'p-2.5 sm:p-4 lg:p-5'
                  : 'p-3 sm:p-5 lg:p-6'
              }`}
              style={{ background: 'var(--kw-canvas-bg)' }}
            >
              <div key={activeTab} className="vista-tab-enter max-w-[1480px] mx-auto">
                {/* Vibrant Module Header Banner */}
                <div className="kw-page-hero rounded-2xl p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    {activeNavMeta && (() => {
                      const ActiveIcon = activeNavMeta.icon;
                      return (
                        <div className="w-11 h-11 rounded-xl vista-primary-button flex items-center justify-center shrink-0">
                          <ActiveIcon className="w-5 h-5 text-white" />
                        </div>
                      );
                    })()}
                    <div className="min-w-0">
                      <h1 className="font-display text-base sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug">
                        {activeTab === 'queue' && 'Antrean Klinik, Daftar Online & WhatsApp'}
                        {activeTab === 'exam' && 'Pemeriksaan Pasien 1-Tab & Riwayat Rekam Medis'}
                        {activeTab === 'letters' &&
                          'Surat Medis, Informed Consent, Dokumen Klinik (Word/PDF) & Skrining'}
                        {activeTab === 'pharmacy' && 'Modul Apotek, Stok & Penjualan Obat/BMHP Bebas'}
                        {activeTab === 'lab' && 'Laboratorium Sederhana (LIS) & Cetak Hasil'}
                        {activeTab === 'billing' && 'Kasir Klinik, Tagihan Pasien & Kwitansi'}
                        {activeTab === 'inpatient' && 'Rawat Inap, Grafik TTV, SOAP, CPPT & Pemberian Obat (MAR)'}
                        {activeTab === 'staff' && 'SDM, Foto Staf, Absensi, Jasa Harian & Promo Status WA AI'}
                        {activeTab === 'accounting' && 'Akuntansi Klinik, Pajak & Pembayaran Karyawan'}
                        {activeTab === 'analytics' && 'Dashboard Analitik Keputusan Medis Real-Time'}
                        {activeTab === 'patients' && 'Indeks Pasien & Manajemen Rekam Medis'}
                        {activeTab === 'satusehat' && 'Integrasi SATUSEHAT Kemenkes & Backup Data'}
                        {activeTab === 'settings' && 'Pengaturan Logo, Alamat, Printer, Tema & Jaringan'}
                      </h1>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                        {settings.uiPreferences?.clinicTagline
                          ? `${settings.uiPreferences.clinicTagline} · `
                          : ''}
                        {settings.clinicAddress}, {settings.city} · Telp {settings.phone}
                      </p>
                    </div>
                  </div>

                  {activeTab !== 'exam' && patients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleStartExam(examPatientId || patients[0].id)}
                      className="vista-primary-button px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 self-start sm:self-auto whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <Stethoscope className="w-4 h-4" />
                      Periksa Pasien 1-Tab
                    </button>
                  )}
                </div>

                  {activeTab === 'queue' && (
                    <QueueView
                      queue={queue}
                      patients={patients}
                      settings={settings}
                      onStartExam={handleStartExam}
                      onOpenOnlinePortal={() => setPortalMode(true)}
                      onQueueUpdated={setQueue}
                    />
                  )}

                  {activeTab === 'exam' && (
                    <ExaminationWorkspace
                      patients={patients}
                      records={records}
                      inventory={inventory}
                      currentUser={currentUser}
                      settings={settings}
                      selectedPatientId={examPatientId || patients[0]?.id || ''}
                      activeQueueId={examQueueId}
                      initialPoli={examPoli}
                      initialComplaint={examComplaint}
                      onSelectPatient={(pid) => {
                        setExamPatientId(pid);
                        setExamQueueId(undefined);
                      }}
                      onRecordSaved={(savedRec, completedQ) => {
                        setRecords((prev) =>
                          prev.some((r) => r.id === savedRec.id)
                            ? prev.map((r) => (r.id === savedRec.id ? savedRec : r))
                            : [savedRec, ...prev]
                        );
                        if (completedQ) {
                          setExamQueueId(undefined);
                        }
                      }}
                      onRecordDeleted={(rid) =>
                        setRecords((prev) => prev.filter((r) => r.id !== rid))
                      }
                    />
                  )}

                  {activeTab === 'letters' && (
                    <LettersScreeningView
                      letters={letters}
                      clinicDocuments={clinicDocuments}
                      screenings={screenings}
                      patients={patients}
                      records={records}
                      settings={settings}
                      onLettersUpdated={setLetters}
                      onDocumentsUpdated={setClinicDocuments}
                      onScreeningsUpdated={setScreenings}
                    />
                  )}

                  {activeTab === 'pharmacy' && (
                    <PharmacyView
                      inventory={inventory}
                      records={records}
                      patients={patients}
                      directSales={directSales}
                      settings={settings}
                      onInventoryUpdated={setInventory}
                      onRecordUpdated={(updatedRec) =>
                        setRecords((prev) =>
                          prev.map((r) => (r.id === updatedRec.id ? updatedRec : r))
                        )
                      }
                      onDirectSaleCompleted={({ sale, inventory: nextInv, invoice }) => {
                        setDirectSales((prev) => [
                          sale,
                          ...prev.filter((d) => d.id !== sale.id),
                        ]);
                        setInventory(nextInv);
                        if (invoice) {
                          setInvoices((prev) =>
                            prev.some((i) => i.id === invoice.id) ? prev : [invoice, ...prev]
                          );
                        }
                      }}
                    />
                  )}

                  {activeTab === 'lab' && (
                    <LabView
                      labOrders={labOrders}
                      labCatalog={labCatalog}
                      patients={patients}
                      settings={settings}
                      onLabOrdersUpdated={setLabOrders}
                    />
                  )}

                  {activeTab === 'billing' && (
                    <BillingView
                      invoices={invoices}
                      patients={patients}
                      records={records}
                      inventory={inventory}
                      labOrders={labOrders}
                      serviceTariffs={serviceTariffs}
                      settings={settings}
                      onInvoicesUpdated={setInvoices}
                    />
                  )}

                  {activeTab === 'inpatient' && (
                    <InpatientView
                      beds={beds}
                      admissions={admissions}
                      patients={patients}
                      inventory={inventory}
                      settings={settings}
                      onInpatientUpdated={(nextBeds, nextAdmissions) => {
                        setBeds(nextBeds);
                        setAdmissions(nextAdmissions);
                      }}
                      onInvoiceGenerated={(inv) =>
                        setInvoices((prev) =>
                          prev.some((i) => i.id === inv.id) ? prev : [inv, ...prev]
                        )
                      }
                    />
                  )}

                  {activeTab === 'staff' && (
                    <StaffServicesView
                      staffMembers={staffMembers}
                      staffFeeLogs={staffFeeLogs}
                      attendanceLogs={attendanceLogs}
                      settings={settings}
                      onStaffUpdated={(nextMembers, nextLogs) => {
                        setStaffMembers(nextMembers);
                        setStaffFeeLogs(nextLogs);
                      }}
                      onAttendanceUpdated={setAttendanceLogs}
                    />
                  )}

                  {activeTab === 'accounting' && (
                    <AccountingView
                      accountingEntries={accountingEntries}
                      taxSettings={taxSettings}
                      staffFeeLogs={staffFeeLogs}
                      invoices={invoices}
                      currentUser={currentUser}
                      settings={settings}
                      onAccountingUpdated={(entries, tax) => {
                        setAccountingEntries(entries);
                        setTaxSettings(tax);
                      }}
                    />
                  )}

                  {activeTab === 'analytics' && analytics && (
                    <AnalyticsDashboard
                      analytics={analytics}
                      onOpenPatientEmr={(pid) => handleStartExam(pid)}
                    />
                  )}

                  {activeTab === 'patients' && (
                    <PatientsView
                      patients={patients}
                      records={records}
                      currentUser={currentUser}
                      settings={settings}
                      onPatientCreated={(pat) =>
                        setPatients((prev) =>
                          prev.some((p) => p.id === pat.id) ? prev : [pat, ...prev]
                        )
                      }
                      onPatientUpdated={(pat) =>
                        setPatients((prev) =>
                          prev.map((p) => (p.id === pat.id ? pat : p))
                        )
                      }
                      onPatientsImported={setPatients}
                      onRecordsImported={(nextRecords, nextPatients) => {
                        setRecords(nextRecords);
                        if (nextPatients && nextPatients.length > 0) {
                          setPatients(nextPatients);
                        }
                      }}
                      onOpenExam={(pid) => handleStartExam(pid)}
                      onQueueAdded={(entry) =>
                        setQueue((prev) =>
                          prev.some((q) => q.id === entry.id) ? prev : [...prev, entry]
                        )
                      }
                      onGoToQueue={() => setActiveTab('queue')}
                      onRecordUpdated={(updated) =>
                        setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
                      }
                      onRecordDeleted={(rid) =>
                        setRecords((prev) => prev.filter((r) => r.id !== rid))
                      }
                      onRecordsBulkDeleted={(ids) => {
                        const deletedSet = new Set(ids);
                        setRecords((prev) => prev.filter((r) => !deletedSet.has(r.id)));
                      }}
                      onPatientDeleted={(pid, cascade) => {
                        setPatients((prev) => prev.filter((p) => p.id !== pid));
                        if (cascade) {
                          setRecords((prev) => prev.filter((r) => r.patientId !== pid));
                        }
                      }}
                    />
                  )}

                  {activeTab === 'satusehat' && (
                    <SatusehatBackupView
                      records={records}
                      patients={patients}
                      backups={backups}
                      settings={settings}
                      currentUser={currentUser}
                      onRecordUpdated={(updated) =>
                        setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
                      }
                      onBackupCreated={(snap) =>
                        setBackups((prev) => [snap, ...prev.filter((b) => b.id !== snap.id)])
                      }
                      onRestoreCompleted={() => void loadBootstrap()}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsModulesView
                      settings={settings}
                      currentUser={currentUser}
                      accounts={accounts}
                      modules={modules}
                      connectedNodes={connectedNodes}
                      networkInfo={networkInfo}
                      labCatalog={labCatalog}
                      serviceTariffs={serviceTariffs}
                      beds={beds}
                      backups={backups}
                      onSettingsUpdated={setSettings}
                      onNetworkRefresh={() => void refreshNetworkInfo()}
                      onAccountAdded={(acc) => setAccounts((prev) => [...prev, acc])}
                      onAccountUpdated={(acc) =>
                        setAccounts((prev) => prev.map((a) => (a.id === acc.id ? acc : a)))
                      }
                      onModulesUpdated={setModules}
                      onTariffsUpdated={(payload) => {
                        setLabCatalog(payload.labCatalog);
                        setServiceTariffs(payload.serviceTariffs);
                        setBeds(payload.beds);
                      }}
                      onBackupCreated={(snap) =>
                        setBackups((prev) => [snap, ...prev.filter((b) => b.id !== snap.id)])
                      }
                      onRestoreCompleted={() => void loadBootstrap()}
                      onThemeImmediate={(theme, opacity) => {
                        applyVistaTheme(theme, opacity);
                        setSettings((prev) =>
                          prev ? { ...prev, activeTheme: theme, glassOpacity: opacity } : prev
                        );
                      }}
                      onUiPrefsImmediate={(prefs) => {
                        applyUiPreferences(prefs);
                        setSettings((prev) => (prev ? { ...prev, uiPreferences: prefs } : prev));
                      }}
                    />
                  )}
              </div>
            </main>
          </div>
        </div>
      )}

      {/* Mobile / HP Bottom Sticky Quick-Nav Bar */}
      {token && currentUser && settings && !portalMode && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-lg px-1.5 pt-1.5 pb-safe flex items-center justify-around no-print">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex-1 flex flex-col items-center gap-0.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                  active
                    ? 'text-teal-700 dark:text-teal-400 font-semibold'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex-1 flex flex-col items-center gap-0.5 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span>Lainnya</span>
          </button>
        </nav>
      )}

      {/* Mobile / HP Slide-Over Module Drawer */}
      {mobileMenuOpen && token && currentUser && settings && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 flex no-print">
          <div className="w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden vista-window-animate shadow-2xl">
            <div className="px-4 py-3.5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 kw-brand-bar text-white">
              <span className="font-display text-sm font-bold truncate">
                Menu Modul Klinik
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 rounded-lg hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1 bg-white dark:bg-slate-900">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`group w-full px-3 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 text-left cursor-pointer ${
                      active
                        ? 'vista-primary-button font-bold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${active ? 'bg-white/20 border-white/30' : item.badgeBg}`}>
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : item.iconColor}`} />
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setPortalMode(true);
                  }}
                  className="w-full vista-aero-button py-2 px-3 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Buka Portal Daftar Online
                </button>
              </div>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Quick HP, Wi-Fi Router & Cellular QR Connect Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Hubungkan HP, PC Klien via Wi-Fi Router &amp; Data Seluler
              </span>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col items-center gap-3 text-center">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Wifi className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    Jaringan Wi-Fi Router Klinik (LAN)
                  </div>
                  <QrCodeBox value={primaryLanUrl} size={136} />
                  <div className="w-full flex items-center gap-1.5">
                    <code className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] truncate flex-1">
                      {primaryLanUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText('qr-lan', primaryLanUrl)}
                      className="vista-aero-button px-2 py-1 rounded text-[11px] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                  {copiedKey === 'qr-lan' && (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Alamat Wi-Fi LAN disalin
                    </span>
                  )}
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col items-center gap-3 text-center">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    Akses Data Seluler / Internet
                  </div>
                  <QrCodeBox value={primaryPublicUrl} size={136} />
                  <div className="w-full flex items-center gap-1.5">
                    <code className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] truncate flex-1">
                      {primaryPublicUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText('qr-pub', primaryPublicUrl)}
                      className="vista-aero-button px-2 py-1 rounded text-[11px] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                  {copiedKey === 'qr-pub' && (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Alamat Internet / Seluler disalin
                    </span>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>
                  Perangkat terhubung saat ini: <strong className="font-mono">{connectedNodes.length}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQrModal(false);
                      setShowGuideModal(true);
                    }}
                    className="text-sky-700 dark:text-sky-400 font-semibold hover:underline cursor-pointer"
                  >
                    Baca Panduan Teknis Server-Klien
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQrModal(false);
                      setActiveTab('settings');
                    }}
                    className="text-teal-700 dark:text-teal-400 font-semibold hover:underline cursor-pointer"
                  >
                    Atur Domain / Cloudflare Tunnel di Pengaturan &rarr;
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Petunjuk Teknis & Koneksi Server-Klien Modal */}
      {showGuideModal && settings && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Petunjuk Teknis Penggunaan &amp; Koneksi Server-Klien
              </span>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-slate-50 dark:bg-slate-950 max-h-[85vh] overflow-y-auto">
              <TechnicalGuideView
                networkInfo={networkInfo}
                settings={settings}
                onOpenNetworkTab={() => {
                  setShowGuideModal(false);
                  setActiveTab('settings');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
