import type { ClinicFontId, ClinicModule, ThemeId } from '../types/clinic.ts';

export const CLINIC_POLIS = ['Poli Umum', 'Poli Gigi', 'Poli KIA & Anak'] as const;

export interface Icd10Option {
  code: string;
  name: string;
  category: string;
}

export const COMMON_ICD10: Icd10Option[] = [
  { code: 'J06.9', name: 'Infeksi Saluran Pernapasan Akut (ISPA)', category: 'Respirasi' },
  { code: 'I10', name: 'Hipertensi Esensial (Primer)', category: 'Kardiovaskular' },
  { code: 'E11.9', name: 'Diabetes Melitus Tipe 2 Tanpa Komplikasi', category: 'Metabolik' },
  { code: 'K29.7', name: 'Gastritis / Dispepsia Fungsional', category: 'Gastrointestinal' },
  { code: 'A09', name: 'Diare dan Gastroenteritis Akut', category: 'Gastrointestinal' },
  { code: 'R50.9', name: 'Demam Tidak Spesifik (Observasi Febris)', category: 'Umum' },
  { code: 'M54.5', name: 'Nyeri Punggung Bawah (Low Back Pain)', category: 'Muskuloskeletal' },
  { code: 'J02.9', name: 'Faringitis Akut', category: 'Respirasi' },
  { code: 'L20.9', name: 'Dermatitis Atopik / Alergi Kulit', category: 'Dermatologi' },
  { code: 'G44.2', name: 'Tension-Type Headache (Cephalgia)', category: 'Neurologi' },
  { code: 'K02.9', name: 'Karies Gigi Tidak Spesifik', category: 'Gigi & Mulut' },
  { code: 'K04.0', name: 'Pulpitis Akut', category: 'Gigi & Mulut' },
  { code: 'Z34.9', name: 'Pengawasan Kehamilan Normal (ANC)', category: 'KIA' },
  { code: 'A15.0', name: 'Tuberkulosis Paru Terkonfirmasi', category: 'Infeksi' },
  { code: 'A91', name: 'Demam Berdarah Dengue (DBD)', category: 'Infeksi' },
];

export interface DrugFormularyItem {
  drugName: string;
  defaultDosage: string;
  defaultUnit: string;
  defaultInstructions: string;
}

export const CLINIC_FORMULARY: DrugFormularyItem[] = [
  {
    drugName: 'Paracetamol 500 mg',
    defaultDosage: '500 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '3 x 1 sesudah makan (bila demam/nyeri)',
  },
  {
    drugName: 'Amlodipine 5 mg',
    defaultDosage: '5 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '1 x 1 pagi hari sesudah makan',
  },
  {
    drugName: 'Amlodipine 10 mg',
    defaultDosage: '10 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '1 x 1 pagi hari sesudah makan',
  },
  {
    drugName: 'Candesartan 8 mg',
    defaultDosage: '8 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '1 x 1 pagi hari',
  },
  {
    drugName: 'Metformin 500 mg',
    defaultDosage: '500 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '2 x 1 bersama makan pagi & malam',
  },
  {
    drugName: 'Omeprazole 20 mg',
    defaultDosage: '20 mg',
    defaultUnit: 'Kapsul',
    defaultInstructions: '2 x 1 30 menit sebelum makan',
  },
  {
    drugName: 'Antasida Doen',
    defaultDosage: '200 mg',
    defaultUnit: 'Tablet Kunyah',
    defaultInstructions: '3 x 1 dikunyah sebelum makan',
  },
  {
    drugName: 'Amoxicillin 500 mg',
    defaultDosage: '500 mg',
    defaultUnit: 'Kaplet',
    defaultInstructions: '3 x 1 sesudah makan (habiskan)',
  },
  {
    drugName: 'Cefixime 100 mg',
    defaultDosage: '100 mg',
    defaultUnit: 'Kapsul',
    defaultInstructions: '2 x 1 sesudah makan',
  },
  {
    drugName: 'Cetirizine 10 mg',
    defaultDosage: '10 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '1 x 1 malam hari sebelum tidur',
  },
  {
    drugName: 'Ambroxol 30 mg',
    defaultDosage: '30 mg',
    defaultUnit: 'Tablet',
    defaultInstructions: '3 x 1 sesudah makan',
  },
  {
    drugName: 'Vitamin B Complex',
    defaultDosage: '1 tab',
    defaultUnit: 'Tablet',
    defaultInstructions: '1 x 1 pagi hari sesudah makan',
  },
  {
    drugName: 'Oralit Sachet',
    defaultDosage: '200 ml',
    defaultUnit: 'Sachet',
    defaultInstructions: 'Larutkan 1 sachet tiap BAB cair',
  },
];

