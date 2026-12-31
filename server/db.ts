import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CLINIC_MODULES } from '../src/modules/registry.ts';
import type {
  AccountType,
  AccountingEntry,
  AttendanceRecord,
  BackupSnapshot,
  BillingInvoice,
  ClinicAccount,
  ClinicAnalytics,
  ClinicDocument,
  ClinicFeatureFlags,
  ClinicModule,
  ClinicSettings,
  ClinicUiPreferences,
  ClinicalScreening,
  DailyStaffFeeEntry,
  DirectPharmacySale,
  InpatientAdmission,
  InpatientBed,
  InventoryItem,
  LabOrder,
  LabTestCatalogItem,
  MedicalLetter,
  MedicalRecord,
  Patient,
  QueueEntry,
  ServiceTariffItem,
  StaffMember,
  TaxSettings,
  UserRole,
} from '../src/types/clinic.ts';

export function defaultFeatureFlags(): ClinicFeatureFlags {
  return {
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
}

export function defaultUiPreferences(): ClinicUiPreferences {
  return {
    fontFamily: 'plus-jakarta',
    fontScale: 'normal',
    density: 'comfortable',
    animationsEnabled: true,
    clinicTagline: 'Melayani Sepenuh Hati, Terintegrasi SATUSEHAT',
    receiptFooterNote: 'Terima kasih atas kepercayaan Anda berobat di Klinik Wijaya. Semoga lekas sembuh.',
    idleLockMinutes: 15,
    ttvAlertSystolic: 150,
    ttvAlertTemp: 38.0,
  };
}

export interface StoredAccount extends ClinicAccount {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredSettings extends Omit<ClinicSettings, 'hasSatusehatSecret' | 'satusehatSecretMasked'> {
  satusehatClientSecret: string;
}

export interface ClinicDatabase {
  schemaVersion: number;
  settings: StoredSettings;
  accounts: StoredAccount[];
  patients: Patient[];
  records: MedicalRecord[];
  queue: QueueEntry[];
  backups: BackupSnapshot[];
  modules: ClinicModule[];
  inventory: InventoryItem[];
  directSales: DirectPharmacySale[];
  labOrders: LabOrder[];
  invoices: BillingInvoice[];
  beds: InpatientBed[];
  admissions: InpatientAdmission[];
  letters: MedicalLetter[];
  screenings: ClinicalScreening[];
  staffMembers: StaffMember[];
  staffFeeLogs: DailyStaffFeeEntry[];
  labCatalog: LabTestCatalogItem[];
  serviceTariffs: ServiceTariffItem[];
  attendanceLogs: AttendanceRecord[];
  accountingEntries: AccountingEntry[];
  taxSettings: TaxSettings;
  clinicDocuments: ClinicDocument[];
}

export const DATA_DIR = process.env.KLINIK_DATA_DIR
  ? path.resolve(process.env.KLINIK_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'klinik-wijaya-db.json');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
export const CLINIC_DOCS_DIR = path.join(DATA_DIR, 'clinic-docs');

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  if (!fs.existsSync(CLINIC_DOCS_DIR)) {
    fs.mkdirSync(CLINIC_DOCS_DIR, { recursive: true });
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, storedBuf);
}

function daysAgoIso(days: number, hour = 9, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialSeedDatabase(): ClinicDatabase {
  const today = todayDateStr();
  const patients: Patient[] = [
    {
      id: 'pat-001',
      noRm: 'KW-2026-0001',
      nik: '3201041205820004',
      ihsNumber: 'P1000482910',
      fullName: 'Budi Santoso',
      parentName: 'H. Mulyono',
      birthDate: '1982-05-12',
      gender: 'L',
      phone: '081294810293',
      address: 'Jl. Cinangga Raya No. 18, RT 02/04',
      bloodType: 'O',
      allergies: ['Penisilin'],
      chronicConditions: ['Hipertensi Esensial'],
      createdAt: daysAgoIso(45, 8, 30),
    },
    {
      id: 'pat-002',
      noRm: 'KW-2026-0002',
      nik: '3201045508900002',
      ihsNumber: 'P1000483122',
      fullName: 'Siti Aminah',
      parentName: 'H. Abdullah',
      birthDate: '1990-08-15',
      gender: 'P',
      phone: '085619203841',
      address: 'Perum Wijaya Asri Blok C-12',
      bloodType: 'A',
      allergies: [],
      chronicConditions: ['Gastritis Kronis'],
      createdAt: daysAgoIso(30, 10, 15),
    },
    {
      id: 'pat-003',
      noRm: 'KW-2026-0003',
      nik: '3201042111740001',
      ihsNumber: 'P1000490015',
      fullName: 'Hendra Gunawan',
      parentName: 'Ahmad Subagyo',
      birthDate: '1974-11-21',
      gender: 'L',
      phone: '081384729104',
      address: 'Jl. Melati Indah No. 7',
      bloodType: 'B',
      allergies: ['Sulfonamida'],
      chronicConditions: ['Diabetes Melitus Tipe 2', 'Hipertensi'],
      createdAt: daysAgoIso(60, 9, 0),
    },
    {
      id: 'pat-004',
      noRm: 'KW-2026-0004',
      nik: '3201044803180007',
      fullName: 'Ananda Putri Maharani',
      parentName: 'Budi Santoso',
      birthDate: '2018-03-08',
      gender: 'P',
      phone: '081728391022',
      address: 'Jl. Kenanga Timur No. 24',
      bloodType: 'AB',
      allergies: [],
      chronicConditions: [],
      createdAt: daysAgoIso(14, 11, 20),
    },
    {
      id: 'pat-005',
      noRm: 'KW-2026-0005',
      nik: '3201040907660003',
      ihsNumber: 'P1000499812',
      fullName: 'Ratna Dewi Kusuma',
      parentName: 'R. Soedarsono',
      birthDate: '1966-07-09',
      gender: 'P',
      phone: '081182930412',
      address: 'Jl. Anggrek Blok B-3',
      bloodType: 'O',
      allergies: ['Aspirin'],
      chronicConditions: ['Hipertensi Esensial'],
      createdAt: daysAgoIso(22, 8, 45),
    },
  ];

  const records: MedicalRecord[] = [
    {
      id: 'rm-1001',
      patientId: 'pat-001',
      visitDate: daysAgoIso(28, 9, 15),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Tengkuk terasa tegang sejak 3 hari, pusing ringan terutama pagi hari.',
      objective: 'Compos mentis, konjungtiva tidak anemis, bunyi jantung reguler, edema (-).',
      vitals: {
        systolic: 154,
        diastolic: 96,
        heartRate: 84,
        temperature: 36.7,
        respiratoryRate: 18,
        weightKg: 76,
        heightCm: 170,
        spo2: 98,
      },
      icd10Code: 'I10',
      icd10Name: 'Hipertensi Esensial (Primer)',
      assessmentNote: 'Hipertensi Grade 1, perlu titrasi antihipertensi dan edukasi diet rendah garam.',
      planNote: 'Kontrol ulang 14 hari atau bila nyeri kepala memberat.',
      prescriptions: [
        {
          id: 'rx-101',
          drugName: 'Amlodipine 5 mg',
          dosage: '5 mg',
          quantity: 14,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
        {
          id: 'rx-102',
          drugName: 'Vitamin B Complex',
          dosage: '1 tab',
          quantity: 14,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-88120a',
      satusehatSyncedAt: daysAgoIso(28, 9, 30),
      createdAt: daysAgoIso(28, 9, 15),
      updatedAt: daysAgoIso(28, 9, 30),
    },
    {
      id: 'rm-1002',
      patientId: 'pat-001',
      visitDate: daysAgoIso(14, 10, 5),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Kontrol rutin hipertensi, keluhan pusing berkurang jauh, tidur lebih nyenyak.',
      objective: 'Keadaan umum baik, tekanan darah mulai terkontrol namun masih sedikit di atas target.',
      vitals: {
        systolic: 138,
        diastolic: 88,
        heartRate: 78,
        temperature: 36.6,
        respiratoryRate: 18,
        weightKg: 75,
        heightCm: 170,
        spo2: 99,
      },
      icd10Code: 'I10',
      icd10Name: 'Hipertensi Esensial (Primer)',
      assessmentNote: 'Respon terapi baik. Pertahankan Amlodipine dan aktivitas fisik ringan.',
      planNote: 'Lanjutkan obat rutin 14 hari, kurangi konsumsi garam & gorengan.',
      prescriptions: [
        {
          id: 'rx-103',
          drugName: 'Amlodipine 5 mg',
          dosage: '5 mg',
          quantity: 15,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
        {
          id: 'rx-104',
          drugName: 'Paracetamol 500 mg',
          dosage: '500 mg',
          quantity: 10,
          unit: 'Tablet',
          instructions: '3 x 1 bila pusing/nyeri kepala',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-88412b',
      satusehatSyncedAt: daysAgoIso(14, 10, 20),
      createdAt: daysAgoIso(14, 10, 5),
      updatedAt: daysAgoIso(14, 10, 20),
    },
    {
      id: 'rm-1007',
      patientId: 'pat-001',
      visitDate: daysAgoIso(42, 11, 10),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Batuk berdahak 4 hari disertai tenggorokan gatal dan demam ringan.',
      objective: 'Faring hiperemis ringan, ronki basah (-), wheezing (-).',
      vitals: {
        systolic: 142,
        diastolic: 88,
        heartRate: 86,
        temperature: 37.9,
        respiratoryRate: 20,
        weightKg: 76,
        heightCm: 170,
        spo2: 98,
      },
      icd10Code: 'J06.9',
      icd10Name: 'Infeksi Saluran Pernapasan Akut (ISPA)',
      assessmentNote: 'ISPA akut ringan.',
      planNote: 'Minum air hangat, istirahat cukup, hindari gorengan & es.',
      prescriptions: [
        {
          id: 'rx-114',
          drugName: 'Ambroxol 30 mg',
          dosage: '30 mg',
          quantity: 10,
          unit: 'Tablet',
          instructions: '3 x 1 sesudah makan',
        },
        {
          id: 'rx-115',
          drugName: 'Paracetamol 500 mg',
          dosage: '500 mg',
          quantity: 10,
          unit: 'Tablet',
          instructions: '3 x 1 bila demam',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-87890x',
      satusehatSyncedAt: daysAgoIso(42, 11, 20),
      createdAt: daysAgoIso(42, 11, 10),
      updatedAt: daysAgoIso(42, 11, 20),
    },
    {
      id: 'rm-1008',
      patientId: 'pat-001',
      visitDate: daysAgoIso(58, 9, 0),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Perih di ulu hati sejak 2 hari, sering telat makan saat bekerja.',
      objective: 'Nyeri tekan epigastrium ringan (+), bising usus normal.',
      vitals: {
        systolic: 136,
        diastolic: 84,
        heartRate: 80,
        temperature: 36.6,
        respiratoryRate: 18,
        weightKg: 76,
        heightCm: 170,
        spo2: 99,
      },
      icd10Code: 'K29.7',
      icd10Name: 'Gastritis / Dispepsia Fungsional',
      assessmentNote: 'Dispepsia fungsional ringan.',
      planNote: 'Atur jadwal makan teratur, kurangi kopi.',
      prescriptions: [
        {
          id: 'rx-116',
          drugName: 'Omeprazole 20 mg',
          dosage: '20 mg',
          quantity: 10,
          unit: 'Kapsul',
          instructions: '2 x 1 sebelum makan',
        },
        {
          id: 'rx-117',
          drugName: 'Antasida Doen',
          dosage: '200 mg',
          quantity: 12,
          unit: 'Tablet Kunyah',
          instructions: '3 x 1 dikunyah sebelum makan',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-87411y',
      satusehatSyncedAt: daysAgoIso(58, 9, 15),
      createdAt: daysAgoIso(58, 9, 0),
      updatedAt: daysAgoIso(58, 9, 15),
    },
    {
      id: 'rm-1009',
      patientId: 'pat-001',
      visitDate: daysAgoIso(75, 10, 20),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Kontrol tekanan darah & pegal-pegal otot bahu.',
      objective: 'TD 148/92 mmHg, spasme otot trapezius ringan.',
      vitals: {
        systolic: 148,
        diastolic: 92,
        heartRate: 82,
        temperature: 36.5,
        respiratoryRate: 18,
        weightKg: 77,
        heightCm: 170,
        spo2: 98,
      },
      icd10Code: 'I10',
      icd10Name: 'Hipertensi Esensial (Primer)',
      assessmentNote: 'Hipertensi terkontrol sebagian + myalgia ringan.',
      planNote: 'Peregangan bahu, lanjutkan Amlodipine 5 mg rutin.',
      prescriptions: [
        {
          id: 'rx-118',
          drugName: 'Amlodipine 5 mg',
          dosage: '5 mg',
          quantity: 15,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
        {
          id: 'rx-119',
          drugName: 'Vitamin B Complex',
          dosage: '1 tab',
          quantity: 15,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-87004z',
      satusehatSyncedAt: daysAgoIso(75, 10, 35),
      createdAt: daysAgoIso(75, 10, 20),
      updatedAt: daysAgoIso(75, 10, 35),
    },
    {
      id: 'rm-1003',
      patientId: 'pat-002',
      visitDate: daysAgoIso(6, 11, 20),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Nyeri ulu hati perih sejak 2 hari setelah makan makanan pedas, disertai mual.',
      objective: 'Nyeri tekan epigastrium (+), bising usus (+) normal, tidak ada demam.',
      vitals: {
        systolic: 116,
        diastolic: 74,
        heartRate: 82,
        temperature: 36.8,
        respiratoryRate: 18,
        weightKg: 54,
        heightCm: 158,
        spo2: 99,
      },
      icd10Code: 'K29.7',
      icd10Name: 'Gastritis / Dispepsia Fungsional',
      assessmentNote: 'Dispepsia akut eksaserbasi pola makan.',
      planNote: 'Makan teratur porsi kecil, hindari kopi/pedas/asam.',
      prescriptions: [
        {
          id: 'rx-105',
          drugName: 'Omeprazole 20 mg',
          dosage: '20 mg',
          quantity: 10,
          unit: 'Kapsul',
          instructions: '2 x 1 30 menit sebelum makan',
        },
        {
          id: 'rx-106',
          drugName: 'Antasida Doen',
          dosage: '200 mg',
          quantity: 12,
          unit: 'Tablet Kunyah',
          instructions: '3 x 1 dikunyah sebelum makan',
        },
      ],
      satusehatStatus: 'belum',
      createdAt: daysAgoIso(6, 11, 20),
      updatedAt: daysAgoIso(6, 11, 20),
    },
    {
      id: 'rm-1004',
      patientId: 'pat-003',
      visitDate: daysAgoIso(4, 9, 40),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Kontrol DM tipe 2 dan hipertensi, sempat kesemutan ringan di ujung jari kaki.',
      objective: 'Keadaan umum baik, perfusi perifer hangat, TD masih tinggi.',
      vitals: {
        systolic: 162,
        diastolic: 98,
        heartRate: 88,
        temperature: 36.7,
        respiratoryRate: 20,
        weightKg: 82,
        heightCm: 168,
        spo2: 97,
      },
      icd10Code: 'E11.9',
      icd10Name: 'Diabetes Melitus Tipe 2 Tanpa Komplikasi',
      assessmentNote: 'DM Tipe 2 + Hipertensi belum terkontrol optimal.',
      planNote: 'Edukasi cek GDP & HbA1c, kombinasi Amlodipine 10 mg + Metformin.',
      prescriptions: [
        {
          id: 'rx-107',
          drugName: 'Metformin 500 mg',
          dosage: '500 mg',
          quantity: 30,
          unit: 'Tablet',
          instructions: '2 x 1 bersama makan pagi & malam',
        },
        {
          id: 'rx-108',
          drugName: 'Amlodipine 10 mg',
          dosage: '10 mg',
          quantity: 15,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
        {
          id: 'rx-109',
          drugName: 'Vitamin B Complex',
          dosage: '1 tab',
          quantity: 15,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-89014c',
      satusehatSyncedAt: daysAgoIso(4, 9, 55),
      createdAt: daysAgoIso(4, 9, 40),
      updatedAt: daysAgoIso(4, 9, 55),
    },
    {
      id: 'rm-1005',
      patientId: 'pat-004',
      visitDate: daysAgoIso(2, 14, 10),
      doctorId: 'seed-doc-2',
      doctorName: 'dr. Larasati Putri',
      poli: 'Poli KIA & Anak',
      subjective: 'Demam naik turun sejak kemarin malam disertai batuk pilek.',
      objective: 'Anak aktif namun agak rewel, suhu febris, faring hiperemis ringan, paru bersih.',
      vitals: {
        systolic: 98,
        diastolic: 64,
        heartRate: 110,
        temperature: 38.4,
        respiratoryRate: 24,
        weightKg: 23,
        heightCm: 122,
        spo2: 98,
      },
      icd10Code: 'J06.9',
      icd10Name: 'Infeksi Saluran Pernapasan Akut (ISPA)',
      assessmentNote: 'ISPA viral akut dengan febris.',
      planNote: 'Kompres hangat, cukup cairan, kontrol segera bila demam >3 hari atau sesak.',
      prescriptions: [
        {
          id: 'rx-110',
          drugName: 'Paracetamol 500 mg',
          dosage: '250 mg (1/2 tab)',
          quantity: 10,
          unit: 'Tablet',
          instructions: '3 x 1/2 tab bila suhu >= 37.8 C',
        },
        {
          id: 'rx-111',
          drugName: 'Cetirizine 10 mg',
          dosage: '5 mg (1/2 tab)',
          quantity: 5,
          unit: 'Tablet',
          instructions: '1 x 1/2 tab malam hari',
        },
      ],
      satusehatStatus: 'belum',
      createdAt: daysAgoIso(2, 14, 10),
      updatedAt: daysAgoIso(2, 14, 10),
    },
    {
      id: 'rm-1006',
      patientId: 'pat-005',
      visitDate: daysAgoIso(1, 10, 30),
      doctorId: 'seed-doc-1',
      doctorName: 'dr. Aditya Wijaya',
      poli: 'Poli Umum',
      subjective: 'Pusing berputar ringan dan tekanan darah terasa naik sejak semalam.',
      objective: 'TD 168/102 mmHg, nadi reguler, tidak ada defisit neurologis fokal.',
      vitals: {
        systolic: 168,
        diastolic: 102,
        heartRate: 90,
        temperature: 36.7,
        respiratoryRate: 20,
        weightKg: 68,
        heightCm: 155,
        spo2: 98,
      },
      icd10Code: 'I10',
      icd10Name: 'Hipertensi Esensial (Primer)',
      assessmentNote: 'Hipertensi Grade 2 memerlukan pemantauan ketat.',
      planNote: 'Kombinasi Amlodipine + Candesartan, evaluasi tekanan darah 3 hari lagi.',
      prescriptions: [
        {
          id: 'rx-112',
          drugName: 'Amlodipine 10 mg',
          dosage: '10 mg',
          quantity: 10,
          unit: 'Tablet',
          instructions: '1 x 1 pagi hari sesudah makan',
        },
        {
          id: 'rx-113',
          drugName: 'Candesartan 8 mg',
          dosage: '8 mg',
          quantity: 10,
          unit: 'Tablet',
          instructions: '1 x 1 malam hari',
        },
      ],
      satusehatStatus: 'terkirim',
      satusehatEncounterId: 'Encounter/kw-stg-89322f',
      satusehatSyncedAt: daysAgoIso(1, 10, 45),
      createdAt: daysAgoIso(1, 10, 30),
      updatedAt: daysAgoIso(1, 10, 45),
    },
  ];

  const queue: QueueEntry[] = [
    {
      id: 'q-today-1',
      queueNumber: 'A-001',
      bookingCode: 'KW-7104',
      patientId: 'pat-001',
      patientName: 'Budi Santoso',
      nik: '3201041205820004',
      phone: '081294810293',
      poli: 'Poli Umum',
      complaint: 'Kontrol rutin tekanan darah & periksa ulang resep Amlodipine',
      source: 'online',
      status: 'dipanggil',
      scheduledDate: today,
      registeredAt: daysAgoIso(0, 7, 50),
      calledAt: daysAgoIso(0, 8, 10),
    },
    {
      id: 'q-today-2',
      queueNumber: 'A-002',
      bookingCode: 'KW-7109',
      patientId: 'pat-002',
      patientName: 'Siti Aminah',
      nik: '3201045508900002',
      phone: '085619203841',
      poli: 'Poli Umum',
      complaint: 'Mual dan nyeri ulu hati kambuh',
      source: 'walk-in',
      status: 'menunggu',
      scheduledDate: today,
      registeredAt: daysAgoIso(0, 8, 5),
    },
    {
      id: 'q-today-3',
      queueNumber: 'C-001',
      bookingCode: 'KW-7115',
      patientId: 'pat-004',
      patientName: 'Ananda Putri Maharani',
      nik: '3201044803180007',
      phone: '081728391022',
      poli: 'Poli KIA & Anak',
      complaint: 'Kontrol demam hari ke-3',
      source: 'online',
      status: 'skrining',
      scheduledDate: today,
      registeredAt: daysAgoIso(0, 8, 15),
    },
  ];

  const inventory = createInitialInventory();
  const directSales = createInitialDirectSales();
  const beds = createInitialBeds();
  const admissions = createInitialAdmissions();
  const labOrders = createInitialLabOrders();
  const invoices = createInitialInvoices();
  const letters = createInitialLetters();
  const screenings = createInitialScreenings();
  const staffMembers = createInitialStaffMembers();
  const staffFeeLogs = createInitialStaffFeeLogs();
  const labCatalog = createInitialLabCatalog();
  const serviceTariffs = createInitialServiceTariffs();
  const attendanceLogs = createInitialAttendanceLogs();
  const accountingEntries = createInitialAccountingEntries();
  const taxSettings = createInitialTaxSettings();

  return {
    schemaVersion: 5,
    settings: {
      clinicName: 'Klinik Wijaya',
      clinicAddress: 'Jl. Cinangga Raya No. 45, Kec. Cinangga',
      city: 'Kab. Bogor, Jawa Barat',
      phone: '(021) 8790-4421',
      email: 'klinikwijayacinangga@gmail.com',
      kodeFaskes: '32010901',
      clinicLogoDataUrl: '',
      satusehatOrgId: process.env.SATUSEHAT_ORG_ID || '100028471',
      satusehatEnv: 'sandbox',
      satusehatClientId: process.env.SATUSEHAT_CLIENT_ID || '',
      satusehatClientSecret: process.env.SATUSEHAT_CLIENT_SECRET || '',
      whatsappNumber: '6281294810293',
      whatsappGatewayEnabled: true,
      publicServerUrl: process.env.APP_URL || '',
      autoBackupEnabled: true,
      backupIntervalHours: 12,
      updateRepoUrl: '',
      activeTheme: 'aero-aurora',
      glassOpacity: 78,
      enabledModules: DEFAULT_CLINIC_MODULES.filter((m) => m.enabled).map((m) => m.id),
      featureFlags: defaultFeatureFlags(),
      uiPreferences: defaultUiPreferences(),
      updatedAt: new Date().toISOString(),
    },
    accounts: [],
    patients,
    records,
    queue,
    backups: [],
    modules: DEFAULT_CLINIC_MODULES,
    inventory,
    directSales,
    labOrders,
    invoices,
    beds,
    admissions,
    letters,
    screenings,
    staffMembers,
    staffFeeLogs,
    labCatalog,
    serviceTariffs,
    attendanceLogs,
    accountingEntries,
    taxSettings,
    clinicDocuments: [],
  };
}

function createInitialInventory(): InventoryItem[] {
  const now = new Date().toISOString();
  return [
    { id: 'inv-01', kodeObat: 'OBT-001', namaObat: 'Paracetamol 500 mg', jenisItem: 'obat', kategori: 'Analgesik & Antipiretik', satuan: 'Tablet', stok: 450, stokMinimal: 100, hargaSatuan: 500, batchNo: 'PCM-2601', expiredDate: '2027-08-30', updatedAt: now },
    { id: 'inv-02', kodeObat: 'OBT-002', namaObat: 'Amlodipine 5 mg', jenisItem: 'obat', kategori: 'Antihipertensi', satuan: 'Tablet', stok: 280, stokMinimal: 60, hargaSatuan: 1200, batchNo: 'AML5-2602', expiredDate: '2027-11-15', updatedAt: now },
    { id: 'inv-03', kodeObat: 'OBT-003', namaObat: 'Amlodipine 10 mg', jenisItem: 'obat', kategori: 'Antihipertensi', satuan: 'Tablet', stok: 190, stokMinimal: 50, hargaSatuan: 1600, batchNo: 'AML10-2602', expiredDate: '2027-10-20', updatedAt: now },
    { id: 'inv-04', kodeObat: 'OBT-004', namaObat: 'Candesartan 8 mg', jenisItem: 'obat', kategori: 'Antihipertensi', satuan: 'Tablet', stok: 120, stokMinimal: 40, hargaSatuan: 3500, batchNo: 'CND-2603', expiredDate: '2027-06-30', updatedAt: now },
    { id: 'inv-05', kodeObat: 'OBT-005', namaObat: 'Metformin 500 mg', jenisItem: 'obat', kategori: 'Antidiabetik', satuan: 'Tablet', stok: 320, stokMinimal: 80, hargaSatuan: 900, batchNo: 'MTF-2601', expiredDate: '2027-09-10', updatedAt: now },
    { id: 'inv-06', kodeObat: 'OBT-006', namaObat: 'Omeprazole 20 mg', jenisItem: 'obat', kategori: 'Saluran Cerna', satuan: 'Kapsul', stok: 210, stokMinimal: 50, hargaSatuan: 1800, batchNo: 'OMP-2604', expiredDate: '2027-12-01', updatedAt: now },
    { id: 'inv-07', kodeObat: 'OBT-007', namaObat: 'Antasida Doen', jenisItem: 'obat', kategori: 'Saluran Cerna', satuan: 'Tablet Kunyah', stok: 340, stokMinimal: 80, hargaSatuan: 600, batchNo: 'ANT-2601', expiredDate: '2027-07-15', updatedAt: now },
    { id: 'inv-08', kodeObat: 'OBT-008', namaObat: 'Amoxicillin 500 mg', jenisItem: 'obat', kategori: 'Antibiotik', satuan: 'Kaplet', stok: 180, stokMinimal: 60, hargaSatuan: 1500, batchNo: 'AMX-2603', expiredDate: '2027-05-25', updatedAt: now },
    { id: 'inv-09', kodeObat: 'OBT-009', namaObat: 'Cefixime 100 mg', jenisItem: 'obat', kategori: 'Antibiotik', satuan: 'Kapsul', stok: 45, stokMinimal: 50, hargaSatuan: 4200, batchNo: 'CFX-2602', expiredDate: '2027-03-18', updatedAt: now },
    { id: 'inv-10', kodeObat: 'OBT-010', namaObat: 'Cetirizine 10 mg', jenisItem: 'obat', kategori: 'Antihistamin', satuan: 'Tablet', stok: 230, stokMinimal: 50, hargaSatuan: 1000, batchNo: 'CTZ-2601', expiredDate: '2027-09-22', updatedAt: now },
    { id: 'inv-11', kodeObat: 'OBT-011', namaObat: 'Ambroxol 30 mg', jenisItem: 'obat', kategori: 'Mukolitik', satuan: 'Tablet', stok: 260, stokMinimal: 60, hargaSatuan: 800, batchNo: 'AMB-2602', expiredDate: '2027-08-14', updatedAt: now },
    { id: 'inv-12', kodeObat: 'OBT-012', namaObat: 'Vitamin B Complex', jenisItem: 'obat', kategori: 'Vitamin & Suplemen', satuan: 'Tablet', stok: 400, stokMinimal: 100, hargaSatuan: 700, batchNo: 'VBC-2601', expiredDate: '2028-01-30', updatedAt: now },
    { id: 'inv-13', kodeObat: 'OBT-013', namaObat: 'Oralit Sachet', jenisItem: 'obat', kategori: 'Elektrolit', satuan: 'Sachet', stok: 150, stokMinimal: 40, hargaSatuan: 1500, batchNo: 'ORL-2601', expiredDate: '2027-10-10', updatedAt: now },
    { id: 'inv-14', kodeObat: 'OBT-014', namaObat: 'Infus RL 500 ml', jenisItem: 'obat', kategori: 'Cairan Infus', satuan: 'Botol', stok: 32, stokMinimal: 15, hargaSatuan: 18000, batchNo: 'RL-2604', expiredDate: '2027-09-01', updatedAt: now },
    { id: 'inv-15', kodeObat: 'BMHP-001', namaObat: 'Kasa Steril 16x16 cm (Box 16)', jenisItem: 'bmhp', kategori: 'BMHP / Perawatan Luka', satuan: 'Box', stok: 65, stokMinimal: 15, hargaSatuan: 14000, batchNo: 'BKS-2601', expiredDate: '2028-05-01', updatedAt: now },
    { id: 'inv-16', kodeObat: 'BMHP-002', namaObat: 'Povidone Iodine / Betadine 30 ml', jenisItem: 'bmhp', kategori: 'BMHP / Antiseptik', satuan: 'Botol', stok: 40, stokMinimal: 10, hargaSatuan: 16500, batchNo: 'BTD-2602', expiredDate: '2028-03-15', updatedAt: now },
    { id: 'inv-17', kodeObat: 'BMHP-003', namaObat: 'Plester Luka Anti Air (Strip)', jenisItem: 'bmhp', kategori: 'BMHP / Perawatan Luka', satuan: 'Strip', stok: 120, stokMinimal: 30, hargaSatuan: 3500, batchNo: 'PLS-2601', expiredDate: '2028-06-30', updatedAt: now },
    { id: 'inv-18', kodeObat: 'BMHP-004', namaObat: 'Spuit / Syringe 3 cc Steril', jenisItem: 'bmhp', kategori: 'BMHP / Alat Suntik', satuan: 'Pcs', stok: 240, stokMinimal: 50, hargaSatuan: 2500, batchNo: 'SPT3-2601', expiredDate: '2028-08-20', updatedAt: now },
    { id: 'inv-19', kodeObat: 'BMHP-005', namaObat: 'Handscoon / Sarung Tangan Nitril', jenisItem: 'bmhp', kategori: 'BMHP / APD Medis', satuan: 'Pasang', stok: 180, stokMinimal: 40, hargaSatuan: 4000, batchNo: 'HSC-2602', expiredDate: '2028-04-12', updatedAt: now },
    { id: 'inv-20', kodeObat: 'BMHP-006', namaObat: 'Alkohol Swab Steril', jenisItem: 'bmhp', kategori: 'BMHP / Antiseptik', satuan: 'Sachet', stok: 400, stokMinimal: 80, hargaSatuan: 500, batchNo: 'ALC-2601', expiredDate: '2028-09-01', updatedAt: now },
  ];
}

function createInitialDirectSales(): DirectPharmacySale[] {
  return [
    {
      id: 'ds-001',
      noStruk: 'APT-2026-0001',
      buyerName: 'Ibu Ningsih (Pasien Umum)',
      buyerPhone: '081288334455',
      items: [
        {
          inventoryId: 'inv-01',
          kodeObat: 'OBT-001',
          namaItem: 'Paracetamol 500 mg',
          jenisItem: 'obat',
          satuan: 'Tablet',
          qty: 10,
          hargaSatuan: 500,
          subtotal: 5000,
        },
        {
          inventoryId: 'inv-15',
          kodeObat: 'BMHP-001',
          namaItem: 'Kasa Steril 16x16 cm (Box 16)',
          jenisItem: 'bmhp',
          satuan: 'Box',
          qty: 1,
          hargaSatuan: 14000,
          subtotal: 14000,
        },
      ],
      subtotal: 19000,
      diskon: 0,
      totalBayar: 19000,
      metodeBayar: 'Tunai',
      catatan: 'Pembelian obat bebas & perban perawatan luka rumah',
      petugas: 'Petugas Apotek',
      createdAt: daysAgoIso(1, 15, 20),
    },
  ];
}

function createInitialBeds(): InpatientBed[] {
  return [
    { id: 'bed-01', kodeKamar: 'IGD-OBS-1', namaKamar: 'Bed Observasi IGD 1', kelas: 'Observasi IGD', tarifPerHari: 120000, status: 'tersedia' },
    { id: 'bed-02', kodeKamar: 'MLT-101', namaKamar: 'Melati 101', kelas: 'Kelas 3', tarifPerHari: 175000, status: 'terisi', currentAdmissionId: 'adm-001' },
    { id: 'bed-03', kodeKamar: 'MLT-102', namaKamar: 'Melati 102', kelas: 'Kelas 3', tarifPerHari: 175000, status: 'tersedia' },
    { id: 'bed-04', kodeKamar: 'MWR-201', namaKamar: 'Mawar 201', kelas: 'Kelas 2', tarifPerHari: 275000, status: 'tersedia' },
    { id: 'bed-05', kodeKamar: 'MWR-202', namaKamar: 'Mawar 202', kelas: 'Kelas 1', tarifPerHari: 375000, status: 'tersedia' },
    { id: 'bed-06', kodeKamar: 'ANG-301', namaKamar: 'Anggrek VIP 301', kelas: 'VIP', tarifPerHari: 550000, status: 'tersedia' },
  ];
}

function createInitialAdmissions(): InpatientAdmission[] {
  return [
    {
      id: 'adm-001',
      noRegRanap: 'RI-2026-0001',
      patientId: 'pat-005',
      patientName: 'Ratna Dewi Kusuma',
      noRm: 'KW-2026-0005',
      bedId: 'bed-02',
      namaKamar: 'Melati 101',
      tarifPerHari: 175000,
      dokterDpjp: 'dr. Aditya Wijaya',
      diagnosisMasuk: 'I10 — Hipertensi Urgensi + Observasi Cephalgia',
      admittedAt: daysAgoIso(1, 14, 0),
      status: 'dirawat',
      cpptNotes: [
        {
          id: 'cppt-1',
          waktu: daysAgoIso(1, 14, 30),
          petugas: 'dr. Aditya Wijaya',
          peran: 'Dokter DPJP',
          soapS: 'Pasien mengeluh pusing berputar sejak pagi, mual ringan, nyeri dada (-), sesak (-).',
          soapO: 'CM, TD 170/100 mmHg, N 88 x/mnt, S 36.7°C, SpO2 98%. Jantung I-II reg, paru vesikuler.',
          soapA: 'Hipertensi Urgensi + Cephalgia',
          soapP: 'Tirah baring, pasang infus RL 20 tpm, Amlodipine 10 mg 1x1, Paracetamol 500 mg K/P, pantau TD/4 jam.',
          vitalsSummary: 'TD 170/100 mmHg · N 88 · S 36.7°C · SpO2 98%',
          catatan: 'Pasien masuk ruang rawat inap dengan keluhan pusing dan tekanan darah tinggi.',
          instruksi: 'Tirah baring, infus RL 20 tpm, Amlodipine 10 mg, pantau TD tiap 4 jam.',
        },
        {
          id: 'cppt-2',
          waktu: daysAgoIso(0, 7, 30),
          petugas: 'Ns. Rina Marlina',
          peran: 'Perawat Jaga',
          soapS: 'Keluhan pusing jauh berkurang, tidur semalam nyenyak, makan pagi habis 3/4 porsi.',
          soapO: 'TD 144/88 mmHg, N 80 x/mnt, S 36.6°C, SpO2 99%, infus RL menetes lancar 20 tpm.',
          soapA: 'Tekanan darah berangsur terkontrol, risiko jatuh menurun.',
          soapP: 'Lanjutkan terapi oral sesuai instruksi DPJP & pantau TTV per shift.',
          vitalsSummary: 'TD 144/88 mmHg · N 80 · S 36.6°C · SpO2 99%',
          catatan: 'Keluhan pusing jauh berkurang, tidur semalam nyenyak, makan pagi habis 3/4 porsi.',
          instruksi: 'Lanjutkan terapi oral sesuai instruksi DPJP.',
        },
      ],
      medicationSchedules: [
        {
          id: 'sched-1',
          namaObat: 'Amlodipine 10 mg',
          dosis: '10 mg (1 Tablet)',
          rute: 'Oral (PO)',
          frekuensiLabel: '1 x 1 (Pagi)',
          jamJadwal: ['07:00'],
          catatanInstruksi: 'Diminum sesudah sarapan pagi',
          aktif: true,
          dibuatOleh: 'dr. Aditya Wijaya',
          createdAt: daysAgoIso(1, 14, 30),
        },
        {
          id: 'sched-2',
          namaObat: 'Paracetamol 500 mg',
          dosis: '500 mg (1 Tablet)',
          rute: 'Oral (PO)',
          frekuensiLabel: '3 x 1 (Pagi-Siang-Malam)',
          jamJadwal: ['06:00', '14:00', '22:00'],
          catatanInstruksi: 'Bila nyeri kepala / pusing',
          aktif: true,
          dibuatOleh: 'dr. Aditya Wijaya',
          createdAt: daysAgoIso(1, 14, 30),
        },
        {
          id: 'sched-3',
          namaObat: 'Infus RL 500 ml',
          dosis: '20 tpm (Kolf pengganti)',
          rute: 'Intravena (IV)',
          frekuensiLabel: '2 x 1 (Per 12 Jam)',
          jamJadwal: ['08:00', '20:00'],
          catatanInstruksi: 'Cek lokasi tusukan & kelancaran tetesan',
          aktif: true,
          dibuatOleh: 'Ns. Rina Marlina',
          createdAt: daysAgoIso(1, 15, 0),
        },
      ],
      marLogs: [
        {
          id: 'mar-1',
          scheduleId: 'sched-1',
          waktuPemberian: daysAgoIso(0, 7, 0),
          jadwalSlot: 'Pagi (06-11)',
          namaObat: 'Amlodipine 10 mg',
          dosis: '10 mg (1 Tablet)',
          rute: 'Oral (PO)',
          pemberi: 'Ns. Rina Marlina',
          status: 'Diberikan',
          catatan: 'Diminum sesudah sarapan tanpa keluhan mual.',
        },
        {
          id: 'mar-2',
          scheduleId: 'sched-3',
          waktuPemberian: daysAgoIso(0, 8, 0),
          jadwalSlot: 'Pagi (06-11)',
          namaObat: 'Infus RL 500 ml',
          dosis: '20 tpm (Kolf ke-2)',
          rute: 'Intravena (IV)',
          pemberi: 'Ns. Rina Marlina',
          status: 'Diberikan',
          catatan: 'Plebitis (-), tetesan lancar.',
        },
      ],
      monitoringLogs: [
        {
          id: 'mon-4',
          waktu: daysAgoIso(0, 11, 30),
          petugas: 'Ns. Rina Marlina',
          tekananDarah: '136/84',
          nadi: 78,
          suhu: 36.6,
          spo2: 99,
          cairanInfus: 'RL 20 tpm',
          intakeMl: 600,
          outputUrineMl: 520,
          dietNutrisi: 'Diet Lunak Rendah Garam (<5g)',
          catatanKeperawatan: 'TD terus membaik, nyeri kepala hilang, istirahat nyaman.',
        },
        {
          id: 'mon-1',
          waktu: daysAgoIso(0, 7, 30),
          petugas: 'Ns. Rina Marlina',
          tekananDarah: '144/88',
          nadi: 80,
          suhu: 36.6,
          spo2: 99,
          cairanInfus: 'RL 20 tpm',
          intakeMl: 950,
          outputUrineMl: 800,
          dietNutrisi: 'Diet Lunak Rendah Garam (<5g)',
          catatanKeperawatan: 'Pasien kooperatif, BAK spontan lancar, mobilisasi ringan ke kamar mandi dibantu.',
        },
        {
          id: 'mon-2',
          waktu: daysAgoIso(1, 22, 0),
          petugas: 'Ns. Rina Marlina',
          tekananDarah: '154/92',
          nadi: 84,
          suhu: 36.8,
          spo2: 98,
          cairanInfus: 'RL 20 tpm',
          intakeMl: 500,
          outputUrineMl: 450,
          dietNutrisi: 'Diet Lunak Rendah Garam (<5g)',
          catatanKeperawatan: 'Pusing mulai berkurang, pasien dapat beristirahat tidur.',
        },
        {
          id: 'mon-3',
          waktu: daysAgoIso(1, 14, 30),
          petugas: 'dr. Aditya Wijaya',
          tekananDarah: '170/100',
          nadi: 88,
          suhu: 37.0,
          spo2: 98,
          cairanInfus: 'RL 20 tpm (Awal)',
          intakeMl: 400,
          outputUrineMl: 300,
          dietNutrisi: 'Diet Lunak Rendah Garam (<5g)',
          catatanKeperawatan: 'Observasi awal saat masuk ruang Melati 101 dengan cephalgia & hipertensi urgensi.',
        },
      ],
    },
  ];
}

function createInitialLabOrders(): LabOrder[] {
  return [
    {
      id: 'lab-001',
      noLab: 'LAB-2026-001',
      patientId: 'pat-003',
      patientName: 'Hendra Gunawan',
      noRm: 'KW-2026-0003',
      doctorName: 'dr. Aditya Wijaya',
      panelName: 'Gula Darah Sewaktu (GDS), Kolesterol Total, Asam Urat',
      totalHarga: 80000,
      status: 'selesai',
      results: [
        { parameter: 'Gula Darah Sewaktu (GDS)', hasil: '214', satuan: 'mg/dL', nilaiRujukan: '< 200', harga: 20000, flag: 'Tinggi' },
        { parameter: 'Kolesterol Total', hasil: '225', satuan: 'mg/dL', nilaiRujukan: '< 200', harga: 35000, flag: 'Tinggi' },
        { parameter: 'Asam Urat', hasil: '6.2', satuan: 'mg/dL', nilaiRujukan: '3.4 - 7.0', harga: 25000, flag: 'Normal' },
      ],
      notes: 'Disarankan evaluasi kepatuhan Metformin & diet rendah indeks glikemik.',
      orderedAt: daysAgoIso(4, 9, 45),
      completedAt: daysAgoIso(4, 10, 15),
    },
  ];
}

function createInitialInvoices(): BillingInvoice[] {
  return [
    {
      id: 'inv-bill-001',
      noKwitansi: 'KW-INV-2026-001',
      patientId: 'pat-001',
      patientName: 'Budi Santoso',
      noRm: 'KW-2026-0001',
      penjamin: 'Umum',
      items: [
        { id: 'bi-1', kategori: 'Konsultasi', deskripsi: 'Konsultasi Dokter Poli Umum', qty: 1, hargaSatuan: 50000, subtotal: 50000 },
        { id: 'bi-2', kategori: 'Obat', deskripsi: 'Amlodipine 5 mg (15 Tablet)', qty: 15, hargaSatuan: 1200, subtotal: 18000 },
        { id: 'bi-3', kategori: 'Obat', deskripsi: 'Paracetamol 500 mg (10 Tablet)', qty: 10, hargaSatuan: 500, subtotal: 5000 },
      ],
      diskon: 0,
      totalTagihan: 73000,
      metodeBayar: 'Tunai',
      status: 'lunas',
      createdAt: daysAgoIso(14, 10, 25),
      paidAt: daysAgoIso(14, 10, 30),
      cashierName: 'Petugas Kasir Klinik',
    },
  ];
}

function createInitialLetters(): MedicalLetter[] {
  return [
    {
      id: 'let-001',
      nomorSurat: '001/SKD-KW/XII/2026',
      jenis: 'keur',
      patientId: 'pat-002',
      patientName: 'Siti Aminah',
      noRm: 'KW-2026-0002',
      nik: '3201045508900002',
      birthDate: '1990-08-15',
      gender: 'P',
      address: 'Perum Wijaya Asri Blok C-12',
      doctorName: 'dr. Aditya Wijaya',
      sipNumber: 'SIP-440/182/2026',
      tanggalSurat: daysAgoIso(6, 11, 45).slice(0, 10),
      data: {
        keperluan: 'Melamar Pekerjaan',
        tinggiBadan: '158 cm',
        beratBadan: '54 kg',
        tekananDarah: '116/74 mmHg',
        golonganDarah: 'A',
        butaWarna: 'Tidak Buta Warna (Normal)',
        visus: 'OD 6/6 · OS 6/6',
        kesimpulan: 'Dinyatakan SEHAT JASMANI DAN ROHANI untuk keperluan tersebut di atas.',
      },
      createdAt: daysAgoIso(6, 11, 45),
    },
  ];
}

function createInitialScreenings(): ClinicalScreening[] {
  return [
    {
      id: 'scr-001',
      jenis: 'ptm',
      patientId: 'pat-003',
      patientName: 'Hendra Gunawan',
      noRm: 'KW-2026-0003',
      petugas: 'dr. Aditya Wijaya',
      tanggal: daysAgoIso(4, 9, 50).slice(0, 10),
      answers: {
        riwayatKeluargaDm: true,
        merokok: false,
        kurangAktivitas: true,
        lingkarPerutCm: 96,
        tekananDarah: '162/98',
      },
      skor: 70,
      kesimpulan: 'Faktor Risiko PTM Tinggi (Hipertensi + DM Tipe 2 + Lingkar Perut Berlebih)',
      tingkatRisiko: 'Tinggi',
      rekomendasi: 'Kontrol rutin tiap 2 minggu, edukasi diet DASH, dan cek lab metabolik berkala.',
      createdAt: daysAgoIso(4, 9, 50),
    },
  ];
}

function createInitialStaffMembers(): StaffMember[] {
  const now = new Date().toISOString();
  return [
    { id: 'stf-01', kodePegawai: 'MED-001', nama: 'dr. Aditya Wijaya', kategori: 'medis', profesi: 'Dokter Umum', sipOrStr: 'SIP-440/182/2026', noHp: '081211002201', jasaHarian: 250000, jasaPerTindakan: 15000, aktif: true, createdAt: now },
    { id: 'stf-02', kodePegawai: 'MED-002', nama: 'drg. Karina Putri', kategori: 'medis', profesi: 'Dokter Gigi', sipOrStr: 'SIP-440/219/2026', noHp: '081211002202', jasaHarian: 250000, jasaPerTindakan: 25000, aktif: true, createdAt: now },
    { id: 'stf-03', kodePegawai: 'MED-003', nama: 'Ns. Rina Marlina, S.Kep', kategori: 'medis', profesi: 'Perawat', sipOrStr: 'STR-12030218', noHp: '085611002203', jasaHarian: 120000, jasaPerTindakan: 5000, aktif: true, createdAt: now },
    { id: 'stf-04', kodePegawai: 'MED-004', nama: 'Bd. Dewi Lestari, A.Md.Keb', kategori: 'medis', profesi: 'Bidan', sipOrStr: 'STR-14020911', noHp: '085711002204', jasaHarian: 120000, jasaPerTindakan: 10000, aktif: true, createdAt: now },
    { id: 'stf-05', kodePegawai: 'NMD-001', nama: 'Bagus Pratama', kategori: 'non_medis', profesi: 'Petugas Loket / Rekam Medis', noHp: '081311003301', jasaHarian: 90000, jasaPerTindakan: 0, aktif: true, createdAt: now },
    { id: 'stf-06', kodePegawai: 'NMD-002', nama: 'Sari Wulandari', kategori: 'non_medis', profesi: 'Kasir / Administrasi', noHp: '081311003302', jasaHarian: 95000, jasaPerTindakan: 0, aktif: true, createdAt: now },
    { id: 'stf-07', kodePegawai: 'NMD-003', nama: 'Hadi Supriyanto', kategori: 'non_medis', profesi: 'Keamanan / Satpam', noHp: '081311003303', jasaHarian: 80000, jasaPerTindakan: 0, aktif: true, createdAt: now },
  ];
}

function createInitialStaffFeeLogs(): DailyStaffFeeEntry[] {
  const today = todayDateStr();
  return [
    {
      id: 'fee-001',
      tanggal: today,
      staffId: 'stf-01',
      nama: 'dr. Aditya Wijaya',
      kategori: 'medis',
      profesi: 'Dokter Umum',
      shift: 'Pagi',
      jasaHarian: 250000,
      jumlahPasien: 8,
      jasaPerTindakan: 15000,
      bonusLain: 0,
      totalJasa: 250000 + 8 * 15000,
      catatan: 'Poli Umum Shift Pagi',
      statusBayar: 'belum_dibayar',
      createdAt: daysAgoIso(0, 8, 30),
    },
    {
      id: 'fee-002',
      tanggal: today,
      staffId: 'stf-03',
      nama: 'Ns. Rina Marlina, S.Kep',
      kategori: 'medis',
      profesi: 'Perawat',
      shift: 'Pagi',
      jasaHarian: 120000,
      jumlahPasien: 8,
      jasaPerTindakan: 5000,
      bonusLain: 0,
      totalJasa: 120000 + 8 * 5000,
      catatan: 'Jaga Rawat Inap & Skrining Poli',
      statusBayar: 'belum_dibayar',
      createdAt: daysAgoIso(0, 8, 30),
    },
    {
      id: 'fee-003',
      tanggal: today,
      staffId: 'stf-05',
      nama: 'Bagus Pratama',
      kategori: 'non_medis',
      profesi: 'Petugas Loket / Rekam Medis',
      shift: 'Pagi',
      jasaHarian: 90000,
      jumlahPasien: 0,
      jasaPerTindakan: 0,
      bonusLain: 0,
      totalJasa: 90000,
      catatan: 'Loket Pendaftaran & Antrean',
      statusBayar: 'dibayar',
      paidAt: daysAgoIso(0, 13, 0),
      createdAt: daysAgoIso(0, 8, 0),
    },
  ];
}

function createInitialLabCatalog(): LabTestCatalogItem[] {
  return [
    { id: 'lc-01', kodeLab: 'HEM-01', namaPemeriksaan: 'Hemoglobin (Hb)', kategori: 'Hematologi', satuan: 'g/dL', nilaiRujukan: '12.0 - 16.0', defaultValue: '13.4', harga: 20000, aktif: true },
    { id: 'lc-02', kodeLab: 'HEM-02', namaPemeriksaan: 'Leukosit', kategori: 'Hematologi', satuan: '/uL', nilaiRujukan: '4.000 - 10.000', defaultValue: '7400', harga: 20000, aktif: true },
    { id: 'lc-03', kodeLab: 'HEM-03', namaPemeriksaan: 'Trombosit', kategori: 'Hematologi', satuan: '/uL', nilaiRujukan: '150.000 - 450.000', defaultValue: '240000', harga: 20000, aktif: true },
    { id: 'lc-04', kodeLab: 'HEM-04', namaPemeriksaan: 'Hematokrit', kategori: 'Hematologi', satuan: '%', nilaiRujukan: '37 - 48', defaultValue: '40', harga: 15000, aktif: true },
    { id: 'lc-05', kodeLab: 'HEM-05', namaPemeriksaan: 'Laju Endap Darah (LED)', kategori: 'Hematologi', satuan: 'mm/jam', nilaiRujukan: '< 20', defaultValue: '12', harga: 25000, aktif: true },
    { id: 'lc-06', kodeLab: 'HEM-06', namaPemeriksaan: 'Golongan Darah & Rhesus', kategori: 'Hematologi', satuan: '-', nilaiRujukan: 'A / B / AB / O', defaultValue: 'O (+)', harga: 20000, aktif: true },
    { id: 'lc-07', kodeLab: 'KIM-01', namaPemeriksaan: 'Gula Darah Sewaktu (GDS)', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '< 200', defaultValue: '112', harga: 20000, aktif: true },
    { id: 'lc-08', kodeLab: 'KIM-02', namaPemeriksaan: 'Gula Darah Puasa (GDP)', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '70 - 110', defaultValue: '96', harga: 25000, aktif: true },
    { id: 'lc-09', kodeLab: 'KIM-03', namaPemeriksaan: 'Gula Darah 2 Jam PP', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '< 140', defaultValue: '125', harga: 25000, aktif: true },
    { id: 'lc-10', kodeLab: 'KIM-04', namaPemeriksaan: 'Kolesterol Total', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '< 200', defaultValue: '180', harga: 35000, aktif: true },
    { id: 'lc-11', kodeLab: 'KIM-05', namaPemeriksaan: 'Trigliserida', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '< 150', defaultValue: '130', harga: 35000, aktif: true },
    { id: 'lc-12', kodeLab: 'KIM-06', namaPemeriksaan: 'Asam Urat', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '3.4 - 7.0', defaultValue: '5.5', harga: 25000, aktif: true },
    { id: 'lc-13', kodeLab: 'KIM-07', namaPemeriksaan: 'SGOT (AST)', kategori: 'Kimia Klinik', satuan: 'U/L', nilaiRujukan: '< 37', defaultValue: '24', harga: 35000, aktif: true },
    { id: 'lc-14', kodeLab: 'KIM-08', namaPemeriksaan: 'SGPT (ALT)', kategori: 'Kimia Klinik', satuan: 'U/L', nilaiRujukan: '< 41', defaultValue: '26', harga: 35000, aktif: true },
    { id: 'lc-15', kodeLab: 'KIM-09', namaPemeriksaan: 'Ureum', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '10 - 50', defaultValue: '28', harga: 35000, aktif: true },
    { id: 'lc-16', kodeLab: 'KIM-10', namaPemeriksaan: 'Kreatinin', kategori: 'Kimia Klinik', satuan: 'mg/dL', nilaiRujukan: '0.6 - 1.3', defaultValue: '0.9', harga: 35000, aktif: true },
    { id: 'lc-17', kodeLab: 'URN-01', namaPemeriksaan: 'Protein Urine', kategori: 'Urinalisis', satuan: '-', nilaiRujukan: 'Negatif', defaultValue: 'Negatif', harga: 15000, aktif: true },
    { id: 'lc-18', kodeLab: 'URN-02', namaPemeriksaan: 'Glukosa Urine', kategori: 'Urinalisis', satuan: '-', nilaiRujukan: 'Negatif', defaultValue: 'Negatif', harga: 15000, aktif: true },
    { id: 'lc-19', kodeLab: 'URN-03', namaPemeriksaan: 'pH & Berat Jenis Urine', kategori: 'Urinalisis', satuan: '-', nilaiRujukan: 'pH 4.5 - 8.0', defaultValue: '6.0 / 1.015', harga: 15000, aktif: true },
    { id: 'lc-20', kodeLab: 'IMN-01', namaPemeriksaan: 'HBsAg Rapid', kategori: 'Imunoserologi', satuan: '-', nilaiRujukan: 'Non-Reaktif', defaultValue: 'Non-Reaktif', harga: 45000, aktif: true },
    { id: 'lc-21', kodeLab: 'IMN-02', namaPemeriksaan: 'PP Test / Tes Kehamilan', kategori: 'Imunoserologi', satuan: '-', nilaiRujukan: 'Negatif', defaultValue: 'Negatif', harga: 20000, aktif: true },
    { id: 'lc-22', kodeLab: 'IMN-03', namaPemeriksaan: 'Widal Test (Typhoid)', kategori: 'Imunoserologi', satuan: '-', nilaiRujukan: 'Negatif / <1/80', defaultValue: 'Negatif', harga: 45000, aktif: true },
    { id: 'lc-23', kodeLab: 'IMN-04', namaPemeriksaan: 'NS1 Antigen Dengue', kategori: 'Imunoserologi', satuan: '-', nilaiRujukan: 'Non-Reaktif', defaultValue: 'Non-Reaktif', harga: 95000, aktif: true },
    { id: 'lc-24', kodeLab: 'MIK-01', namaPemeriksaan: 'Sputum BTA (TB Paru)', kategori: 'Mikrobiologi', satuan: '-', nilaiRujukan: 'Negatif', defaultValue: 'Negatif', harga: 35000, aktif: true },
  ];
}

function createInitialServiceTariffs(): ServiceTariffItem[] {
  return [
    { id: 'srv-01', kodeLayanan: 'KON-01', namaLayanan: 'Konsultasi Dokter Poli Umum', kategori: 'Konsultasi', harga: 50000, aktif: true },
    { id: 'srv-02', kodeLayanan: 'KON-02', namaLayanan: 'Konsultasi & Pemeriksaan Poli Gigi', kategori: 'Konsultasi', harga: 75000, aktif: true },
    { id: 'srv-03', kodeLayanan: 'KON-03', namaLayanan: 'Konsultasi Poli KIA & Kebidanan', kategori: 'Konsultasi', harga: 50000, aktif: true },
    { id: 'srv-04', kodeLayanan: 'TND-01', namaLayanan: 'Tindakan Nebulizer / Uap', kategori: 'Tindakan', harga: 60000, aktif: true },
    { id: 'srv-05', kodeLayanan: 'TND-02', namaLayanan: 'Perawatan & Jahit Luka Ringan', kategori: 'Tindakan', harga: 75000, aktif: true },
    { id: 'srv-06', kodeLayanan: 'TND-03', namaLayanan: 'Pemasangan Infus Dewasa/Anak', kategori: 'Tindakan', harga: 65000, aktif: true },
    { id: 'srv-07', kodeLayanan: 'TND-04', namaLayanan: 'Injeksi Intramuskular / Intravena', kategori: 'Tindakan', harga: 30000, aktif: true },
    { id: 'srv-08', kodeLayanan: 'SRT-01', namaLayanan: 'Surat Keterangan Sehat (KEUR)', kategori: 'Surat Medis', harga: 25000, aktif: true },
    { id: 'srv-09', kodeLayanan: 'SRT-02', namaLayanan: 'Pemeriksaan & Surat CATIN', kategori: 'Surat Medis', harga: 35000, aktif: true },
    { id: 'srv-10', kodeLayanan: 'SRT-03', namaLayanan: 'Surat Keterangan Sakit', kategori: 'Surat Medis', harga: 15000, aktif: true },
    { id: 'srv-11', kodeLayanan: 'ADM-01', namaLayanan: 'Biaya Administrasi & Rekam Medis', kategori: 'Administrasi', harga: 10000, aktif: true },
  ];
}

function createInitialAttendanceLogs(): AttendanceRecord[] {
  const today = todayDateStr();
  return [
    {
      id: 'att-001',
      tanggal: today,
      staffId: 'stf-01',
      nama: 'dr. Aditya Wijaya',
      kategori: 'medis',
      profesi: 'Dokter Umum',
      shift: 'Pagi',
      jamMasuk: '07:52',
      status: 'hadir',
      keterangan: 'Shift pagi Poli Umum',
      syncedToFee: true,
      createdAt: daysAgoIso(0, 7, 52),
    },
    {
      id: 'att-002',
      tanggal: today,
      staffId: 'stf-03',
      nama: 'Ns. Rina Marlina, S.Kep',
      kategori: 'medis',
      profesi: 'Perawat',
      shift: 'Pagi',
      jamMasuk: '07:45',
      status: 'hadir',
      keterangan: 'Jaga ruang rawat inap & skrining',
      syncedToFee: true,
      createdAt: daysAgoIso(0, 7, 45),
    },
    {
      id: 'att-003',
      tanggal: today,
      staffId: 'stf-05',
      nama: 'Bagus Pratama',
      kategori: 'non_medis',
      profesi: 'Petugas Loket / Rekam Medis',
      shift: 'Pagi',
      jamMasuk: '07:40',
      jamPulang: '14:05',
      status: 'hadir',
      keterangan: 'Loket pendaftaran',
      syncedToFee: true,
      createdAt: daysAgoIso(0, 7, 40),
    },
  ];
}

function createInitialAccountingEntries(): AccountingEntry[] {
  const today = todayDateStr();
  const yesterday = daysAgoIso(1, 16, 0).slice(0, 10);
  return [
    {
      id: 'acc-ent-001',
      tanggal: daysAgoIso(14, 10, 30).slice(0, 10),
      tipe: 'pemasukan',
      kategori: 'Layanan Klinik',
      deskripsi: 'Kwitansi KW-INV-2026-001 — Budi Santoso (Tunai)',
      referensiId: 'inv-bill-001',
      nominal: 73000,
      metode: 'Tunai',
      petugas: 'Petugas Kasir Klinik',
      createdAt: daysAgoIso(14, 10, 30),
    },
    {
      id: 'acc-ent-002',
      tanggal: yesterday,
      tipe: 'pengeluaran',
      kategori: 'Pembelian Obat & Alkes',
      deskripsi: 'Restock obat harian apotek & BHP (Paracetamol, Amoxicillin, Infus RL)',
      nominal: 650000,
      metode: 'Transfer Bank',
      petugas: 'Administrator Klinik',
      createdAt: daysAgoIso(1, 15, 0),
    },
    {
      id: 'acc-ent-003',
      tanggal: today,
      tipe: 'pengeluaran',
      kategori: 'Gaji & Jasa Karyawan',
      deskripsi: 'Jasa Harian Bagus Pratama (Petugas Loket / Rekam Medis)',
      referensiId: 'fee-003',
      nominal: 90000,
      metode: 'Tunai',
      petugas: 'Kasir Klinik',
      createdAt: daysAgoIso(0, 13, 5),
    },
    {
      id: 'acc-ent-004',
      tanggal: yesterday,
      tipe: 'pengeluaran',
      kategori: 'Operasional & Utilitas',
      deskripsi: 'Tagihan listrik, internet fiber multi-PC & air PDAM klinik',
      nominal: 420000,
      metode: 'Transfer Bank',
      petugas: 'Administrator Klinik',
      createdAt: daysAgoIso(1, 11, 20),
    },
  ];
}

function createInitialTaxSettings(): TaxSettings {
  return {
    npwpKlinik: '01.234.567.8-403.000',
    namaWajibPajak: 'Klinik Pratama Wijaya Cinangga',
    pphFinalPersen: 0.5,
    pph21Persen: 2.5,
    ppnPersen: 0,
    updatedAt: new Date().toISOString(),
  };
}

let cachedDb: ClinicDatabase | null = null;

export function loadDatabase(): ClinicDatabase {
  ensureDataDirs();
  if (cachedDb) {
    return cachedDb;
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialSeedDatabase();
    saveDatabase(initial);
    cachedDb = initial;
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw) as ClinicDatabase;
  let dirty = false;

  // Merge missing modules cleanly so upgrades preserve existing clinic data
  const existingIds = new Set((parsed.modules || []).map((m) => m.id));
  if (!parsed.modules || parsed.modules.length === 0) {
    parsed.modules = DEFAULT_CLINIC_MODULES;
    dirty = true;
  } else {
    for (const defMod of DEFAULT_CLINIC_MODULES) {
      if (!existingIds.has(defMod.id)) {
        parsed.modules.push(defMod);
        dirty = true;
      } else if (defMod.enabled) {
        const match = parsed.modules.find((m) => m.id === defMod.id);
        if (match && !match.enabled) {
          match.enabled = true;
          dirty = true;
        }
      }
    }
  }
  if (!parsed.inventory) { parsed.inventory = createInitialInventory(); dirty = true; }
  if (!parsed.directSales) { parsed.directSales = createInitialDirectSales(); dirty = true; }
  if (!parsed.labOrders) { parsed.labOrders = createInitialLabOrders(); dirty = true; }
  if (!parsed.invoices) { parsed.invoices = createInitialInvoices(); dirty = true; }
  if (!parsed.beds) { parsed.beds = createInitialBeds(); dirty = true; }
  if (!parsed.admissions) { parsed.admissions = createInitialAdmissions(); dirty = true; }
  if (!parsed.letters) { parsed.letters = createInitialLetters(); dirty = true; }
  if (!parsed.screenings) { parsed.screenings = createInitialScreenings(); dirty = true; }
  if (!parsed.staffMembers) { parsed.staffMembers = createInitialStaffMembers(); dirty = true; }
  if (!parsed.staffFeeLogs) { parsed.staffFeeLogs = createInitialStaffFeeLogs(); dirty = true; }
  if (!parsed.labCatalog) { parsed.labCatalog = createInitialLabCatalog(); dirty = true; }
  if (!parsed.serviceTariffs) { parsed.serviceTariffs = createInitialServiceTariffs(); dirty = true; }
  if (!parsed.attendanceLogs) { parsed.attendanceLogs = createInitialAttendanceLogs(); dirty = true; }
  if (!parsed.accountingEntries) { parsed.accountingEntries = createInitialAccountingEntries(); dirty = true; }
  if (!parsed.taxSettings) { parsed.taxSettings = createInitialTaxSettings(); dirty = true; }
  if (!parsed.clinicDocuments) { parsed.clinicDocuments = []; dirty = true; }
  if (parsed.settings.whatsappNumber === undefined) {
    parsed.settings.whatsappNumber = '6281294810293';
    parsed.settings.whatsappGatewayEnabled = true;
    dirty = true;
  }
  if (parsed.settings.publicServerUrl === undefined) {
    parsed.settings.publicServerUrl = process.env.APP_URL || '';
    dirty = true;
  }

  // Schema v5 feature flags, UI preferences, BMHP items, >=5 visits for pat-001, and inpatient TTV + schedules
  if (!parsed.settings.featureFlags) {
    parsed.settings.featureFlags = defaultFeatureFlags();
    dirty = true;
  } else {
    parsed.settings.featureFlags = { ...defaultFeatureFlags(), ...parsed.settings.featureFlags };
  }
  if (!parsed.settings.uiPreferences) {
    parsed.settings.uiPreferences = defaultUiPreferences();
    dirty = true;
  } else {
    parsed.settings.uiPreferences = { ...defaultUiPreferences(), ...parsed.settings.uiPreferences };
  }

  const seedInv = createInitialInventory();
  const invIds = new Set(parsed.inventory.map((i) => i.id));
  for (const item of seedInv) {
    if (!invIds.has(item.id)) {
      parsed.inventory.push(item);
      dirty = true;
    }
  }
  for (const inv of parsed.inventory) {
    if (!inv.jenisItem) {
      inv.jenisItem = inv.kodeObat.startsWith('BMHP') || inv.kategori.includes('BMHP') ? 'bmhp' : 'obat';
      dirty = true;
    }
  }

  if ((parsed.schemaVersion || 0) < 5) {
    const seedRecs = createInitialSeedDatabase().records;
    const recIds = new Set(parsed.records.map((r) => r.id));
    for (const sr of seedRecs) {
      if (sr.patientId === 'pat-001' && !recIds.has(sr.id)) {
        parsed.records.push(sr);
        dirty = true;
      }
    }
    const seedAdm = createInitialAdmissions()[0];
    const existingAdm1 = parsed.admissions.find((a) => a.id === 'adm-001');
    if (existingAdm1) {
      if (!existingAdm1.medicationSchedules || existingAdm1.medicationSchedules.length === 0) {
        existingAdm1.medicationSchedules = seedAdm.medicationSchedules;
        dirty = true;
      }
      if ((existingAdm1.monitoringLogs || []).length <= 1) {
        const existingMonIds = new Set((existingAdm1.monitoringLogs || []).map((m) => m.id));
        for (const sm of seedAdm.monitoringLogs) {
          if (!existingMonIds.has(sm.id)) {
            existingAdm1.monitoringLogs.push(sm);
            dirty = true;
          }
        }
      }
    }
    parsed.schemaVersion = 5;
    dirty = true;
  }

  for (const adm of parsed.admissions) {
    if (!adm.marLogs) { adm.marLogs = []; dirty = true; }
    if (!adm.monitoringLogs) { adm.monitoringLogs = []; dirty = true; }
    if (!adm.medicationSchedules) { adm.medicationSchedules = []; dirty = true; }
  }
  for (const lab of parsed.labOrders) {
    if (typeof lab.totalHarga !== 'number') {
      lab.totalHarga = lab.results.reduce((s, r) => s + (r.harga || 25000), 0) || 65000;
      dirty = true;
    }
  }

  if (dirty) {
    saveDatabase(parsed);
  }
  cachedDb = parsed;
  return cachedDb;
}

export function saveDatabase(db: ClinicDatabase): void {
  ensureDataDirs();
  cachedDb = db;
  const serialized = JSON.stringify(db);
  const tmpPath = `${DB_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, DB_FILE);
  } catch {
    // Windows Defender / indexer can briefly lock DB_FILE during rename
    try {
      fs.writeFileSync(DB_FILE, serialized, 'utf8');
    } finally {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore temp cleanup failure
      }
    }
  }
}

export function maskSecret(secret: string): string {
  if (!secret || secret.trim().length === 0) {
    return '';
  }
  if (secret.length <= 4) {
    return '••••';
  }
  return `••••••••••••${secret.slice(-4)}`;
}

export function getPublicSettings(db: ClinicDatabase): ClinicSettings {
  const effectiveSecret = process.env.SATUSEHAT_CLIENT_SECRET || db.settings.satusehatClientSecret;
  const effectiveClientId = process.env.SATUSEHAT_CLIENT_ID || db.settings.satusehatClientId;
  return {
    clinicName: db.settings.clinicName,
    clinicAddress: db.settings.clinicAddress,
    city: db.settings.city,
    phone: db.settings.phone,
    email: db.settings.email,
    kodeFaskes: db.settings.kodeFaskes,
    clinicLogoDataUrl: db.settings.clinicLogoDataUrl || '',
    satusehatOrgId: db.settings.satusehatOrgId,
    satusehatEnv: db.settings.satusehatEnv,
    satusehatClientId: effectiveClientId,
    hasSatusehatSecret: Boolean(effectiveSecret && effectiveSecret.trim().length > 0),
    satusehatSecretMasked: maskSecret(effectiveSecret),
    whatsappNumber: db.settings.whatsappNumber || '',
    whatsappGatewayEnabled: db.settings.whatsappGatewayEnabled ?? true,
    publicServerUrl: db.settings.publicServerUrl || process.env.APP_URL || '',
    autoBackupEnabled: db.settings.autoBackupEnabled,
    backupIntervalHours: db.settings.backupIntervalHours,
    updateRepoUrl: db.settings.updateRepoUrl || '',
    lastUpdateCheckedAt: db.settings.lastUpdateCheckedAt,
    activeTheme: db.settings.activeTheme,
    glassOpacity: db.settings.glassOpacity,
    enabledModules: db.settings.enabledModules,
    featureFlags: { ...defaultFeatureFlags(), ...(db.settings.featureFlags || {}) },
    uiPreferences: { ...defaultUiPreferences(), ...(db.settings.uiPreferences || {}) },
    updatedAt: db.settings.updatedAt,
  };
}

export function sanitizeAccount(acc: StoredAccount): ClinicAccount {
  return {
    id: acc.id,
    username: acc.username,
    fullName: acc.fullName,
    role: acc.role,
    accountType: acc.accountType,
    poli: acc.poli,
    sipNumber: acc.sipNumber,
    photoDataUrl: acc.photoDataUrl,
    active: acc.active,
    createdAt: acc.createdAt,
    lastActiveAt: acc.lastActiveAt,
  };
}

export function createAccountRecord(params: {
  username: string;
  password: string;
  fullName: string;
  role: UserRole;
  accountType: AccountType;
  poli: string;
  sipNumber?: string;
  photoDataUrl?: string;
}): StoredAccount {
  const { hash, salt } = hashPassword(params.password);
  return {
    id: `acc-${crypto.randomUUID().slice(0, 8)}`,
    username: params.username.trim().toLowerCase(),
    fullName: params.fullName.trim(),
    role: params.role,
    accountType: params.accountType,
    poli: params.poli,
    sipNumber: params.sipNumber?.trim() || undefined,
    photoDataUrl: params.photoDataUrl,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };
}

export function createBackupSnapshot(db: ClinicDatabase, createdBy: string): BackupSnapshot {
  ensureDataDirs();
  const payload = {
    backupFormat: 'klinik-wijaya-rm-v1',
    exportedAt: new Date().toISOString(),
    exportedBy: createdBy,
    clinicIdentity: {
      clinicName: db.settings.clinicName,
      clinicAddress: db.settings.clinicAddress,
      city: db.settings.city,
      phone: db.settings.phone,
      email: db.settings.email,
      kodeFaskes: db.settings.kodeFaskes,
      satusehatOrgId: db.settings.satusehatOrgId,
    },
    patients: db.patients,
    records: db.records,
    queue: db.queue,
    inventory: db.inventory,
    directSales: db.directSales,
    labOrders: db.labOrders,
    invoices: db.invoices,
    beds: db.beds,
    admissions: db.admissions,
    letters: db.letters,
    screenings: db.screenings,
    staffMembers: db.staffMembers,
    staffFeeLogs: db.staffFeeLogs,
    labCatalog: db.labCatalog,
    serviceTariffs: db.serviceTariffs,
    attendanceLogs: db.attendanceLogs,
    accountingEntries: db.accountingEntries,
    taxSettings: db.taxSettings,
    clinicDocuments: db.clinicDocuments,
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const checksum = crypto.createHash('sha256').update(jsonStr).digest('hex');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `bkp-${crypto.randomUUID().slice(0, 8)}`;
  const filename = `klinik-wijaya-rm-${stamp}.kwbackup.json`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  fs.writeFileSync(targetPath, jsonStr, 'utf8');

  const snapshot: BackupSnapshot = {
    id,
    filename,
    createdAt: payload.exportedAt,
    createdBy,
    recordCount: db.records.length,
    patientCount: db.patients.length,
    checksumSha256: checksum,
    sizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
  };

  db.backups = [snapshot, ...db.backups].slice(0, 30);
  saveDatabase(db);
  return snapshot;
}

export function computeAnalytics(db: ClinicDatabase): ClinicAnalytics {
  const today = todayDateStr();
  const activeQueueEntries = db.queue.filter(
    (q) => q.status !== 'selesai' && q.status !== 'batal'
  );
  const visitsTodayRecords = db.records.filter((r) => r.visitDate.slice(0, 10) === today);
  const visitsToday = Math.max(visitsTodayRecords.length, db.queue.filter((q) => q.scheduledDate === today && q.status === 'selesai').length);

  const onlineCount = db.queue.filter((q) => q.source === 'online').length;
  const onlineRatioPercent = db.queue.length > 0 ? Math.round((onlineCount / db.queue.length) * 100) : 0;

  const syncedCount = db.records.filter((r) => r.satusehatStatus === 'terkirim').length;
  const satusehatSyncedPercent = db.records.length > 0 ? Math.round((syncedCount / db.records.length) * 100) : 0;

  // Daily 7-day trend
  const dailyTrend: ClinicAnalytics['dailyTrend'] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const isoDate = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
    const dayRecords = db.records.filter((r) => r.visitDate.slice(0, 10) === isoDate);
    const dayQueue = db.queue.filter((q) => q.scheduledDate === isoDate);
    const online = dayQueue.filter((q) => q.source === 'online').length;
    const walkIn = Math.max(dayRecords.length, dayQueue.filter((q) => q.source === 'walk-in').length);
    dailyTrend.push({
      date: isoDate,
      label,
      online,
      walkIn,
      total: online + walkIn,
    });
  }

  // Top ICD-10 diagnoses
  const diagMap = new Map<string, { code: string; name: string; count: number }>();
  for (const r of db.records) {
    if (!r.icd10Code) continue;
    const existing = diagMap.get(r.icd10Code);
    if (existing) {
      existing.count += 1;
    } else {
      diagMap.set(r.icd10Code, { code: r.icd10Code, name: r.icd10Name || r.icd10Code, count: 1 });
    }
  }
  const topDiagnoses = Array.from(diagMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Age distribution
  const brackets = [
    { label: '0-12 thn (Anak)', min: 0, max: 12, count: 0 },
    { label: '13-25 thn (Remaja)', min: 13, max: 25, count: 0 },
    { label: '26-45 thn (Dewasa)', min: 26, max: 45, count: 0 },
    { label: '46-60 thn (Pra-Lansia)', min: 46, max: 60, count: 0 },
    { label: '>60 thn (Lansia)', min: 61, max: 150, count: 0 },
  ];
  const nowYear = new Date().getFullYear();
  for (const p of db.patients) {
    const birthYear = Number(p.birthDate?.slice(0, 4)) || nowYear - 30;
    const age = Math.max(0, nowYear - birthYear);
    const bucket = brackets.find((b) => age >= b.min && age <= b.max);
    if (bucket) bucket.count += 1;
  }

  // Clinical Decision Alerts from real latest patient vitals
  const patientMap = new Map(db.patients.map((p) => [p.id, p]));
  const latestByPatient = new Map<string, MedicalRecord>();
  const sortedRecords = [...db.records].sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  for (const rec of sortedRecords) {
    if (!latestByPatient.has(rec.patientId)) {
      latestByPatient.set(rec.patientId, rec);
    }
  }

  const clinicalAlerts: ClinicAnalytics['clinicalAlerts'] = [];
  for (const [patientId, rec] of latestByPatient.entries()) {
    const p = patientMap.get(patientId);
    if (!p) continue;
    const { systolic, diastolic, temperature, weightKg, heightCm } = rec.vitals;
    if (systolic >= 160 || diastolic >= 100) {
      clinicalAlerts.push({
        id: `alert-bp-${rec.id}`,
        patientId: p.id,
        patientName: p.fullName,
        noRm: p.noRm,
        severity: 'kritis',
        title: 'Hipertensi Derajat 2 Terdeteksi',
        detail: `Tekanan darah terakhir ${systolic}/${diastolic} mmHg (${rec.icd10Code}). Pertimbangkan evaluasi dosis antihipertensi.`,
        metricLabel: `${systolic}/${diastolic} mmHg`,
        recordedAt: rec.visitDate,
      });
    } else if (systolic >= 140 || diastolic >= 90) {
      clinicalAlerts.push({
        id: `alert-bp-${rec.id}`,
        patientId: p.id,
        patientName: p.fullName,
        noRm: p.noRm,
        severity: 'perhatian',
        title: 'Tekanan Darah Di Atas Target',
        detail: `TD tercatat ${systolic}/${diastolic} mmHg. Pantau kepatuhan terapi dan diet rendah natrium.`,
        metricLabel: `${systolic}/${diastolic} mmHg`,
        recordedAt: rec.visitDate,
      });
    }

    if (temperature >= 38.0) {
      clinicalAlerts.push({
        id: `alert-temp-${rec.id}`,
        patientId: p.id,
        patientName: p.fullName,
        noRm: p.noRm,
        severity: temperature >= 39 ? 'kritis' : 'perhatian',
        title: 'Febris / Demam Akut',
        detail: `Suhu tubuh ${temperature.toFixed(1)}°C pada kunjungan terakhir. Evaluasi bila berlanjut >72 jam.`,
        metricLabel: `${temperature.toFixed(1)} °C`,
        recordedAt: rec.visitDate,
      });
    }

    if (heightCm > 0 && weightKg > 0) {
      const bmi = weightKg / ((heightCm / 100) * (heightCm / 100));
      if (bmi >= 30) {
        clinicalAlerts.push({
          id: `alert-bmi-${rec.id}`,
          patientId: p.id,
          patientName: p.fullName,
          noRm: p.noRm,
          severity: 'info',
          title: 'Indeks Massa Tubuh Obesitas',
          detail: `IMT ${bmi.toFixed(1)} kg/m². Disarankan konseling metabolik & skrining gula darah.`,
          metricLabel: `IMT ${bmi.toFixed(1)}`,
          recordedAt: rec.visitDate,
        });
      }
    }
  }

  const highRiskPatientIds = new Set(
    clinicalAlerts.filter((a) => a.severity === 'kritis' || a.severity === 'perhatian').map((a) => a.patientId)
  );

  return {
    summary: {
      visitsToday,
      activeQueue: activeQueueEntries.length,
      onlineRatioPercent,
      satusehatSyncedPercent,
      highRiskCount: highRiskPatientIds.size,
    },
    dailyTrend,
    topDiagnoses,
    ageDistribution: brackets.map((b) => ({ bracket: b.label, count: b.count })),
    clinicalAlerts: clinicalAlerts.slice(0, 8),
  };
}
