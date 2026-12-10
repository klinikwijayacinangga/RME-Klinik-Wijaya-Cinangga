export type ThemeId =
  | 'aero-aurora'
  | 'aero-pearl'
  | 'aero-emerald'
  | 'aero-obsidian'
  | 'aero-sapphire'
  | 'aero-rosewood'
  | 'aero-amber'
  | 'aero-mint'
  | 'aero-lavender'
  | 'aero-midnight'
  | 'aero-forest'
  | 'aero-crimson';

export type UserRole = 'server_admin' | 'dokter' | 'perawat' | 'loket';
export type AccountType = 'server' | 'client';
export type SatusehatEnv = 'sandbox' | 'production';
export type SatusehatSyncStatus = 'belum' | 'terkirim' | 'gagal';
export type QueueStatus =
  | 'menunggu'
  | 'skrining'
  | 'dipanggil'
  | 'diperiksa'
  | 'selesai'
  | 'batal';

export interface ClinicAccount {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  accountType: AccountType;
  poli: string;
  sipNumber?: string;
  photoDataUrl?: string;
  active: boolean;
  createdAt: string;
  lastActiveAt?: string;
}

export interface ClinicFeatureFlags {
  enableVoiceQueueCall: boolean;
  enableWaRegistration: boolean;
  enableOnlinePortal: boolean;
  enableSoapTemplates: boolean;
  enableIcd10Suggest: boolean;
  enableDrugAutocomplete: boolean;
  enableCopyPrescription: boolean;
  enableGoogleDrivePicker: boolean;
  enableDirectPharmacySales: boolean;
  enableSatusehatAutoHint: boolean;
  enableInpatientTtvChart: boolean;
  enableTtvEarlyWarning: boolean;
  enableAutoAccountingSync: boolean;
  enablePromoStatusAi: boolean;
  enableAutoLockIdle: boolean;
}

export type ClinicFontId =
  | 'plus-jakarta'
  | 'inter'
  | 'poppins'
  | 'nunito'
  | 'manrope'
  | 'outfit'
  | 'rubik'
  | 'figtree'
  | 'lato'
  | 'open-sans'
  | 'ibm-plex-sans'
  | 'roboto'
  | 'merriweather'
  | 'lora'
  | 'arial'
  | 'tahoma'
  | 'verdana'
  | 'segoe-ui'
  | 'calibri'
  | 'trebuchet'
  | 'times-new-roman'
  | 'georgia';

export interface ClinicUiPreferences {
  fontFamily?: ClinicFontId;
  fontScale: 'compact' | 'normal' | 'large';
  density: 'compact' | 'comfortable';
  animationsEnabled: boolean;
  clinicTagline: string;
  receiptFooterNote: string;
  idleLockMinutes: number;
  ttvAlertSystolic: number;
  ttvAlertTemp: number;
}

export interface ClinicSettings {
  clinicName: string;
  clinicAddress: string;
  city: string;
  phone: string;
  email: string;
  kodeFaskes: string;
  clinicLogoDataUrl?: string;
  satusehatOrgId: string;
  satusehatEnv: SatusehatEnv;
  satusehatClientId: string;
  hasSatusehatSecret: boolean;
  satusehatSecretMasked: string;
  whatsappNumber?: string;
  whatsappGatewayEnabled?: boolean;
  publicServerUrl?: string;
  autoBackupEnabled: boolean;
  backupIntervalHours: number;
  updateRepoUrl?: string;
  lastUpdateCheckedAt?: string;
  activeTheme: ThemeId;
  glassOpacity: number;
  enabledModules: string[];
  featureFlags?: ClinicFeatureFlags;
  uiPreferences?: ClinicUiPreferences;
  updatedAt: string;
}

export interface Patient {
  id: string;
  noRm: string;
  nik: string;
  ihsNumber?: string;
  fullName: string;
  parentName?: string;
  birthDate: string;
  gender: 'L' | 'P';
  phone: string;
  address: string;
  bloodType: string;
  allergies: string[];
  chronicConditions: string[];
  createdAt: string;
}