export interface ClinicalQuickTemplate {
  id: string;
  label: string;
  subjective: string;
  objective: string;
  icd10Code: string;
  icd10Name: string;
  planNote: string;
}

export const CLINICAL_TEMPLATES: ClinicalQuickTemplate[] = [
  {
    id: 'ispa',
    label: 'ISPA Ringan',
    subjective: 'Batuk berdahak, pilek sejak 2 hari, tenggorokan terasa gatal, demam ringan.',
    objective: 'Keadaan umum baik, faring hiperemis ringan, rhonki (-), wheezing (-).',
    icd10Code: 'J06.9',
    icd10Name: 'Infeksi Saluran Pernapasan Akut (ISPA)',
    planNote: 'Perbanyak minum air hangat, istirahat cukup, kontrol bila demam >3 hari.',
  },
  {
    id: 'hipertensi',
    label: 'Kontrol Hipertensi',
    subjective: 'Kontrol rutin tekanan darah, kadang terasa pegal di tengkuk saat kurang tidur.',
    objective: 'Kesadaran compos mentis, bunyi jantung I-II reguler, murmur (-), edema ekstremitas (-).',
    icd10Code: 'I10',
    icd10Name: 'Hipertensi Esensial (Primer)',
    planNote: 'Diet rendah garam (<5g/hari), rutin minum obat pagi, kontrol ulang 14 hari.',
  },
  {
    id: 'gastritis',
    label: 'Gastritis / Maag',
    subjective: 'Nyeri ulu hati perih, mual setelah telat makan, perut terasa kembung.',
    objective: 'Nyeri tekan epigastrium (+), bising usus normal, turgor kulit baik.',
    icd10Code: 'K29.7',
    icd10Name: 'Gastritis / Dispepsia Fungsional',
    planNote: 'Makan porsi kecil tapi sering, hindari kopi, pedas, dan asam sementara.',
  },
  {
    id: 'dm2',
    label: 'Kontrol Diabetes',
    subjective: 'Kontrol rutin gula darah, kepatuhan minum obat baik, tidak ada keluhan kesemutan berat.',
    objective: 'Keadaan umum baik, ekstremitas hangat, tidak ada ulkus kaki.',
    icd10Code: 'E11.9',
    icd10Name: 'Diabetes Melitus Tipe 2 Tanpa Komplikasi',
    planNote: 'Lanjutkan terapi oral, kurangi karbohidrat sederhana, cek GDP bulan depan.',
  },
];

export const STAFF_MEDIS_PROFESSIONS = [
  'Dokter Umum',
  'Dokter Gigi',
  'Perawat',
  'Bidan',
  'Apoteker / Asisten Apoteker',
  'Analis Laboratorium',
] as const;

export const STAFF_NON_MEDIS_PROFESSIONS = [
  'Petugas Loket / Rekam Medis',
  'Kasir / Administrasi',
  'Keamanan / Satpam',
  'Petugas Kebersihan / CS',
  'Sopir Ambulans / Kurir',
] as const;

export const COMMON_KEUR_PURPOSES = [
  'Melamar Pekerjaan',
  'Melanjutkan Pendidikan / Kuliah',
  'Pembuatan / Perpanjangan SIM',
  'Persyaratan CPNS / PPPK / TNI / Polri',
  'Persyaratan Keberangkatan / Perjalanan',
] as const;

export const COMMON_REFERRAL_HOSPITALS = [
  'RSUD Cibinong',
  'RSUD Kota Bogor',
  'RS PMI Bogor',
  'RS Sentra Medika Cibinong',
  'RS EMC Sentul',
  'RS Hermina Bogor',
] as const;

export interface LabPanelTemplate {
  id: string;
  name: string;
  price: number;
  rows: Array<{
    parameter: string;
    satuan: string;
    nilaiRujukan: string;
    defaultValue: string;
  }>;
}

export const LAB_PANEL_TEMPLATES: LabPanelTemplate[] = [
  {
    id: 'darah-rutin',
    name: 'Darah Rutin (Hematologi)',
    price: 65000,
    rows: [
      { parameter: 'Hemoglobin (Hb)', satuan: 'g/dL', nilaiRujukan: '12.0 - 16.0', defaultValue: '13.5' },
      { parameter: 'Leukosit', satuan: '/uL', nilaiRujukan: '4.000 - 10.000', defaultValue: '7200' },
      { parameter: 'Trombosit', satuan: '/uL', nilaiRujukan: '150.000 - 450.000', defaultValue: '245000' },
      { parameter: 'Hematokrit', satuan: '%', nilaiRujukan: '37 - 48', defaultValue: '41' },
    ],
  },
  {
    id: 'metabolik',
    name: 'Metabolik (GDS, Kolesterol, Asam Urat)',
    price: 85000,
    rows: [
      { parameter: 'Gula Darah Sewaktu (GDS)', satuan: 'mg/dL', nilaiRujukan: '< 200', defaultValue: '118' },
      { parameter: 'Kolesterol Total', satuan: 'mg/dL', nilaiRujukan: '< 200', defaultValue: '185' },
      { parameter: 'Asam Urat', satuan: 'mg/dL', nilaiRujukan: '3.4 - 7.0', defaultValue: '5.4' },
    ],
  },
];

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  glassRgb: string;
  accentHex: string;
  previewSwatches: [string, string, string];
}