export interface VitalSigns {
  systolic: number;
  diastolic: number;
  heartRate: number;
  temperature: number;
  respiratoryRate: number;
  weightKg: number;
  heightCm: number;
  spo2?: number;
}

export interface PrescriptionItem {
  id: string;
  drugName: string;
  dosage: string;
  quantity: number;
  unit: string;
  instructions: string;
  notes?: string;
}

export interface DriveAttachment {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  attachedAt: string;
}

export interface ExamPhotoAttachment {
  id: string;
  title: string;
  notes?: string;
  dataUrl: string;
  capturedAt: string;
}

export type BodyFindingType =
  | 'nyeri'
  | 'kgb'
  | 'massa'
  | 'luka'
  | 'bengkak'
  | 'ruam'
  | 'fraktur'
  | 'lainnya';

export interface BodyRegionMarker {
  id: string;
  view: 'front' | 'back';
  xPercent: number;
  yPercent: number;
  regionLabel: string;
  findingType: BodyFindingType;
  note?: string;
}

export interface MedicalRecord {
  id: string;
  patientId: string;
  queueId?: string;
  visitDate: string;
  doctorId: string;
  doctorName: string;
  poli: string;
  subjective: string;
  objective: string;
  vitals: VitalSigns;
  icd10Code: string;
  icd10Name: string;
  assessmentNote: string;
  planNote: string;
  prescriptions: PrescriptionItem[];
  dispenseStatus?: 'menunggu' | 'diserahkan';
  dispensedAt?: string;
  dispensedBy?: string;
  attachments?: DriveAttachment[];
  examPhotos?: ExamPhotoAttachment[];
  bodyMarkers?: BodyRegionMarker[];
  satusehatStatus: SatusehatSyncStatus;
  satusehatEncounterId?: string;
  satusehatSyncedAt?: string;
  satusehatLastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueueEntry {
  id: string;
  queueNumber: string;
  bookingCode: string;
  patientId?: string;
  patientName: string;
  nik: string;
  phone: string;
  poli: string;
  complaint: string;
  source: 'online' | 'walk-in';
  channel?: 'web' | 'whatsapp' | 'walk-in';
  status: QueueStatus;
  scheduledDate: string;
  registeredAt: string;
  calledAt?: string;
  completedAt?: string;
}

export interface BackupSnapshot {
  id: string;
  filename: string;
  createdAt: string;
  createdBy: string;
  recordCount: number;
  patientCount: number;
  checksumSha256: string;
  sizeBytes: number;
}

export interface ConnectedNode {
  sessionId: string;
  pcLabel: string;
  accountType: AccountType;
  username: string;
  fullName: string;
  role: UserRole;
  connectedAt: string;
  lastPing: string;
}

export interface ClinicModule {
  id: string;
  name: string;
  category: 'core' | 'addon' | 'upcoming';
  version: string;
  description: string;
  enabled: boolean;
}

export interface ClinicalAlert {
  id: string;
  patientId: string;
  patientName: string;
  noRm: string;
  severity: 'kritis' | 'perhatian' | 'info';
  title: string;
  detail: string;
  metricLabel: string;
  recordedAt: string;
}

export interface ClinicAnalytics {
  summary: {
    visitsToday: number;
    activeQueue: number;
    onlineRatioPercent: number;
    satusehatSyncedPercent: number;
    highRiskCount: number;
  };
  dailyTrend: Array<{
    date: string;
    label: string;
    online: number;
    walkIn: number;
    total: number;
  }>;
  topDiagnoses: Array<{
    code: string;
    name: string;
    count: number;
  }>;
  ageDistribution: Array<{
    bracket: string;
    count: number;
  }>;
  clinicalAlerts: ClinicalAlert[];
}

// ============================================================================
// MODUL APOTEK, INVENTORI OBAT & BMHP + PENJUALAN BEBAS TANPA DOKTER
// ============================================================================
export interface InventoryItem {
  id: string;
  kodeObat: string;
  namaObat: string;
  jenisItem?: 'obat' | 'bmhp';
  kategori: string;
  satuan: string;
  stok: number;
  stokMinimal: number;
  hargaSatuan: number;
  batchNo: string;
  expiredDate: string;
  updatedAt: string;
}

export interface DirectPharmacySaleItem {
  inventoryId: string;
  kodeObat: string;
  namaItem: string;
  jenisItem: 'obat' | 'bmhp';
  satuan: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
}

export interface DirectPharmacySale {
  id: string;
  noStruk: string;
  buyerName: string;
  buyerPhone?: string;
  patientId?: string;
  patientNoRm?: string;
  items: DirectPharmacySaleItem[];
  subtotal: number;
  diskon: number;
  totalBayar: number;
  metodeBayar: 'Tunai' | 'QRIS' | 'Transfer Bank';
  catatan?: string;
  invoiceId?: string;
  petugas: string;
  createdAt: string;
}

// ============================================================================
// MODUL SDM (TENAGA MEDIS / NON-MEDIS) & JASA HARIAN
// ============================================================================
export type StaffCategory = 'medis' | 'non_medis';

export interface StaffMember {
  id: string;
  kodePegawai: string;
  nama: string;
  kategori: StaffCategory;
  profesi: string;
  sipOrStr?: string;
  noHp: string;
  photoDataUrl?: string;
  jasaHarian: number;
  jasaPerTindakan: number;
  aktif: boolean;
  createdAt: string;
}

export interface DailyStaffFeeEntry {
  id: string;
  tanggal: string;
  staffId: string;
  nama: string;
  kategori: StaffCategory;
  profesi: string;
  shift: 'Pagi' | 'Siang' | 'Malam' | 'Full Day';
  jasaHarian: number;
  jumlahPasien: number;
  jasaPerTindakan: number;
  bonusLain: number;
  totalJasa: number;
  catatan: string;
  statusBayar: 'belum_dibayar' | 'dibayar';
  paidAt?: string;
  createdAt: string;
}

// ============================================================================
// MASTER TARIF LAYANAN & KATALOG PEMERIKSAAN LAB TERPISAH
// ============================================================================
export type LabCategory =
  | 'Hematologi'
  | 'Kimia Klinik'
  | 'Urinalisis'
  | 'Imunoserologi'
  | 'Mikrobiologi';

export interface LabTestCatalogItem {
  id: string;
  kodeLab: string;
  namaPemeriksaan: string;
  kategori: LabCategory;
  satuan: string;
  nilaiRujukan: string;
  defaultValue: string;
  harga: number;
  aktif: boolean;
}

export interface ServiceTariffItem {
  id: string;
  kodeLayanan: string;
  namaLayanan: string;
  kategori: 'Konsultasi' | 'Tindakan' | 'Surat Medis' | 'Administrasi';
  harga: number;
  aktif: boolean;
}

// ============================================================================
// MODUL LABORATORIUM SEDERHANA (LIS)
// ============================================================================
export interface LabResultRow {
  catalogId?: string;
  parameter: string;
  hasil: string;
  satuan: string;
  nilaiRujukan: string;
  harga?: number;
  flag: 'Normal' | 'Tinggi' | 'Rendah' | 'Reaktif' | 'Non-Reaktif';
}

export interface LabOrder {
  id: string;
  noLab: string;
  patientId: string;
  patientName: string;
  noRm: string;
  doctorName: string;
  panelName: string;
  totalHarga: number;
  status: 'menunggu' | 'selesai';
  results: LabResultRow[];
  notes: string;
  orderedAt: string;
  completedAt?: string;
}

// ============================================================================
// MODUL KASIR & TAGIHAN PASIEN
// ============================================================================
export interface InvoiceLineItem {
  id: string;
  kategori: 'Konsultasi' | 'Obat' | 'Laboratorium' | 'Tindakan' | 'Kamar Rawat';
  deskripsi: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
}

export interface BillingInvoice {
  id: string;
  noKwitansi: string;
  patientId: string;
  patientName: string;
  noRm: string;
  penjamin: 'Umum' | 'BPJS Kesehatan' | 'Asuransi';
  items: InvoiceLineItem[];
  diskon: number;
  totalTagihan: number;
  metodeBayar: 'Tunai' | 'QRIS' | 'Transfer Bank' | 'Klaim BPJS';
  status: 'belum_lunas' | 'lunas';
  createdAt: string;
  paidAt?: string;
  cashierName?: string;
}

// ============================================================================
// MODUL RAWAT INAP (KAMAR, ADMISI, SOAP/CPPT, MAR OBAT, MONITORING)
// ============================================================================
export interface InpatientBed {
  id: string;
  kodeKamar: string;
  namaKamar: string;
  kelas: 'Kelas 3' | 'Kelas 2' | 'Kelas 1' | 'VIP' | 'Observasi IGD';
  tarifPerHari: number;
  status: 'tersedia' | 'terisi' | 'pembersihan';
  currentAdmissionId?: string;
}

export interface CpptNote {
  id: string;
  waktu: string;
  petugas: string;
  peran: string;
  soapS?: string;
  soapO?: string;
  soapA?: string;
  soapP?: string;
  catatan: string;
  vitalsSummary: string;
  instruksi: string;
}

export interface InpatientMedicationSchedule {
  id: string;
  namaObat: string;
  dosis: string;
  rute: 'Oral (PO)' | 'Intravena (IV)' | 'Intramuskular (IM)' | 'Subkutan (SC)' | 'Topikal / Inhalasi';
  frekuensiLabel: string;
  jamJadwal: string[];
  catatanInstruksi?: string;
  aktif: boolean;
  dibuatOleh: string;
  createdAt: string;
}

export interface InpatientMedicationLog {
  id: string;
  scheduleId?: string;
  waktuPemberian: string;
  jadwalSlot: 'Pagi (06-11)' | 'Siang (12-17)' | 'Sore/Malam (18-23)' | 'Dini Hari (00-05)';
  namaObat: string;
  dosis: string;
  rute: 'Oral (PO)' | 'Intravena (IV)' | 'Intramuskular (IM)' | 'Subkutan (SC)' | 'Topikal / Inhalasi';
  pemberi: string;
  status: 'Diberikan' | 'Ditunda' | 'Menolak';
  catatan?: string;
}

export interface InpatientMonitoringEntry {
  id: string;
  waktu: string;
  petugas: string;
  tekananDarah: string;
  nadi: number;
  suhu: number;
  spo2: number;
  cairanInfus: string;
  intakeMl: number;
  outputUrineMl: number;
  dietNutrisi: string;
  catatanKeperawatan: string;
}

export interface InpatientAdmission {
  id: string;
  noRegRanap: string;
  patientId: string;
  patientName: string;
  noRm: string;
  bedId: string;
  namaKamar: string;
  tarifPerHari: number;
  dokterDpjp: string;
  diagnosisMasuk: string;
  admittedAt: string;
  dischargedAt?: string;
  status: 'dirawat' | 'pulang';
  cpptNotes: CpptNote[];
  medicationSchedules?: InpatientMedicationSchedule[];
  marLogs: InpatientMedicationLog[];
  monitoringLogs: InpatientMonitoringEntry[];
  resumePulang?: string;
}

// ============================================================================
// MODUL SURAT MEDIS (KEUR, CATIN, SAKIT, RUJUKAN) & SKRINING (EPUSKESMAS)
// ============================================================================
export type MedicalLetterType = 'keur' | 'catin' | 'sakit' | 'rujukan' | 'informed_consent';

export interface MedicalLetter {
  id: string;
  nomorSurat: string;
  jenis: MedicalLetterType;
  patientId: string;
  patientName: string;
  noRm: string;
  nik: string;
  birthDate: string;
  gender: 'L' | 'P';
  address: string;
  doctorName: string;
  sipNumber?: string;
  tanggalSurat: string;
  data: Record<string, string>;
  createdAt: string;
  updatedAt?: string;
}

export type ClinicDocumentCategory =
  | 'Legal & Perizinan'
  | 'Surat Menyurat Resmi'
  | 'SOP & Kebijakan'
  | 'Kerja Sama / PKS'
  | 'Informed Consent Custom'
  | 'Lainnya';

export type ClinicDocumentFileType = 'docx' | 'doc' | 'pdf';

export interface ClinicDocument {
  id: string;
  judul: string;
  nomorDokumen?: string;
  kategori: ClinicDocumentCategory;
  tanggalDokumen: string;
  fileType: ClinicDocumentFileType;
  originalFilename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  extractedText: string;
  catatan?: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ScreeningType = 'ptm' | 'tb' | 'anc' | 'jiwa_lansia';

export interface ClinicalScreening {
  id: string;
  jenis: ScreeningType;
  patientId: string;
  patientName: string;
  noRm: string;
  petugas: string;
  tanggal: string;
  answers: Record<string, string | boolean | number>;
  skor: number;
  kesimpulan: string;
  tingkatRisiko: 'Rendah' | 'Sedang' | 'Tinggi';
  rekomendasi: string;
  createdAt: string;
}

// ============================================================================
// MODUL ABSENSI KARYAWAN (TENAGA MEDIS & NON-MEDIS)
// ============================================================================
export type AttendanceStatus = 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'cuti';

export interface AttendanceRecord {
  id: string;
  tanggal: string;
  staffId: string;
  nama: string;
  kategori: StaffCategory;
  profesi: string;
  shift: 'Pagi' | 'Siang' | 'Malam' | 'Full Day';
  jamMasuk: string;
  jamPulang?: string;
  status: AttendanceStatus;
  keterangan?: string;
  syncedToFee?: boolean;
  createdAt: string;
}

// ============================================================================
// MODUL AKUNTANSI, PAJAK & PENGGAJIAN KLINIK
// ============================================================================
export type AccountingEntryType = 'pemasukan' | 'pengeluaran' | 'pajak';

export type AccountingCategory =
  | 'Layanan Klinik'
  | 'Gaji & Jasa Karyawan'
  | 'Pembelian Obat & Alkes'
  | 'Operasional & Utilitas'
  | 'Setoran Pajak'
  | 'Lainnya';

export interface AccountingEntry {
  id: string;
  tanggal: string;
  tipe: AccountingEntryType;
  kategori: AccountingCategory;
  deskripsi: string;
  referensiId?: string;
  nominal: number;
  metode: 'Tunai' | 'Transfer Bank' | 'QRIS' | 'Autodebet / Potong';
  petugas: string;
  createdAt: string;
}

export interface TaxSettings {
  npwpKlinik: string;
  namaWajibPajak: string;
  pphFinalPersen: number;
  pph21Persen: number;
  ppnPersen: number;
  updatedAt: string;
}

// ============================================================================
// KONEKTIVITAS JARINGAN (WIFI ROUTER LAN, DATA SELULER & HP)
// ============================================================================
export interface NetworkLanEndpoint {
  iface: string;
  address: string;
  url: string;
  portalUrl: string;
}

export interface NetworkConnectionInfo {
  port: number;
  hostname: string;
  lanUrls: NetworkLanEndpoint[];
  publicBaseUrl: string;
  whatsappWebhookUrl: string;
}

// ============================================================================
// PEMBARUAN APLIKASI (APP UPDATE CHECK & APPLY)
// ============================================================================
export interface AppUpdateAsset {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
  platform: 'linux' | 'windows' | 'source' | 'other';
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  checkedAt: string;
  publishedAt?: string;
  releaseChannel: string;
  repoOrFeedUrl: string;
  releasePageUrl?: string;
  sourceMode: 'manifest' | 'github' | 'git' | 'local';
  releaseNotes: string;
  changelog: string[];
  assets?: AppUpdateAsset[];
  canApplyServerUpdate: boolean;
  updateHint: string;
  installMode?: 'source_git' | 'source_folder' | 'packaged_readonly';
  localCommitSha?: string;
  remoteCommitSha?: string;
  remoteCommitMessage?: string;
}