export const VISTA_THEMES: ThemeMeta[] = [
  {
    id: 'aero-aurora',
    name: 'Teal Klinis (Utama)',
    subtitle: 'Segar, terang, dan modern dengan gradasi teal–biru laut',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#0d9488',
    previewSwatches: ['#0f766e', '#0284c7', '#f1f5f9'],
  },
  {
    id: 'aero-pearl',
    name: 'Langit Cerah',
    subtitle: 'Biru langit bersih & tajam untuk ruang pendaftaran terang',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#0284c7',
    previewSwatches: ['#0369a1', '#38bdf8', '#f0f9ff'],
  },
  {
    id: 'aero-emerald',
    name: 'Hijau Zamrud',
    subtitle: 'Nuansa hijau medis energik & menenangkan mata',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#059669',
    previewSwatches: ['#047857', '#10b981', '#ecfdf5'],
  },
  {
    id: 'aero-sapphire',
    name: 'Biru Safir',
    subtitle: 'Biru korporat rumah sakit modern berwibawa & jernih',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#2563eb',
    previewSwatches: ['#1d4ed8', '#60a5fa', '#eff6ff'],
  },
  {
    id: 'aero-rosewood',
    name: 'Koral & Mawar',
    subtitle: 'Sentuhan hangat ramah untuk Poli KIA, Anak & Ibu',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#e11d48',
    previewSwatches: ['#be123c', '#fb7185', '#fff1f2'],
  },
  {
    id: 'aero-amber',
    name: 'Senja Amber',
    subtitle: 'Aksen oranye-amber hangat nyaman saat shift siang',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#d97706',
    previewSwatches: ['#b45309', '#f59e0b', '#fffbeb'],
  },
  {
    id: 'aero-mint',
    name: 'Mint Segar',
    subtitle: 'Aqua-mint ringan bernuansa apotek & laboratorium',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#0891b2',
    previewSwatches: ['#0e7490', '#2dd4bf', '#ecfeff'],
  },
  {
    id: 'aero-lavender',
    name: 'Indigo Violet',
    subtitle: 'Ungu-indigo modern penuh karakter & nyaman di mata',
    isDark: false,
    glassRgb: '255, 255, 255',
    accentHex: '#7c3aed',
    previewSwatches: ['#6d28d9', '#a78bfa', '#f5f3ff'],
  },
  {
    id: 'aero-obsidian',
    name: 'Gelap Obsidian',
    subtitle: 'Mode gelap kontras tajam dengan aksen teal neon lembut',
    isDark: true,
    glassRgb: '15, 23, 42',
    accentHex: '#14b8a6',
    previewSwatches: ['#0b1120', '#14b8a6', '#1e293b'],
  },
  {
    id: 'aero-midnight',
    name: 'Gelap Samudra',
    subtitle: 'Mode gelap biru malam elektrik untuk shift jaga malam',
    isDark: true,
    glassRgb: '12, 20, 38',
    accentHex: '#0ea5e9',
    previewSwatches: ['#060d1f', '#0ea5e9', '#172554'],
  },
  {
    id: 'aero-forest',
    name: 'Gelap Zamrud',
    subtitle: 'Mode gelap hijau pinus segar & tidak menyilaukan',
    isDark: true,
    glassRgb: '10, 24, 20',
    accentHex: '#10b981',
    previewSwatches: ['#051a14', '#10b981', '#0f2e25'],
  },
  {
    id: 'aero-crimson',
    name: 'Gelap Koral IGD',
    subtitle: 'Mode gelap kontras tinggi aksen merah-rose tegas',
    isDark: true,
    glassRgb: '26, 16, 22',
    accentHex: '#f43f5e',
    previewSwatches: ['#150b11', '#f43f5e', '#2d1621'],
  },
];

export interface FontOptionMeta {
  id: ClinicFontId;
  name: string;
  category: 'Klasik Desktop' | 'Sans Klinis' | 'Geometris' | 'Humanis' | 'Serif Klasik';
  description: string;
  cssFamily: string;
}

export const CLINIC_FONT_OPTIONS: FontOptionMeta[] = [
  {
    id: 'arial',
    name: 'Arial',
    category: 'Klasik Desktop',
    description: 'Huruf standar paling familier di dokumen kantor, formulir, dan Linux/Windows',
    cssFamily: "Arial, 'Helvetica Neue', Helvetica, 'Liberation Sans', sans-serif",
  },
  {
    id: 'tahoma',
    name: 'Tahoma',
    category: 'Klasik Desktop',
    description: 'Khas antarmuka Windows klasik yang sangat padat dan jelas di ukuran kecil',
    cssFamily: "Tahoma, Verdana, 'Segoe UI', sans-serif",
  },
  {
    id: 'verdana',
    name: 'Verdana',
    category: 'Klasik Desktop',
    description: 'Huruf lebar dan tegas untuk kenyamanan baca rekam medis jarak jauh',
    cssFamily: "Verdana, Geneva, Tahoma, sans-serif",
  },
  {
    id: 'segoe-ui',
    name: 'Segoe UI',
    category: 'Klasik Desktop',
    description: 'Standar sistem Windows Vista/10/11 yang rapi untuk aplikasi desktop klinik',
    cssFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
  },
  {
    id: 'calibri',
    name: 'Calibri / Carlito',
    category: 'Klasik Desktop',
    description: 'Standar Microsoft Word & LibreOffice untuk surat dan tabel administrasi',
    cssFamily: "Calibri, Carlito, 'Liberation Sans', Arial, sans-serif",
  },
  {
    id: 'trebuchet',
    name: 'Trebuchet MS',
    category: 'Klasik Desktop',
    description: 'Ringan dan modern untuk header, label modul, dan dashboard harian',
    cssFamily: "'Trebuchet MS', 'Lucida Sans Unicode', Arial, sans-serif",
  },
  {
    id: 'plus-jakarta',
    name: 'Plus Jakarta Sans',
    category: 'Sans Klinis',
    description: 'Standar bawaan modern Indonesia, tajam untuk EMR & tabel',
    cssFamily: "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif",
  },
  {
    id: 'inter',
    name: 'Inter',
    category: 'Sans Klinis',
    description: 'Presisi tinggi untuk angka TTV, dosis, dan laporan kasir',
    cssFamily: "'Inter', system-ui, sans-serif",
  },
  {
    id: 'ibm-plex-sans',
    name: 'IBM Plex Sans',
    category: 'Sans Klinis',
    description: 'Karakter medis-teknis netral & sangat nyaman dibaca lama',
    cssFamily: "'IBM Plex Sans', system-ui, sans-serif",
  },
  {
    id: 'roboto',
    name: 'Roboto',
    category: 'Sans Klinis',
    description: 'Standar aplikasi desktop & Android yang seimbang dan familier',
    cssFamily: "'Roboto', system-ui, sans-serif",
  },
  {
    id: 'poppins',
    name: 'Poppins',
    category: 'Geometris',
    description: 'Geometris bulat modern, ramah untuk loket & portal pasien',
    cssFamily: "'Poppins', system-ui, sans-serif",
  },
  {
    id: 'outfit',
    name: 'Outfit',
    category: 'Geometris',
    description: 'Tampilan bersih kontemporer dan tegas di judul kartu',
    cssFamily: "'Outfit', system-ui, sans-serif",
  },
  {
    id: 'manrope',
    name: 'Manrope',
    category: 'Geometris',
    description: 'Minimalis elegan dengan angka proporsional rapi',
    cssFamily: "'Manrope', system-ui, sans-serif",
  },
  {
    id: 'rubik',
    name: 'Rubik',
    category: 'Geometris',
    description: 'Sudut sedikit membulat, kontras baik untuk layar antrean',
    cssFamily: "'Rubik', system-ui, sans-serif",
  },
  {
    id: 'nunito',
    name: 'Nunito',
    category: 'Humanis',
    description: 'Lembut dan bersahabat, cocok untuk Poli KIA & Anak',
    cssFamily: "'Nunito', system-ui, sans-serif",
  },
  {
    id: 'figtree',
    name: 'Figtree',
    category: 'Humanis',
    description: 'Ringkas, ringan, dan mudah dipindai pada formulir padat',
    cssFamily: "'Figtree', system-ui, sans-serif",
  },
  {
    id: 'lato',
    name: 'Lato',
    category: 'Humanis',
    description: 'Korporat profesional hangat untuk administrasi & manajemen',
    cssFamily: "'Lato', system-ui, sans-serif",
  },
  {
    id: 'open-sans',
    name: 'Open Sans',
    category: 'Humanis',
    description: 'Keterbacaan klasik optimal di resolusi monitor standar',
    cssFamily: "'Open Sans', system-ui, sans-serif",
  },
  {
    id: 'times-new-roman',
    name: 'Times New Roman',
    category: 'Serif Klasik',
    description: 'Font surat resmi & legal standar pemerintahan / Kemenkes',
    cssFamily: "'Times New Roman', Times, 'Liberation Serif', Georgia, serif",
  },
  {
    id: 'georgia',
    name: 'Georgia',
    category: 'Serif Klasik',
    description: 'Serif klasik berwibawa dan jelas untuk dokumen cetak di layar',
    cssFamily: "Georgia, 'Times New Roman', Times, serif",
  },
  {
    id: 'merriweather',
    name: 'Merriweather',
    category: 'Serif Klasik',
    description: 'Nuansa surat medis resmi & dokumen klinis klasik berwibawa',
    cssFamily: "'Merriweather', Georgia, serif",
  },
  {
    id: 'lora',
    name: 'Lora',
    category: 'Serif Klasik',
    description: 'Serif editorial elegan, hangat & nyaman untuk catatan naratif',
    cssFamily: "'Lora', Georgia, serif",
  },
];

export const DEFAULT_CLINIC_MODULES: ClinicModule[] = [
  {
    id: 'emr-1tab',
    name: 'EMR 1-Tab & Copy Resep',
    category: 'core',
    version: '1.4.0',
    description: 'Pemeriksaan pasien + panel riwayat medis sebelumnya + salin resep 1-klik dalam satu layar.',
    enabled: true,
  },
  {
    id: 'satusehat-fhir',
    name: 'Bridging SATUSEHAT Kemenkes',
    category: 'core',
    version: '1.1.0',
    description: 'Sinkronisasi OAuth2 & pengiriman bundle FHIR R4 (Encounter, Condition, Observation, MedicationRequest).',
    enabled: true,
  },
  {
    id: 'online-queue',
    name: 'Daftar Online (Web & WhatsApp)',
    category: 'core',
    version: '1.2.0',
    description: 'Portal pendaftaran web & format pesan WhatsApp pasien yang tersinkron real-time dengan antrean klinik.',
    enabled: true,
  },
  {
    id: 'clinical-analytics',
    name: 'Analitik Keputusan Medis',
    category: 'core',
    version: '1.0.5',
    description: 'Dashboard tren kunjungan, pola ICD-10, dan deteksi dini pasien risiko tinggi secara real-time.',
    enabled: true,
  },
  {
    id: 'apotek-stok',
    name: 'Modul Apotek & Inventori Obat',
    category: 'addon',
    version: '1.2.0',
    description: 'Manajemen stok obat, tanggal kedaluwarsa, antrean resep dokter, dan potong stok otomatis.',
    enabled: true,
  },
  {
    id: 'lab-lis',
    name: 'Laboratorium Sederhana (LIS)',
    category: 'addon',
    version: '1.2.0',
    description: 'Order & hasil lab parameter terpisah (Hematologi, Kimia Klinik, Imunoserologi, Urinalisis) dengan tarif fleksibel.',
    enabled: true,
  },
  {
    id: 'kasir-billing',
    name: 'Kasir & Tagihan Pasien',
    category: 'addon',
    version: '1.2.0',
    description: 'Rekap otomatis biaya konsultasi, obat, lab, rawat inap sesuai tarif Setting, dan cetak kwitansi.',
    enabled: true,
  },
  {
    id: 'rawat-inap',
    name: 'Modul Rawat Inap & Bangsal',
    category: 'addon',
    version: '1.1.0',
    description: 'Peta tempat tidur, SOAP & CPPT terintegrasi, Daftar Pemberian Obat (MAR), TTV/Infus, dan pemulangan.',
    enabled: true,
  },
  {
    id: 'surat-skrining',
    name: 'Surat Medis & Skrining (ePuskesmas)',
    category: 'addon',
    version: '1.1.0',
    description: 'Formulir KEUR, CATIN, Sakit, Rujukan (termasuk mode blank isi balpoin), serta Skrining PTM, TB, ANC, Jiwa.',
    enabled: true,
  },
  {
    id: 'sdm-jasa',
    name: 'SDM, Absensi & Jasa Harian',
    category: 'addon',
    version: '1.2.0',
    description: 'Entri tenaga medis/non-medis, absensi masuk/pulang harian, tarif jasa harian, serta rekap pembayaran.',
    enabled: true,
  },
  {
    id: 'akuntansi-keuangan',
    name: 'Akuntansi, Pajak & Penggajian',
    category: 'addon',
    version: '1.0.0',
    description: 'Pembukuan otomatis pemasukan kasir, pengeluaran klinik, gaji karyawan, kalkulasi PPh Final & PPh 21.',
    enabled: true,
  },
  {
    id: 'bpjs-pcare',
    name: 'Bridging BPJS P-Care',
    category: 'upcoming',
    version: '0.9.0-ext',
    description: 'Siap pasang: koneksi API VClaim/P-Care BPJS untuk validasi kepesertaan JKN otomatis.',
    enabled: false,
  },
];
