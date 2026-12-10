import React, { useEffect, useMemo, useState } from 'react';
import mammoth from 'mammoth';
import {
  Activity,
  Check,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FileUp,
  FolderOpen,
  HeartPulse,
  PenLine,
  Pencil,
  Printer,
  Search,
  ShieldAlert,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import {
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import {
  COMMON_KEUR_PURPOSES,
  COMMON_REFERRAL_HOSPITALS,
} from '../modules/registry.ts';
import type {
  ClinicDocument,
  ClinicDocumentCategory,
  ClinicSettings,
  ClinicalScreening,
  MedicalLetter,
  MedicalLetterType,
  MedicalRecord,
  Patient,
  ScreeningType,
} from '../types/clinic.ts';

interface LettersScreeningViewProps {
  letters: MedicalLetter[];
  clinicDocuments?: ClinicDocument[];
  screenings: ClinicalScreening[];
  patients: Patient[];
  records: MedicalRecord[];
  settings: ClinicSettings;
  onLettersUpdated: (letters: MedicalLetter[]) => void;
  onDocumentsUpdated?: (docs: ClinicDocument[]) => void;
  onScreeningsUpdated: (screenings: ClinicalScreening[]) => void;
}

const BLANK_MARKER = '__BLANK__';
const DEFAULT_CLINIC_LOGO = '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg';
const MAX_DOC_BYTES = 6 * 1024 * 1024; // 6 MB

const LETTER_TYPE_LABELS: Record<MedicalLetterType, string> = {
  keur: 'KEUR / Keterangan Sehat',
  catin: 'CATIN (Calon Pengantin)',
  sakit: 'Surat Keterangan Sakit',
  rujukan: 'Surat Rujukan FKTP',
  informed_consent: 'Informed Consent Tindakan',
};

const LETTER_SHORT_LABELS: Record<MedicalLetterType, string> = {
  keur: 'KEUR',
  catin: 'CATIN',
  sakit: 'SURAT SAKIT',
  rujukan: 'RUJUKAN',
  informed_consent: 'INFORMED CONSENT',
};

const SCREENING_TYPE_LABELS: Record<ScreeningType, string> = {
  ptm: 'Skrining PTM (Posbindu)',
  tb: 'Skrining Gejala TB Paru',
  anc: 'Skrining Ibu Hamil (ANC 4T/KEK)',
  jiwa_lansia: 'Skrining Jiwa (SRQ) & Lansia',
};

const DOCUMENT_CATEGORIES: ClinicDocumentCategory[] = [
  'Legal & Perizinan',
  'Surat Menyurat Resmi',
  'SOP & Kebijakan',
  'Kerja Sama / PKS',
  'Informed Consent Custom',
  'Lainnya',
];

const PRINT_FIELD_LABELS: Record<string, string> = {
  keperluan: 'Keperluan Surat',
  tinggiBadan: 'Tinggi Badan',
  beratBadan: 'Berat Badan',
  tekananDarah: 'Tekanan Darah',
  golonganDarah: 'Golongan Darah',
  butaWarna: 'Tes Buta Warna',
  visus: 'Tajam Penglihatan (Visus)',
  kesimpulan: 'Kesimpulan Pemeriksaan',
  namaPasangan: 'Nama Calon Pasangan',
  kuaTujuan: 'KUA Tujuan',
  hemoglobin: 'Hemoglobin (Hb)',
  imunisasiTt: 'Status Imunisasi TT/Td',
  hbsAgTes: 'Hasil HBsAg / Tes Kehamilan',
  konseling: 'Kesimpulan & Konseling',
  jumlahHari: 'Lama Istirahat (Hari)',
  tanggalMulai: 'Mulai Tanggal',
  tanggalSelesai: 'Sampai Tanggal',
  diagnosis: 'Diagnosis / Indikasi',
  keterangan: 'Keterangan Istirahat',
  faskesTujuan: 'RS / Faskes Tujuan',
  poliTujuan: 'Poli Spesialis Tujuan',
  statusKegawatdaruratan: 'Sifat Rujukan',
  tandaVital: 'Tanda Vital Saat Dirujuk',
  keluhanUtama: 'Keluhan Utama',
  diagnosisIcd10: 'Diagnosis Kerja (ICD-10)',
  terapiDiberikan: 'Terapi yang Sudah Diberikan',
  alasanRujukan: 'Alasan Rujukan',
  // Informed Consent
  keputusanPasien: 'Keputusan Pasien / Wali',
  jenisTindakan: 'Nama / Jenis Tindakan Medis',
  namaPenerimaInformasi: 'Nama Penerima Informasi & Penandatangan',
  hubunganPasien: 'Hubungan dengan Pasien',
  nikPenerima: 'NIK Penandatangan',
  diagnosisDasar: 'Diagnosis (WD / DD) & Dasar Tindakan',
  tujuanDanManfaat: 'Tujuan & Indikasi Tindakan',
  risikoKomplikasi: 'Risiko, Efek Samping & Kemungkinan Komplikasi',
  alternatifTindakan: 'Alternatif Tindakan & Konsekuensi Penolakan',
  saksiKlinik: 'Saksi Klinik / Keluarga',
};

interface InformedConsentPreset {
  label: string;
  keputusan: string;
  tindakan: string;
  tujuan: string;
  risiko: string;
  alternatif: string;
}

const INFORMED_CONSENT_PRESETS: InformedConsentPreset[] = [
  {
    label: 'Bedah Minor / Jahit Luka',
    keputusan: 'MENYETUJUI (Persetujuan Tindakan)',
    tindakan: 'Debridement Luka & Penjahitan Luka (Hecting) dengan Anestesi Lokal Lidocaine 2%',
    tujuan: 'Menghentikan perdarahan, membersihkan kontaminasi jaringan, dan mempercepat penyembuhan luka primer.',
    risiko: 'Nyeri ringan pasca anestesi, bengkak sementara, perdarahan minor, reaksi alergi obat anestesi, atau infeksi luka.',
    alternatif: 'Perawatan luka terbuka (secondary healing) dengan risiko penyembuhan lebih lama dan jaringan parut lebih lebar.',
  },
  {
    label: 'Infus & Injeksi Terapi',
    keputusan: 'MENYETUJUI (Persetujuan Tindakan)',
    tindakan: 'Pemasangan Akses Vena Perifer (Infus Cairan) dan/atau Pemberian Injeksi Intravena/Intramuskular',
    tujuan: 'Rehidrasi cepat, koreksi elektrolit, dan pemberian obat parenteral sesuai indikasi klinis.',
    risiko: 'Nyeri tusukan jarum, memar/hematoma lokal, flebitis, ekstravasasi cairan, atau reaksi hipersensitivitas obat.',
    alternatif: 'Terapi oral/rehidrasi minum dengan absorpsi lebih lambat sesuai toleransi pasien.',
  },
  {
    label: 'Tindakan Gigi / Ekstraksi',
    keputusan: 'MENYETUJUI (Persetujuan Tindakan)',
    tindakan: 'Pencabutan Gigi (Ekstraksi) / Perawatan Gigi dengan Anestesi Blok/Infiltrasi Lokal',
    tujuan: 'Menghilangkan sumber infeksi odontogenik, nyeri akut, atau gigi yang tidak dapat dipertahankan lagi.',
    risiko: 'Perdarahan pasca cabut, pembengkakan pipi 1-3 hari, dry socket, atau nyeri sementara pada rahang.',
    alternatif: 'Terapi medikamentosa pereda nyeri & antibiotik sementara atau perawatan saluran akar bila masih memungkinkan.',
  },
  {
    label: 'Tindakan Kebidanan / KB',
    keputusan: 'MENYETUJUI (Persetujuan Tindakan)',
    tindakan: 'Pemasangan / Pelepasan Alat Kontrasepsi (IUD / Implan) atau Tindakan Kebidanan Rawat Jalan',
    tujuan: 'Pelayanan kontrasepsi jangka panjang atau penanganan obstetri ginekologi tingkat pertama sesuai indikasi.',
    risiko: 'Kram perut ringan, bercak perdarahan (spotting), memar lokasi implan, atau ekspulsi alat.',
    alternatif: 'Metode kontrasepsi lain (pil, suntik, kondom) atau observasi konservatif.',
  },
  {
    label: 'Tindakan Medis Umum',
    keputusan: 'MENYETUJUI (Persetujuan Tindakan)',
    tindakan: 'Tindakan Medis Rawat Jalan (Ekstraksi Serumen / Corpus Alienum / Kateter / Nebulisasi)',
    tujuan: 'Membebaskan sumbatan, mengeluarkan benda asing, atau menstabilkan kondisi klinis pasien.',
    risiko: 'Ketidaknyamanan sementara, iritasi mukosa ringan, atau perdarahan minimal selama tindakan.',
    alternatif: 'Terapi konservatif atau rujukan ke dokter spesialis bila tindakan tidak dapat dilakukan.',
  },
  {
    label: 'Penolakan Tindakan Medis',
    keputusan: 'MENOLAK (Penolakan Tindakan)',
    tindakan: 'Tindakan Medis / Rujukan / Rawat Lanjut yang Dianjurkan Dokter',
    tujuan: 'Pasien/wali menyatakan telah menerima penjelasan indikasi tindakan serta memahami risiko penolakan.',
    risiko: 'Perburukan penyakit, komplikasi akut, hingga kondisi mengancam jiwa akibat tidak dilakukannya tindakan medis.',
    alternatif: 'Kontrol ulang segera ke IGD/Faskes terdekat apabila gejala memberat, dengan tanggung jawab pribadi pasien/wali.',
  },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas dari perangkat.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LettersScreeningView: React.FC<LettersScreeningViewProps> = ({
  letters,
  clinicDocuments = [],
  screenings,
  patients,
  records,
  settings,
  onLettersUpdated,
  onDocumentsUpdated,
  onScreeningsUpdated,
}) => {
  const [subTab, setSubTab] = useState<'letters' | 'documents' | 'screenings'>('letters');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const clinicLogoSrc = settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO;

  // =========================================================================
  // FORMULIR SURAT MEDIS & INFORMED CONSENT
  // =========================================================================
  const [letterPatientId, setLetterPatientId] = useState(patients[0]?.id || '');
  const [letterType, setLetterType] = useState<MedicalLetterType>('keur');
  const [tanggalSurat, setTanggalSurat] = useState(new Date().toISOString().slice(0, 10));
  const [editingLetter, setEditingLetter] = useState<MedicalLetter | null>(null);
  const [deleteLetterTarget, setDeleteLetterTarget] = useState<MedicalLetter | null>(null);
  const [deletingLetter, setDeletingLetter] = useState(false);

  const [printLetter, setPrintLetter] = useState<MedicalLetter | null>(null);
  const [editInPreview, setEditInPreview] = useState(false);
  const [previewDraft, setPreviewDraft] = useState<MedicalLetter | null>(null);
  const [savingPreviewEdit, setSavingPreviewEdit] = useState(false);
  const [fullBlankBallpointMode, setFullBlankBallpointMode] = useState(false);

  // Fields KEUR
  const [keperluan, setKeperluan] = useState('Melamar Pekerjaan');
  const [keperluanBlank, setKeperluanBlank] = useState(false);
  const [tinggiBadan, setTinggiBadan] = useState('165 cm');
  const [beratBadan, setBeratBadan] = useState('60 kg');
  const [tekananDarah, setTekananDarah] = useState('120/80 mmHg');
  const [golonganDarah, setGolonganDarah] = useState('O');
  const [butaWarna, setButaWarna] = useState('Tidak Buta Warna (Normal)');
  const [visus, setVisus] = useState('OD 6/6 · OS 6/6');
  const [kesimpulanKeur, setKesimpulanKeur] = useState(
    'Dinyatakan SEHAT JASMANI DAN ROHANI untuk keperluan tersebut di atas.'
  );

  // Fields CATIN
  const [namaPasangan, setNamaPasangan] = useState('');
  const [kuaTujuan, setKuaTujuan] = useState('KUA Kecamatan Cinangga');
  const [hbCatin, setHbCatin] = useState('12.8 g/dL');
  const [imunisasiTt, setImunisasiTt] = useState('TT-2 / T4 (Terlindung)');
  const [hbsAgTes, setHbsAgTes] = useState('HBsAg Non-Reaktif · PP Test Negatif');
  const [konselingCatin, setKonselingCatin] = useState(
    'Layak menikah secara medis, edukasi gizi pra-konsepsi & asam folat diberikan.'
  );

  // Fields Surat Sakit
  const [jumlahHari, setJumlahHari] = useState('3');
  const [tglMulai, setTglMulai] = useState(new Date().toISOString().slice(0, 10));
  const [tglSelesai, setTglSelesai] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [diagnosisSakit, setDiagnosisSakit] = useState('Observasi Febris / ISPA Akut');
  const [ketSakit, setKetSakit] = useState(
    'Perlu istirahat penuh (bed rest) karena kondisi kesehatan belum memungkinkan bekerja/sekolah.'
  );

  // Fields Surat Rujukan
  const [faskesTujuan, setFaskesTujuan] = useState('RSUD Cibinong');
  const [faskesBlank, setFaskesBlank] = useState(false);
  const [poliTujuan, setPoliTujuan] = useState('Poli Penyakit Dalam');
  const [kegawatan, setKegawatan] = useState('Non-Emergensi (Terencana)');
  const [keluhanRujukan, setKeluhanRujukan] = useState('');
  const [diagnosisRujukan, setDiagnosisRujukan] = useState('');
  const [terapiDiberikan, setTerapiDiberikan] = useState('');
  const [alasanRujukan, setAlasanRujukan] = useState(
    'Memerlukan evaluasi dokter spesialis dan pemeriksaan penunjang lanjutan.'
  );

  // Fields Informed Consent
  const [icKeputusan, setIcKeputusan] = useState('MENYETUJUI (Persetujuan Tindakan)');
  const [icJenisTindakan, setIcJenisTindakan] = useState(INFORMED_CONSENT_PRESETS[0].tindakan);
  const [icNamaPenerima, setIcNamaPenerima] = useState('');
  const [icHubungan, setIcHubungan] = useState('Diri Sendiri (Pasien)');
  const [icNikPenerima, setIcNikPenerima] = useState('');
  const [icDiagnosisDasar, setIcDiagnosisDasar] = useState('Luka robek / indikasi tindakan medis rawat jalan');
  const [icTujuan, setIcTujuan] = useState(INFORMED_CONSENT_PRESETS[0].tujuan);
  const [icRisiko, setIcRisiko] = useState(INFORMED_CONSENT_PRESETS[0].risiko);
  const [icAlternatif, setIcAlternatif] = useState(INFORMED_CONSENT_PRESETS[0].alternatif);
  const [icSaksi, setIcSaksi] = useState('Perawat Jaga Klinik');

  // =========================================================================
  // DOKUMEN KLINIK & LEGAL (WORD .DOCX/.DOC & PDF)
  // =========================================================================
  const [docJudul, setDocJudul] = useState('');
  const [docNomor, setDocNomor] = useState('');
  const [docKategori, setDocKategori] = useState<ClinicDocumentCategory>('Legal & Perizinan');
  const [docTanggal, setDocTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [docCatatan, setDocCatatan] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docBase64, setDocBase64] = useState('');
  const [docExtractedText, setDocExtractedText] = useState('');
  const [docExtracting, setDocExtracting] = useState(false);
  const [docUploading, setDocUploading] = useState(false);

  const [docSearch, setDocSearch] = useState('');
  const [docCategoryFilter, setDocCategoryFilter] = useState<'ALL' | ClinicDocumentCategory>('ALL');

  const [editDocModal, setEditDocModal] = useState<ClinicDocument | null>(null);
  const [editDocJudul, setEditDocJudul] = useState('');
  const [editDocNomor, setEditDocNomor] = useState('');
  const [editDocKategori, setEditDocKategori] = useState<ClinicDocumentCategory>('Legal & Perizinan');
  const [editDocTanggal, setEditDocTanggal] = useState('');
  const [editDocCatatan, setEditDocCatatan] = useState('');
  const [editDocText, setEditDocText] = useState('');
  const [savingDocEdit, setSavingDocEdit] = useState(false);
  const [copiedDocText, setCopiedDocText] = useState(false);

  const [printDocModal, setPrintDocModal] = useState<ClinicDocument | null>(null);
  const [pdfPreviewDoc, setPdfPreviewDoc] = useState<ClinicDocument | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewLoading, setPdfPreviewLoading] = useState(false);
  const [deleteDocTarget, setDeleteDocTarget] = useState<ClinicDocument | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  const selectedLetterPatient = useMemo(
    () => patients.find((p) => p.id === letterPatientId),
    [patients, letterPatientId]
  );

  const applyInformedConsentPreset = (preset: InformedConsentPreset) => {
    setIcKeputusan(preset.keputusan);
    setIcJenisTindakan(preset.tindakan);
    setIcTujuan(preset.tujuan);
    setIcRisiko(preset.risiko);
    setIcAlternatif(preset.alternatif);
  };

  const handleAutoFillFromLastEmr = () => {
    const p = selectedLetterPatient;
    const latest = records
      .filter((r) => r.patientId === letterPatientId)
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate))[0];

    if (p) {
      setGolonganDarah(p.bloodType || 'O');
      if (!icNamaPenerima.trim()) {
        setIcNamaPenerima(p.fullName);
      }
      if (!icNikPenerima.trim()) {
        setIcNikPenerima(p.nik || '');
      }
    }
    if (latest) {
      setTinggiBadan(`${latest.vitals.heightCm} cm`);
      setBeratBadan(`${latest.vitals.weightKg} kg`);
      setTekananDarah(`${latest.vitals.systolic}/${latest.vitals.diastolic} mmHg`);
      setDiagnosisSakit(`${latest.icd10Code} — ${latest.icd10Name}`);
      setKeluhanRujukan(latest.subjective);
      setDiagnosisRujukan(`${latest.icd10Code} — ${latest.icd10Name}`);
      setTerapiDiberikan(
        latest.prescriptions.map((rx) => `${rx.drugName} (${rx.instructions})`).join('; ') ||
          latest.planNote
      );
      setIcDiagnosisDasar(`${latest.icd10Code} — ${latest.icd10Name} (${latest.subjective})`);
      if (latest.planNote) {
        setIcTujuan(latest.planNote);
      }
    }
  };

  const handleLoadLetterForEdit = (letItem: MedicalLetter) => {
    setEditingLetter(letItem);
    setLetterType(letItem.jenis);
    setLetterPatientId(letItem.patientId || patients[0]?.id || '');
    setTanggalSurat(letItem.tanggalSurat.slice(0, 10));
    setFullBlankBallpointMode(false);

    const d = letItem.data || {};
    const clean = (val: string | undefined, fallback = '') =>
      val && val !== BLANK_MARKER ? val : fallback;

    if (letItem.jenis === 'keur') {
      setKeperluanBlank(d.keperluan === BLANK_MARKER);
      setKeperluan(clean(d.keperluan, 'Melamar Pekerjaan'));
      setTinggiBadan(clean(d.tinggiBadan));
      setBeratBadan(clean(d.beratBadan));
      setTekananDarah(clean(d.tekananDarah));
      setGolonganDarah(clean(d.golonganDarah));
      setButaWarna(d.butaWarna || 'Tidak Buta Warna (Normal)');
      setVisus(clean(d.visus));
      setKesimpulanKeur(clean(d.kesimpulan));
    } else if (letItem.jenis === 'catin') {
      setNamaPasangan(clean(d.namaPasangan));
      setKuaTujuan(clean(d.kuaTujuan));
      setTekananDarah(clean(d.tekananDarah));
      setGolonganDarah(clean(d.golonganDarah));
      setHbCatin(clean(d.hemoglobin));
      setImunisasiTt(clean(d.imunisasiTt));
      setHbsAgTes(clean(d.hbsAgTes));
      setKonselingCatin(clean(d.konseling));
    } else if (letItem.jenis === 'sakit') {
      setJumlahHari(clean(d.jumlahHari, '3'));
      setTglMulai(clean(d.tanggalMulai));
      setTglSelesai(clean(d.tanggalSelesai));
      setDiagnosisSakit(clean(d.diagnosis));
      setKetSakit(clean(d.keterangan));
    } else if (letItem.jenis === 'rujukan') {
      setFaskesBlank(d.faskesTujuan === BLANK_MARKER);
      setFaskesTujuan(clean(d.faskesTujuan, 'RSUD Cibinong'));
      setPoliTujuan(clean(d.poliTujuan));
      setKegawatan(clean(d.statusKegawatdaruratan, 'Non-Emergensi (Terencana)'));
      setTekananDarah(clean(d.tandaVital));
      setKeluhanRujukan(clean(d.keluhanUtama));
      setDiagnosisRujukan(clean(d.diagnosisIcd10));
      setTerapiDiberikan(clean(d.terapiDiberikan));
      setAlasanRujukan(clean(d.alasanRujukan));
    } else if (letItem.jenis === 'informed_consent') {
      setIcKeputusan(clean(d.keputusanPasien, 'MENYETUJUI (Persetujuan Tindakan)'));
      setIcJenisTindakan(clean(d.jenisTindakan));
      setIcNamaPenerima(clean(d.namaPenerimaInformasi));
      setIcHubungan(clean(d.hubunganPasien, 'Diri Sendiri (Pasien)'));
      setIcNikPenerima(clean(d.nikPenerima));
      setIcDiagnosisDasar(clean(d.diagnosisDasar));
      setIcTujuan(clean(d.tujuanDanManfaat));
      setIcRisiko(clean(d.risikoKomplikasi));
      setIcAlternatif(clean(d.alternatifTindakan));
      setIcSaksi(clean(d.saksiKlinik));
    }
    setFeedback({
      type: 'ok',
      text: `Mode Edit aktif untuk ${letItem.nomorSurat}. Ubah isian di formulir lalu klik "Simpan Perubahan Surat".`,
    });
  };

  const openPrintPreviewModal = (letter: MedicalLetter, startEdit = false) => {
    setPrintLetter(letter);
    setEditInPreview(startEdit);
    setPreviewDraft({
      ...letter,
      data: { ...letter.data },
    });
  };

  const handlePrintBlankTemplateOnly = () => {
    const emptyData: Record<string, string> =
      letterType === 'keur'
        ? {
            keperluan: BLANK_MARKER,
            tinggiBadan: BLANK_MARKER,
            beratBadan: BLANK_MARKER,
            tekananDarah: BLANK_MARKER,
            golonganDarah: BLANK_MARKER,
            butaWarna: BLANK_MARKER,
            visus: BLANK_MARKER,
            kesimpulan: BLANK_MARKER,
          }
        : letterType === 'catin'
        ? {
            namaPasangan: BLANK_MARKER,
            kuaTujuan: BLANK_MARKER,
            tekananDarah: BLANK_MARKER,
            golonganDarah: BLANK_MARKER,
            hemoglobin: BLANK_MARKER,
            imunisasiTt: BLANK_MARKER,
            hbsAgTes: BLANK_MARKER,
            konseling: BLANK_MARKER,
          }
        : letterType === 'sakit'
        ? {
            jumlahHari: BLANK_MARKER,
            tanggalMulai: BLANK_MARKER,
            tanggalSelesai: BLANK_MARKER,
            diagnosis: BLANK_MARKER,
            keterangan: BLANK_MARKER,
          }
        : letterType === 'informed_consent'
        ? {
            keputusanPasien: BLANK_MARKER,
            jenisTindakan: BLANK_MARKER,
            namaPenerimaInformasi: BLANK_MARKER,
            hubunganPasien: BLANK_MARKER,
            nikPenerima: BLANK_MARKER,
            diagnosisDasar: BLANK_MARKER,
            tujuanDanManfaat: BLANK_MARKER,
            risikoKomplikasi: BLANK_MARKER,
            alternatifTindakan: BLANK_MARKER,
            saksiKlinik: BLANK_MARKER,
          }
        : {
            faskesTujuan: BLANK_MARKER,
            poliTujuan: BLANK_MARKER,
            statusKegawatdaruratan: BLANK_MARKER,
            tandaVital: BLANK_MARKER,
            keluhanUtama: BLANK_MARKER,
            diagnosisIcd10: BLANK_MARKER,
            terapiDiberikan: BLANK_MARKER,
            alasanRujukan: BLANK_MARKER,
          };

    openPrintPreviewModal({
      id: 'blank-sheet',
      nomorSurat: '....... / ....... - KW / 2026',
      jenis: letterType,
      patientId: '',
      patientName: BLANK_MARKER,
      noRm: BLANK_MARKER,
      nik: BLANK_MARKER,
      birthDate: BLANK_MARKER,
      gender: 'L',
      address: BLANK_MARKER,
      doctorName: '....................................................',
      sipNumber: 'SIP: ....................................',
      tanggalSurat: '........................ 2026',
      data: emptyData,
      createdAt: new Date().toISOString(),
    });
  };

  const buildLetterDataPayload = (): Record<string, string> => {
    const valOrBlank = (val: string, forceBlank = false) => {
      if (fullBlankBallpointMode || forceBlank || !val.trim()) return BLANK_MARKER;
      return val;
    };

    if (letterType === 'keur') {
      return {
        keperluan: valOrBlank(keperluan, keperluanBlank),
        tinggiBadan: valOrBlank(tinggiBadan),
        beratBadan: valOrBlank(beratBadan),
        tekananDarah: valOrBlank(tekananDarah),
        golonganDarah: valOrBlank(golonganDarah),
        butaWarna: valOrBlank(butaWarna),
        visus: valOrBlank(visus),
        kesimpulan: valOrBlank(kesimpulanKeur),
      };
    }
    if (letterType === 'catin') {
      return {
        namaPasangan: valOrBlank(namaPasangan),
        kuaTujuan: valOrBlank(kuaTujuan),
        tekananDarah: valOrBlank(tekananDarah),
        golonganDarah: valOrBlank(golonganDarah),
        hemoglobin: valOrBlank(hbCatin),
        imunisasiTt: valOrBlank(imunisasiTt),
        hbsAgTes: valOrBlank(hbsAgTes),
        konseling: valOrBlank(konselingCatin),
      };
    }
    if (letterType === 'sakit') {
      return {
        jumlahHari: valOrBlank(jumlahHari),
        tanggalMulai: valOrBlank(tglMulai),
        tanggalSelesai: valOrBlank(tglSelesai),
        diagnosis: valOrBlank(diagnosisSakit),
        keterangan: valOrBlank(ketSakit),
      };
    }
    if (letterType === 'informed_consent') {
      const patNameFallback = selectedLetterPatient?.fullName || '';
      const patNikFallback = selectedLetterPatient?.nik || '';
      return {
        keputusanPasien: valOrBlank(icKeputusan),
        jenisTindakan: valOrBlank(icJenisTindakan),
        namaPenerimaInformasi: valOrBlank(icNamaPenerima || patNameFallback),
        hubunganPasien: valOrBlank(icHubungan),
        nikPenerima: valOrBlank(icNikPenerima || patNikFallback),
        diagnosisDasar: valOrBlank(icDiagnosisDasar),
        tujuanDanManfaat: valOrBlank(icTujuan),
        risikoKomplikasi: valOrBlank(icRisiko),
        alternatifTindakan: valOrBlank(icAlternatif),
        saksiKlinik: valOrBlank(icSaksi),
      };
    }
    return {
      faskesTujuan: valOrBlank(faskesTujuan, faskesBlank),
      poliTujuan: valOrBlank(poliTujuan),
      statusKegawatdaruratan: valOrBlank(kegawatan),
      tandaVital: valOrBlank(tekananDarah),
      keluhanUtama: valOrBlank(keluhanRujukan),
      diagnosisIcd10: valOrBlank(diagnosisRujukan),
      terapiDiberikan: valOrBlank(terapiDiberikan),
      alasanRujukan: valOrBlank(alasanRujukan),
    };
  };

  const handleSubmitLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const data = buildLetterDataPayload();

    try {
      if (editingLetter) {
        const pat = patients.find((p) => p.id === letterPatientId);
        const updated = await apiFetch<MedicalLetter>(`/api/letters/${editingLetter.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            tanggalSurat,
            patientName: pat?.fullName || editingLetter.patientName,
            noRm: pat?.noRm || editingLetter.noRm,
            nik: pat?.nik || editingLetter.nik,
            birthDate: pat?.birthDate || editingLetter.birthDate,
            gender: pat?.gender || editingLetter.gender,
            address: pat?.address || editingLetter.address,
            data,
          }),
        });
        onLettersUpdated(letters.map((l) => (l.id === updated.id ? updated : l)));
        setEditingLetter(null);
        openPrintPreviewModal(updated);
        setFeedback({
          type: 'ok',
          text: `Perubahan ${LETTER_TYPE_LABELS[updated.jenis]} (${updated.nomorSurat}) berhasil disimpan.`,
        });
      } else {
        const created = await apiFetch<MedicalLetter>('/api/letters', {
          method: 'POST',
          body: JSON.stringify({
            jenis: letterType,
            patientId: letterPatientId,
            tanggalSurat,
            data,
          }),
        });
        onLettersUpdated([created, ...letters]);
        openPrintPreviewModal(created);
        setFeedback({
          type: 'ok',
          text: `${LETTER_TYPE_LABELS[created.jenis]} (${created.nomorSurat}) berhasil diterbitkan.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan surat.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreviewEdits = async () => {
    if (!previewDraft || !printLetter) return;
    if (printLetter.id === 'blank-sheet') {
      setPrintLetter(previewDraft);
      setEditInPreview(false);
      return;
    }
    setSavingPreviewEdit(true);
    try {
      const updated = await apiFetch<MedicalLetter>(`/api/letters/${printLetter.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nomorSurat: previewDraft.nomorSurat,
          tanggalSurat: previewDraft.tanggalSurat,
          patientName: previewDraft.patientName,
          noRm: previewDraft.noRm,
          nik: previewDraft.nik,
          birthDate: previewDraft.birthDate,
          gender: previewDraft.gender,
          address: previewDraft.address,
          doctorName: previewDraft.doctorName,
          sipNumber: previewDraft.sipNumber,
          data: previewDraft.data,
        }),
      });
      onLettersUpdated(letters.map((l) => (l.id === updated.id ? updated : l)));
      setPrintLetter(updated);
      setPreviewDraft({ ...updated, data: { ...updated.data } });
      setEditInPreview(false);
      setFeedback({
        type: 'ok',
        text: `Isi ${updated.nomorSurat} diperbarui dan siap dicetak.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan perubahan surat.',
      });
    } finally {
      setSavingPreviewEdit(false);
    }
  };

  const handleConfirmDeleteLetter = async () => {
    if (!deleteLetterTarget) return;
    setDeletingLetter(true);
    try {
      await apiFetch(`/api/letters/${deleteLetterTarget.id}`, { method: 'DELETE' });
      onLettersUpdated(letters.filter((l) => l.id !== deleteLetterTarget.id));
      if (editingLetter?.id === deleteLetterTarget.id) {
        setEditingLetter(null);
      }
      setFeedback({
        type: 'ok',
        text: `Arsip surat ${deleteLetterTarget.nomorSurat} telah dihapus.`,
      });
      setDeleteLetterTarget(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus surat.',
      });
    } finally {
      setDeletingLetter(false);
    }
  };

  // =========================================================================
  // HANDLERS DOKUMEN KLINIK & LEGAL (WORD / PDF)
  // =========================================================================
  const handleSelectClinicDocumentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (ext !== 'docx' && ext !== 'doc' && ext !== 'pdf') {
      setFeedback({
        type: 'err',
        text: 'Format file tidak didukung. Pilih dokumen Word (.docx / .doc) atau PDF (.pdf).',
      });
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setFeedback({
        type: 'err',
        text: 'Ukuran file melebihi batas maksimal 6 MB.',
      });
      return;
    }

    setDocExtracting(true);
    setFeedback(null);
    try {
      const base64 = await readFileAsBase64(file);
      setDocFile(file);
      setDocBase64(base64);
      if (!docJudul.trim()) {
        setDocJudul(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }

      if (ext === 'docx') {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer });
          const text = (result.value || '').trim();
          setDocExtractedText(text);
          if (text) {
            setFeedback({
              type: 'ok',
              text: `File Word (.docx) siap diunggah & teks berhasil diekstrak (${text.length} karakter).`,
            });
          }
        } catch {
          setDocExtractedText('');
          setFeedback({
            type: 'ok',
            text: `File Word ${file.name} siap diunggah (ekstraksi teks otomatis tidak tersedia, tetap tersimpan utuh).`,
          });
        }
      } else {
        setDocExtractedText('');
        setFeedback({
          type: 'ok',
          text: `File ${ext.toUpperCase()} "${file.name}" (${formatBytes(file.size)}) siap diunggah.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file dokumen.',
      });
    } finally {
      setDocExtracting(false);
    }
  };

  const handleUploadClinicDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || !docBase64) {
      setFeedback({ type: 'err', text: 'Pilih berkas Word (.docx/.doc) atau PDF terlebih dahulu.' });
      return;
    }
    if (docJudul.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Judul dokumen minimal 2 karakter.' });
      return;
    }

    setDocUploading(true);
    setFeedback(null);
    try {
      const created = await apiFetch<ClinicDocument>('/api/clinic-documents', {
        method: 'POST',
        body: JSON.stringify({
          judul: docJudul.trim(),
          nomorDokumen: docNomor.trim() || undefined,
          kategori: docKategori,
          tanggalDokumen: docTanggal,
          originalFilename: docFile.name,
          fileBase64: docBase64,
          extractedText: docExtractedText,
          catatan: docCatatan.trim() || undefined,
        }),
      });
      onDocumentsUpdated?.([created, ...clinicDocuments]);
      setDocJudul('');
      setDocNomor('');
      setDocCatatan('');
      setDocFile(null);
      setDocBase64('');
      setDocExtractedText('');
      setFeedback({
        type: 'ok',
        text: `Dokumen "${created.judul}" (${created.originalFilename}) berhasil diimpor ke arsip klinik.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah dokumen klinik.',
      });
    } finally {
      setDocUploading(false);
    }
  };

  const openDocumentEditModal = (doc: ClinicDocument) => {
    setEditDocModal(doc);
    setEditDocJudul(doc.judul);
    setEditDocNomor(doc.nomorDokumen || '');
    setEditDocKategori(doc.kategori);
    setEditDocTanggal(doc.tanggalDokumen);
    setEditDocCatatan(doc.catatan || '');
    setEditDocText(doc.extractedText || '');
    setCopiedDocText(false);
  };

  const handleSaveDocumentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDocModal) return;
    setSavingDocEdit(true);
    try {
      const updated = await apiFetch<ClinicDocument>(`/api/clinic-documents/${editDocModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          judul: editDocJudul.trim(),
          nomorDokumen: editDocNomor.trim(),
          kategori: editDocKategori,
          tanggalDokumen: editDocTanggal,
          catatan: editDocCatatan.trim(),
          extractedText: editDocText,
        }),
      });
      onDocumentsUpdated?.(clinicDocuments.map((d) => (d.id === updated.id ? updated : d)));
      setEditDocModal(null);
      setFeedback({
        type: 'ok',
        text: `Dokumen "${updated.judul}" berhasil diperbarui.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pembaruan dokumen.',
      });
    } finally {
      setSavingDocEdit(false);
    }
  };

  const handleDownloadClinicDocument = async (doc: ClinicDocument) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/clinic-documents/${doc.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        throw new Error(`Unduhan gagal (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFilename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh file dokumen.',
      });
    }
  };

  const handleOpenPdfPreview = async (doc: ClinicDocument) => {
    setPdfPreviewDoc(doc);
    setPdfPreviewLoading(true);
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(null);
    }
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/clinic-documents/${doc.id}/download?preview=1`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        throw new Error(`Gagal memuat pratinjau PDF (${res.status}).`);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      setPdfPreviewUrl(blobUrl);
    } catch (err) {
      setPdfPreviewDoc(null);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuka pratinjau PDF.',
      });
    } finally {
      setPdfPreviewLoading(false);
    }
  };

  const handleClosePdfPreview = () => {
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    setPdfPreviewUrl(null);
    setPdfPreviewDoc(null);
  };

  const handleConfirmDeleteDocument = async () => {
    if (!deleteDocTarget) return;
    setDeletingDoc(true);
    try {
      await apiFetch(`/api/clinic-documents/${deleteDocTarget.id}`, { method: 'DELETE' });
      onDocumentsUpdated?.(clinicDocuments.filter((d) => d.id !== deleteDocTarget.id));
      setFeedback({
        type: 'ok',
        text: `Dokumen "${deleteDocTarget.judul}" telah dihapus dari arsip.`,
      });
      setDeleteDocTarget(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus dokumen.',
      });
    } finally {
      setDeletingDoc(false);
    }
  };

  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return clinicDocuments.filter((d) => {
      if (docCategoryFilter !== 'ALL' && d.kategori !== docCategoryFilter) return false;
      if (!q) return true;
      return (
        d.judul.toLowerCase().includes(q) ||
        (d.nomorDokumen || '').toLowerCase().includes(q) ||
        d.originalFilename.toLowerCase().includes(q) ||
        d.kategori.toLowerCase().includes(q) ||
        (d.catatan || '').toLowerCase().includes(q) ||
        (d.extractedText || '').toLowerCase().includes(q)
      );
    });
  }, [clinicDocuments, docSearch, docCategoryFilter]);

  // =========================================================================
  // SKRINING KLINIS EPUSKESMAS (PTM, TB, ANC, JIWA/LANSIA)
  // =========================================================================
  const [scrPatientId, setScrPatientId] = useState(patients[0]?.id || '');
  const [scrType, setScrType] = useState<ScreeningType>('ptm');

  // PTM answers
  const [ptmMerokok, setPtmMerokok] = useState(false);
  const [ptmKurangGerak, setPtmKurangGerak] = useState(true);
  const [ptmKeluargaDmHt, setPtmKeluargaDmHt] = useState(false);
  const [ptmDietBerlebih, setPtmDietBerlebih] = useState(false);
  const [ptmLingkarPerut, setPtmLingkarPerut] = useState(84);
  const [ptmSistolik, setPtmSistolik] = useState(125);
  const [ptmGds, setPtmGds] = useState(110);

  // TB answers
  const [tbBatuk2Minggu, setTbBatuk2Minggu] = useState(false);
  const [tbBatukDarah, setTbBatukDarah] = useState(false);
  const [tbDemamLama, setTbDemamLama] = useState(false);
  const [tbKeringatMalam, setTbKeringatMalam] = useState(false);
  const [tbBbTurun, setTbBbTurun] = useState(false);
  const [tbKontakErat, setTbKontakErat] = useState(false);

  // ANC answers
  const [ancUsiaRisiko, setAncUsiaRisiko] = useState(false);
  const [ancJarakDekat, setAncJarakDekat] = useState(false);
  const [ancParitasTinggi, setAncParitasTinggi] = useState(false);
  const [ancLilaCm, setAncLilaCm] = useState(25);
  const [ancHb, setAncHb] = useState(12.2);
  const [ancTdTinggi, setAncTdTinggi] = useState(false);

  // Jiwa & Lansia answers
  const [jiwaCemasTidur, setJiwaCemasTidur] = useState(false);
  const [jiwaHilangMinat, setJiwaHilangMinat] = useState(false);
  const [jiwaSomatik, setJiwaSomatik] = useState(false);
  const [lansiaAdlMandiri, setLansiaAdlMandiri] = useState(true);
  const [lansiaGangguanMemori, setLansiaGangguanMemori] = useState(false);

  const computedScreening = useMemo(() => {
    if (scrType === 'ptm') {
      let skor = 0;
      if (ptmMerokok) skor += 20;
      if (ptmKurangGerak) skor += 15;
      if (ptmKeluargaDmHt) skor += 15;
      if (ptmDietBerlebih) skor += 10;
      if (ptmLingkarPerut >= 90) skor += 15;
      if (ptmSistolik >= 140) skor += 20;
      if (ptmGds >= 200) skor += 20;
      const tingkatRisiko: ClinicalScreening['tingkatRisiko'] =
        skor >= 50 ? 'Tinggi' : skor >= 25 ? 'Sedang' : 'Rendah';
      const kesimpulan =
        tingkatRisiko === 'Tinggi'
          ? 'Risiko Tinggi PTM (Hipertensi / Diabetes / Obesitas Sentral)'
          : tingkatRisiko === 'Sedang'
          ? 'Risiko Sedang PTM — Perlu Modifikasi Gaya Hidup'
          : 'Faktor Risiko PTM Rendah (Terkendali)';
      const rekomendasi =
        tingkatRisiko === 'Tinggi'
          ? 'Rujuk Poli Umum untuk tata laksana HT/DM, cek GDP & profil lipid, kontrol Posbindu tiap bulan.'
          : 'Edukasi CERDIK (Cek berkala, Enyahkan asap rokok, Rajin aktivitas, Diet seimbang).';
      return {
        skor,
        tingkatRisiko,
        kesimpulan,
        rekomendasi,
        answers: {
          merokok: ptmMerokok,
          kurangAktivitas: ptmKurangGerak,
          riwayatKeluarga: ptmKeluargaDmHt,
          dietGulaGaramLemak: ptmDietBerlebih,
          lingkarPerutCm: ptmLingkarPerut,
          sistolikMmHg: ptmSistolik,
          gdsMgDl: ptmGds,
        },
      };
    }

    if (scrType === 'tb') {
      let skor = 0;
      if (tbBatuk2Minggu) skor += 35;
      if (tbBatukDarah) skor += 30;
      if (tbDemamLama) skor += 15;
      if (tbKeringatMalam) skor += 15;
      if (tbBbTurun) skor += 15;
      if (tbKontakErat) skor += 25;
      const isSuspek = tbBatuk2Minggu || tbBatukDarah || skor >= 35;
      const tingkatRisiko: ClinicalScreening['tingkatRisiko'] = isSuspek
        ? 'Tinggi'
        : skor >= 15
        ? 'Sedang'
        : 'Rendah';
      const kesimpulan = isSuspek
        ? 'TERDUGA (SUSPEK) TB PARU — Segera Lakukan Pemeriksaan Sputum TCM / BTA'
        : 'Tidak Mengarah ke Terduga TB Saat Ini';
      const rekomendasi = isSuspek
        ? 'Berikan masker bedah, kumpulkan dahak Sewaktu-Pagi untuk TCM/BTA, edukasi etika batuk & investigasi kontak.'
        : 'Pantau gejala pernapasan; kontrol kembali bila batuk menetap > 14 hari.';
      return {
        skor,
        tingkatRisiko,
        kesimpulan,
        rekomendasi,
        answers: {
          batuk2Minggu: tbBatuk2Minggu,
          batukDarah: tbBatukDarah,
          demamLama: tbDemamLama,
          keringatMalam: tbKeringatMalam,
          bbTurun: tbBbTurun,
          kontakEratTb: tbKontakErat,
        },
      };
    }

    if (scrType === 'anc') {
      let skor = 0;
      if (ancUsiaRisiko) skor += 20;
      if (ancJarakDekat) skor += 15;
      if (ancParitasTinggi) skor += 15;
      if (ancLilaCm < 23.5) skor += 25;
      if (ancHb < 11) skor += 25;
      if (ancTdTinggi) skor += 35;
      const tingkatRisiko: ClinicalScreening['tingkatRisiko'] =
        skor >= 40 ? 'Tinggi' : skor >= 20 ? 'Sedang' : 'Rendah';
      const flags = [
        ancLilaCm < 23.5 ? 'KEK' : '',
        ancHb < 11 ? 'Anemia' : '',
        ancTdTinggi ? 'Risiko Pre-eklampsia' : '',
      ].filter(Boolean);
      const kesimpulan =
        tingkatRisiko === 'Tinggi'
          ? `Kehamilan Risiko Tinggi (${flags.join(', ') || '4T'})`
          : tingkatRisiko === 'Sedang'
          ? 'Kehamilan Perlu Pemantauan Khusus'
          : 'Kehamilan Risiko Rendah (ANC Normal)';
      const rekomendasi =
        tingkatRisiko === 'Tinggi'
          ? 'Konsultasi Dokter/Sp.OG, pemberian PMT Bumil KEK / TTD dosis terapeutik, pantau TD & protein urine.'
          : 'Lanjutkan TTD 1x1, kelas ibu hamil, dan kunjungan ANC sesuai jadwal trimester.';
      return {
        skor,
        tingkatRisiko,
        kesimpulan,
        rekomendasi,
        answers: {
          usiaTerlaluMudaAtauTua: ancUsiaRisiko,
          jarakKehamilanKurang2Thn: ancJarakDekat,
          paritas4AtauLebih: ancParitasTinggi,
          lilaCm: ancLilaCm,
          hbGrDl: ancHb,
          tekananDarahTinggi: ancTdTinggi,
        },
      };
    }

    let skor = 0;
    if (jiwaCemasTidur) skor += 25;
    if (jiwaHilangMinat) skor += 25;
    if (jiwaSomatik) skor += 20;
    if (!lansiaAdlMandiri) skor += 25;
    if (lansiaGangguanMemori) skor += 20;
    const tingkatRisiko: ClinicalScreening['tingkatRisiko'] =
      skor >= 50 ? 'Tinggi' : skor >= 25 ? 'Sedang' : 'Rendah';
    const kesimpulan =
      tingkatRisiko === 'Tinggi'
        ? 'Indikasi Gangguan Psikologis / Ketergantungan Lansia — Perlu Konseling Lanjut'
        : tingkatRisiko === 'Sedang'
        ? 'Gejala Ringan Distres Emosional / Penurunan ADL'
        : 'Kondisi Jiwa & Kemandirian Lansia Baik';
    const rekomendasi =
      tingkatRisiko === 'Tinggi'
        ? 'Konseling dokter klinik, edukasi dukungan keluarga, pertimbangkan rujukan Poli Jiwa/Geriatri.'
        : 'Pertahankan aktivitas sosial positif, latihan relaksasi, dan kontrol Posyandu Lansia.';
    return {
      skor,
      tingkatRisiko,
      kesimpulan,
      rekomendasi,
      answers: {
        sulitTidurCemas: jiwaCemasTidur,
        hilangMinatLelah: jiwaHilangMinat,
        keluhanSomatik: jiwaSomatik,
        adlMandiri: lansiaAdlMandiri,
        gangguanMemori: lansiaGangguanMemori,
      },
    };
  }, [
    scrType,
    ptmMerokok,
    ptmKurangGerak,
    ptmKeluargaDmHt,
    ptmDietBerlebih,
    ptmLingkarPerut,
    ptmSistolik,
    ptmGds,
    tbBatuk2Minggu,
    tbBatukDarah,
    tbDemamLama,
    tbKeringatMalam,
    tbBbTurun,
    tbKontakErat,
    ancUsiaRisiko,
    ancJarakDekat,
    ancParitasTinggi,
    ancLilaCm,
    ancHb,
    ancTdTinggi,
    jiwaCemasTidur,
    jiwaHilangMinat,
    jiwaSomatik,
    lansiaAdlMandiri,
    lansiaGangguanMemori,
  ]);

  const handleSaveScreening = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await apiFetch<ClinicalScreening>('/api/screenings', {
        method: 'POST',
        body: JSON.stringify({
          jenis: scrType,
          patientId: scrPatientId,
          answers: computedScreening.answers,
          skor: computedScreening.skor,
          kesimpulan: computedScreening.kesimpulan,
          tingkatRisiko: computedScreening.tingkatRisiko,
          rekomendasi: computedScreening.rekomendasi,
        }),
      });
      onScreeningsUpdated([created, ...screenings]);
      setFeedback({
        type: 'ok',
        text: `${SCREENING_TYPE_LABELS[created.jenis]} untuk ${created.patientName} tersimpan (${created.tingkatRisiko}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan hasil skrining.',
      });
    } finally {
      setSaving(false);
    }
  };

  const renderBlankOrValue = (val: string) => {
    if (!val || val === BLANK_MARKER) {
      return (
        <span className="inline-block w-full border-b border-dotted border-slate-800 pb-0.5 text-transparent select-none">
          ........................................................................
        </span>
      );
    }
    return <span>{val}</span>;
  };

  const renderClinicKopSurat = () => (
    <div className="border-b-2 border-slate-900 pb-3 flex items-center gap-4">
      <img
        src={clinicLogoSrc}
        alt={settings.clinicName}
        className="w-14 h-14 object-contain shrink-0 rounded"
      />
      <div className="flex-1 text-center pr-14">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide">
          {settings.clinicName}
        </h2>
        <p className="text-xs">
          {settings.clinicAddress}, {settings.city}
        </p>
        <p className="text-[11px]">
          Telp {settings.phone} · Email {settings.email} · Kode Faskes {settings.kodeFaskes}
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('letters')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'letters'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Surat Medis &amp; Informed Consent ({letters.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('documents')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'documents'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Dokumen Klinik &amp; Legal · Word / PDF ({clinicDocuments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('screenings')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'screenings'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <HeartPulse className="w-3.5 h-3.5" />
            Skrining Klinis ePuskesmas ({screenings.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between no-print ${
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

      {/* =================================================================== */}
      {/* TAB 1: SURAT MEDIS & INFORMED CONSENT                               */}
      {/* =================================================================== */}
      {subTab === 'letters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSubmitLetter}
            className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {editingLetter
                  ? `Edit Surat / Informed Consent (${editingLetter.nomorSurat})`
                  : 'Terbitkan Surat Medis & Informed Consent'}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {editingLetter && (
                  <button
                    type="button"
                    onClick={() => setEditingLetter(null)}
                    className="px-2.5 py-1 rounded border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-400 cursor-pointer"
                  >
                    Batal Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAutoFillFromLastEmr}
                  className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <Stethoscope className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Isi dari EMR Terakhir
                </button>
                <button
                  type="button"
                  onClick={handlePrintBlankTemplateOnly}
                  className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <PenLine className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  Blanko Kosong (Balpoin)
                </button>
              </div>
            </div>

            {editingLetter && (
              <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                Sedang mengedit arsip <strong>{editingLetter.nomorSurat}</strong> (
                {LETTER_TYPE_LABELS[editingLetter.jenis]}). Klik{' '}
                <strong>Simpan Perubahan Surat</strong> di bawah setelah selesai mengubah.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pasien
                </label>
                <select
                  value={letterPatientId}
                  onChange={(e) => setLetterPatientId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.noRm} — {formatPatientFullWithBin(p)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Surat
                </label>
                <input
                  type="date"
                  value={tanggalSurat}
                  onChange={(e) => setTanggalSurat(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(Object.keys(LETTER_TYPE_LABELS) as MedicalLetterType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={Boolean(editingLetter && editingLetter.jenis !== type)}
                  onClick={() => setLetterType(type)}
                  className={`py-2 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-45 ${
                    letterType === type
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {LETTER_SHORT_LABELS[type]}
                </button>
              ))}
            </div>

            {letterType === 'keur' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Keperluan Surat Sehat (Entri Manual atau Blank)
                    </label>
                    <label className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keperluanBlank}
                        onChange={(e) => setKeperluanBlank(e.target.checked)}
                      />
                      (Blank) Kosongkan untuk diisi balpoin
                    </label>
                  </div>
                  <input
                    type="text"
                    disabled={keperluanBlank}
                    list="keur-purposes-list"
                    placeholder="Ketik keperluan secara manual atau pilih saran..."
                    value={keperluanBlank ? '(Blank — Diisi manual dengan balpoin)' : keperluan}
                    onChange={(e) => setKeperluan(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                  />
                  <datalist id="keur-purposes-list">
                    {COMMON_KEUR_PURPOSES.map((kp) => (
                      <option key={kp} value={kp} />
                    ))}
                  </datalist>
                  {!keperluanBlank && (
                    <div className="flex flex-wrap gap-1">
                      {COMMON_KEUR_PURPOSES.map((kp) => (
                        <button
                          key={kp}
                          type="button"
                          onClick={() => setKeperluan(kp)}
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 hover:border-teal-600 cursor-pointer"
                        >
                          {kp}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tinggi Badan
                    </label>
                    <input
                      type="text"
                      value={tinggiBadan}
                      onChange={(e) => setTinggiBadan(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Berat Badan
                    </label>
                    <input
                      type="text"
                      value={beratBadan}
                      onChange={(e) => setBeratBadan(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tekanan Darah
                    </label>
                    <input
                      type="text"
                      value={tekananDarah}
                      onChange={(e) => setTekananDarah(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Buta Warna
                    </label>
                    <select
                      value={butaWarna}
                      onChange={(e) => setButaWarna(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Tidak Buta Warna (Normal)">Normal</option>
                      <option value="Buta Warna Parsial">Parsial</option>
                      <option value="Buta Warna Total">Total</option>
                      <option value={BLANK_MARKER}>(Blank) Isi Balpoin</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Gol. Darah
                    </label>
                    <input
                      type="text"
                      value={golonganDarah}
                      onChange={(e) => setGolonganDarah(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Visus / Tajam Penglihatan
                    </label>
                    <input
                      type="text"
                      value={visus}
                      onChange={(e) => setVisus(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kesimpulan Pemeriksaan
                  </label>
                  <input
                    type="text"
                    value={kesimpulanKeur}
                    onChange={(e) => setKesimpulanKeur(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {letterType === 'catin' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Calon Pasangan
                    </label>
                    <input
                      type="text"
                      placeholder="Nama calon pengantin pasangan"
                      value={namaPasangan}
                      onChange={(e) => setNamaPasangan(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      KUA Tujuan
                    </label>
                    <input
                      type="text"
                      value={kuaTujuan}
                      onChange={(e) => setKuaTujuan(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tekanan Darah
                    </label>
                    <input
                      type="text"
                      value={tekananDarah}
                      onChange={(e) => setTekananDarah(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Hemoglobin (Hb)
                    </label>
                    <input
                      type="text"
                      value={hbCatin}
                      onChange={(e) => setHbCatin(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Status Imunisasi TT/Td
                    </label>
                    <input
                      type="text"
                      value={imunisasiTt}
                      onChange={(e) => setImunisasiTt(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Hasil Rapid HBsAg / Tes Kehamilan
                  </label>
                  <input
                    type="text"
                    value={hbsAgTes}
                    onChange={(e) => setHbsAgTes(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kesimpulan &amp; Konseling Pranikah
                  </label>
                  <input
                    type="text"
                    value={konselingCatin}
                    onChange={(e) => setKonselingCatin(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {letterType === 'sakit' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Lama Istirahat (Hari)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={jumlahHari}
                      onChange={(e) => setJumlahHari(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal Mulai
                    </label>
                    <input
                      type="date"
                      value={tglMulai}
                      onChange={(e) => setTglMulai(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Sampai Dengan
                    </label>
                    <input
                      type="date"
                      value={tglSelesai}
                      onChange={(e) => setTglSelesai(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Diagnosis Singkat / Indikasi Medis
                  </label>
                  <input
                    type="text"
                    value={diagnosisSakit}
                    onChange={(e) => setDiagnosisSakit(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Keterangan Surat Sakit
                  </label>
                  <textarea
                    rows={2}
                    value={ketSakit}
                    onChange={(e) => setKetSakit(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {letterType === 'rujukan' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Rumah Sakit / Faskes Tujuan Rujukan (Entri Manual atau Blank)
                    </label>
                    <label className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={faskesBlank}
                        onChange={(e) => setFaskesBlank(e.target.checked)}
                      />
                      (Blank) Kosongkan RS untuk diisi balpoin
                    </label>
                  </div>
                  <input
                    type="text"
                    disabled={faskesBlank}
                    list="referral-hospitals-list"
                    placeholder="Ketik nama RS / Faskes rujukan secara manual..."
                    value={
                      faskesBlank ? '(Blank — Diisi manual dengan balpoin)' : faskesTujuan
                    }
                    onChange={(e) => setFaskesTujuan(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                  />
                  <datalist id="referral-hospitals-list">
                    {COMMON_REFERRAL_HOSPITALS.map((rs) => (
                      <option key={rs} value={rs} />
                    ))}
                  </datalist>
                  {!faskesBlank && (
                    <div className="flex flex-wrap gap-1">
                      {COMMON_REFERRAL_HOSPITALS.map((rs) => (
                        <button
                          key={rs}
                          type="button"
                          onClick={() => setFaskesTujuan(rs)}
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 hover:border-teal-600 cursor-pointer"
                        >
                          {rs}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Poli Spesialis Tujuan
                    </label>
                    <input
                      type="text"
                      value={poliTujuan}
                      onChange={(e) => setPoliTujuan(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Sifat Rujukan
                    </label>
                    <select
                      value={kegawatan}
                      onChange={(e) => setKegawatan(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Non-Emergensi (Terencana)">Non-Emergensi</option>
                      <option value="Emergensi / IGD">Emergensi / IGD</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Diagnosis Kerja (ICD-10)
                    </label>
                    <input
                      type="text"
                      value={diagnosisRujukan}
                      onChange={(e) => setDiagnosisRujukan(e.target.value)}
                      placeholder="Contoh: I10 — Hipertensi Resisten"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tanda Vital Saat Dirujuk
                    </label>
                    <input
                      type="text"
                      value={tekananDarah}
                      onChange={(e) => setTekananDarah(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Anamnesis &amp; Terapi yang Sudah Diberikan di Klinik
                  </label>
                  <textarea
                    rows={2}
                    value={terapiDiberikan}
                    onChange={(e) => setTerapiDiberikan(e.target.value)}
                    placeholder="Ringkasan keluhan dan obat yang telah diberikan..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Alasan Rujukan
                  </label>
                  <input
                    type="text"
                    value={alasanRujukan}
                    onChange={(e) => setAlasanRujukan(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {letterType === 'informed_consent' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    Template Cepat Informed Consent (Klik untuk mengisi otomatis, lalu sesuaikan)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {INFORMED_CONSENT_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyInformedConsentPreset(preset)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-teal-600 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Keputusan Pasien / Keluarga
                    </label>
                    <select
                      value={icKeputusan}
                      onChange={(e) => setIcKeputusan(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="MENYETUJUI (Persetujuan Tindakan)">
                        MENYETUJUI (Persetujuan Tindakan)
                      </option>
                      <option value="MENOLAK (Penolakan Tindakan)">
                        MENOLAK (Penolakan Tindakan)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Hubungan Penandatangan dengan Pasien
                    </label>
                    <select
                      value={icHubungan}
                      onChange={(e) => setIcHubungan(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="Diri Sendiri (Pasien)">Diri Sendiri (Pasien)</option>
                      <option value="Suami / Istri">Suami / Istri</option>
                      <option value="Orang Tua Kandung">Orang Tua Kandung</option>
                      <option value="Anak Kandung">Anak Kandung</option>
                      <option value="Wali Sah / Keluarga">Wali Sah / Keluarga</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Penerima Informasi / Wali
                    </label>
                    <input
                      type="text"
                      placeholder={selectedLetterPatient?.fullName || 'Kosongkan = nama pasien'}
                      value={icNamaPenerima}
                      onChange={(e) => setIcNamaPenerima(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      NIK Penandatangan
                    </label>
                    <input
                      type="text"
                      placeholder={selectedLetterPatient?.nik || 'NIK penandatangan'}
                      value={icNikPenerima}
                      onChange={(e) => setIcNikPenerima(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Saksi Klinik / Keluarga
                    </label>
                    <input
                      type="text"
                      value={icSaksi}
                      onChange={(e) => setIcSaksi(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama / Jenis Tindakan Kedokteran
                  </label>
                  <input
                    type="text"
                    value={icJenisTindakan}
                    onChange={(e) => setIcJenisTindakan(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Diagnosis (WD / DD) &amp; Dasar Tindakan
                  </label>
                  <input
                    type="text"
                    value={icDiagnosisDasar}
                    onChange={(e) => setIcDiagnosisDasar(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tujuan &amp; Indikasi Tindakan
                  </label>
                  <textarea
                    rows={2}
                    value={icTujuan}
                    onChange={(e) => setIcTujuan(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Risiko &amp; Komplikasi yang Dijelaskan
                    </label>
                    <textarea
                      rows={2}
                      value={icRisiko}
                      onChange={(e) => setIcRisiko(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Alternatif &amp; Konsekuensi Penolakan
                    </label>
                    <textarea
                      rows={2}
                      value={icAlternatif}
                      onChange={(e) => setIcAlternatif(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fullBlankBallpointMode}
                  onChange={(e) => setFullBlankBallpointMode(e.target.checked)}
                />
                (Blank) Kosongkan semua isian klinis untuk diisi balpoin
              </label>

              <button
                type="submit"
                disabled={saving}
                className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Printer className="w-3.5 h-3.5" />
                {saving
                  ? 'Menyimpan...'
                  : editingLetter
                  ? 'Simpan Perubahan Surat'
                  : 'Terbitkan & Pratinjau Cetak'}
              </button>
            </div>
          </form>

          {/* Arsip Surat Medis & Informed Consent */}
          <div className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Arsip Surat &amp; Informed Consent ({letters.length})
            </h3>
            <div className="space-y-2 max-h-[580px] overflow-y-auto">
              {letters.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Belum ada surat medis atau informed consent yang diterbitkan.
                </p>
              ) : (
                letters.map((letItem) => (
                  <div
                    key={letItem.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {LETTER_TYPE_LABELS[letItem.jenis]}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 truncate">
                        {letItem.patientName} · <span className="font-mono">{letItem.nomorSurat}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {letItem.tanggalSurat} · {letItem.doctorName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadLetterForEdit(letItem)}
                        title="Edit di Formulir"
                        className="vista-aero-button px-2 py-1.5 rounded-md text-xs text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openPrintPreviewModal(letItem)}
                        title="Pratinjau & Cetak A4"
                        className="vista-aero-button px-2 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cetak
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteLetterTarget(letItem)}
                        title="Hapus Arsip Surat"
                        className="px-2 py-1.5 rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: DOKUMEN KLINIK & LEGAL (IMPORT WORD .DOCX/.DOC & PDF)        */}
      {/* =================================================================== */}
      {subTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleUploadClinicDocument}
            className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs"
          >
            <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <FileUp className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Import Dokumen Klinik (Word &amp; PDF)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Untuk arsip izin operasional, SIP, PKS, surat menyurat resmi, SOP, atau templat Word/PDF
                (maks. 6 MB). File <code className="font-mono">.docx</code> diekstrak otomatis agar dapat
                diedit dan dicetak ulang dengan kop surat klinik.
              </p>
            </div>

            <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
              <label className="inline-flex items-center gap-1.5 vista-aero-button px-3 py-1.5 rounded-md font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                {docExtracting ? 'Membaca dokumen...' : 'Pilih File Word (.docx/.doc) atau PDF'}
                <input
                  type="file"
                  accept=".docx,.doc,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleSelectClinicDocumentFile}
                  className="hidden"
                />
              </label>
              {docFile && (
                <div className="text-[11px] text-slate-700 dark:text-slate-200 font-mono">
                  Terpilih: <strong>{docFile.name}</strong> ({formatBytes(docFile.size)})
                </div>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Dokumen *
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Surat Izin Operasional Klinik 2026 / PKS BPJS"
                value={docJudul}
                onChange={(e) => setDocJudul(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kategori Dokumen
                </label>
                <select
                  value={docKategori}
                  onChange={(e) => setDocKategori(e.target.value as ClinicDocumentCategory)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {DOCUMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Dokumen
                </label>
                <input
                  type="date"
                  value={docTanggal}
                  onChange={(e) => setDocTanggal(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nomor Dokumen / Surat Resmi (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: 440/125/DINKES/2026"
                value={docNomor}
                onChange={(e) => setDocNomor(e.target.value)}
                className="w-full px-3 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan Singkat
              </label>
              <input
                type="text"
                placeholder="Masa berlaku, PIC, atau ringkasan keperluan legal..."
                value={docCatatan}
                onChange={(e) => setDocCatatan(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Isi Teks Dokumen (Otomatis dari .docx / Edit Manual untuk Cetak Kop)
              </label>
              <textarea
                rows={4}
                placeholder="Teks hasil ekstrak .docx akan muncul di sini, atau ketik ringkasan isi dokumen..."
                value={docExtractedText}
                onChange={(e) => setDocExtractedText(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={docUploading || docExtracting || !docFile}
                className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {docUploading ? 'Mengunggah...' : 'Simpan ke Arsip Dokumen Klinik'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Arsip Dokumen Legal &amp; Surat Menyurat ({filteredDocuments.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari judul, nomor, isi teks..."
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <select
                  aria-label="Filter Kategori Dokumen"
                  value={docCategoryFilter}
                  onChange={(e) =>
                    setDocCategoryFilter(e.target.value as 'ALL' | ClinicDocumentCategory)
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Semua Kategori</option>
                  {DOCUMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[600px] overflow-y-auto text-xs">
              {filteredDocuments.length === 0 ? (
                <p className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Belum ada dokumen Word atau PDF yang sesuai filter.
                </p>
              ) : (
                filteredDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{doc.judul}</span>
                          <span className="font-mono text-[11px] font-semibold uppercase text-teal-700 dark:text-teal-400">
                            [{doc.fileType}]
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">
                          {doc.kategori}
                          {doc.nomorDokumen ? ` · No: ${doc.nomorDokumen}` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {doc.originalFilename} · {formatBytes(doc.sizeBytes)} · Tgl{' '}
                          {doc.tanggalDokumen} · oleh {doc.uploadedBy}
                        </div>
                        {doc.catatan && (
                          <div className="text-slate-600 dark:text-slate-300 italic">
                            Catatan: {doc.catatan}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {doc.fileType === 'pdf' && (
                          <button
                            type="button"
                            onClick={() => handleOpenPdfPreview(doc)}
                            className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Pratinjau PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDocumentEditModal(doc)}
                          className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                          Baca / Edit Teks
                        </button>
                        {doc.extractedText && (
                          <button
                            type="button"
                            onClick={() => setPrintDocModal(doc)}
                            className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            Cetak Kop
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownloadClinicDocument(doc)}
                          className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Unduh
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteDocTarget(doc)}
                          title="Hapus Dokumen"
                          className="px-2 py-1.5 rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: SKRINING KLINIS EPUSKESMAS                                   */}
      {/* =================================================================== */}
      {subTab === 'screenings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSaveScreening}
            className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Formulir Skrining Klinis Terpadu (ePuskesmas)
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pilih Pasien
                </label>
                <select
                  value={scrPatientId}
                  onChange={(e) => setScrPatientId(e.target.value)}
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
                  Jenis Skrining Program
                </label>
                <select
                  value={scrType}
                  onChange={(e) => setScrType(e.target.value as ScreeningType)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {(Object.keys(SCREENING_TYPE_LABELS) as ScreeningType[]).map((k) => (
                    <option key={k} value={k}>
                      {SCREENING_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {scrType === 'ptm' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ptmMerokok}
                      onChange={(e) => setPtmMerokok(e.target.checked)}
                    />
                    Merokok / Paparan Asap Rokok
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ptmKurangGerak}
                      onChange={(e) => setPtmKurangGerak(e.target.checked)}
                    />
                    Kurang Aktivitas Fisik (&lt;150 mnt/mgg)
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ptmKeluargaDmHt}
                      onChange={(e) => setPtmKeluargaDmHt(e.target.checked)}
                    />
                    Riwayat Keluarga DM / Hipertensi
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ptmDietBerlebih}
                      onChange={(e) => setPtmDietBerlebih(e.target.checked)}
                    />
                    Konsumsi Gula/Garam/Lemak Berlebih
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium mb-1">Lingkar Perut (cm)</label>
                    <input
                      type="number"
                      value={ptmLingkarPerut}
                      onChange={(e) => setPtmLingkarPerut(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">TD Sistolik (mmHg)</label>
                    <input
                      type="number"
                      value={ptmSistolik}
                      onChange={(e) => setPtmSistolik(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">GDS (mg/dL)</label>
                    <input
                      type="number"
                      value={ptmGds}
                      onChange={(e) => setPtmGds(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}

            {scrType === 'tb' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'Batuk >= 2 minggu', val: tbBatuk2Minggu, set: setTbBatuk2Minggu },
                  { label: 'Batuk berdarah (Hemoptisis)', val: tbBatukDarah, set: setTbBatukDarah },
                  { label: 'Demam meriang > 1 bulan', val: tbDemamLama, set: setTbDemamLama },
                  { label: 'Keringat malam tanpa aktivitas', val: tbKeringatMalam, set: setTbKeringatMalam },
                  { label: 'Penurunan berat badan drastis', val: tbBbTurun, set: setTbBbTurun },
                  { label: 'Riwayat kontak erat pasien TB', val: tbKontakErat, set: setTbKontakErat },
                ].map((q) => (
                  <label
                    key={q.label}
                    className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={q.val}
                      onChange={(e) => q.set(e.target.checked)}
                    />
                    {q.label}
                  </label>
                ))}
              </div>
            )}

            {scrType === 'anc' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { label: 'Usia Ibu < 20 thn atau > 35 thn', val: ancUsiaRisiko, set: setAncUsiaRisiko },
                    { label: 'Jarak kehamilan < 2 tahun', val: ancJarakDekat, set: setAncJarakDekat },
                    { label: 'Jumlah anak >= 4 (Grande Multi)', val: ancParitasTinggi, set: setAncParitasTinggi },
                    { label: 'Tekanan Darah >= 140/90 mmHg', val: ancTdTinggi, set: setAncTdTinggi },
                  ].map((q) => (
                    <label
                      key={q.label}
                      className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={q.val}
                        onChange={(e) => q.set(e.target.checked)}
                      />
                      {q.label}
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Lingkar Lengan Atas / LILA (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ancLilaCm}
                      onChange={(e) => setAncLilaCm(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Kadar Hemoglobin / Hb (g/dL)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ancHb}
                      onChange={(e) => setAncHb(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>
            )}

            {scrType === 'jiwa_lansia' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'Sulit tidur / sering cemas & tegang', val: jiwaCemasTidur, set: setJiwaCemasTidur },
                  { label: 'Mudah lelah / kehilangan minat', val: jiwaHilangMinat, set: setJiwaHilangMinat },
                  { label: 'Keluhan fisik berulang tanpa sebab jelas', val: jiwaSomatik, set: setJiwaSomatik },
                  { label: 'Gangguan daya ingat / disorientasi', val: lansiaGangguanMemori, set: setLansiaGangguanMemori },
                ].map((q) => (
                  <label
                    key={q.label}
                    className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={q.val}
                      onChange={(e) => q.set(e.target.checked)}
                    />
                    {q.label}
                  </label>
                ))}
                <label className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 cursor-pointer sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={lansiaAdlMandiri}
                    onChange={(e) => setLansiaAdlMandiri(e.target.checked)}
                  />
                  Aktivitas Hidup Sehari-hari (ADL: makan, mandi, berpakaian) masih MANDIRI
                </label>
              </div>
            )}

            <div
              className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                computedScreening.tingkatRisiko === 'Tinggi'
                  ? 'border-red-300 bg-red-50/70 dark:bg-red-950/30 dark:border-red-800'
                  : computedScreening.tingkatRisiko === 'Sedang'
                  ? 'border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800'
                  : 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Skor Skrining: <span className="font-mono">{computedScreening.skor}</span> · Tingkat Risiko:{' '}
                  {computedScreening.tingkatRisiko}
                </span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {computedScreening.kesimpulan}
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                Rekomendasi: {computedScreening.rekomendasi}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Hasil Skrining'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Skrining Klinis ({screenings.length})
            </h3>
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
              {screenings.map((scr) => (
                <div
                  key={scr.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {SCREENING_TYPE_LABELS[scr.jenis]}
                    </span>
                    <span
                      className={`font-semibold ${
                        scr.tingkatRisiko === 'Tinggi'
                          ? 'text-red-700 dark:text-red-400'
                          : scr.tingkatRisiko === 'Sedang'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      Risiko {scr.tingkatRisiko} ({scr.skor})
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    {scr.patientName} · <span className="font-mono">{scr.noRm}</span> ·{' '}
                    <span className="font-mono">{scr.tanggal}</span>
                  </div>
                  <div className="text-slate-800 dark:text-slate-100 font-medium">
                    {scr.kesimpulan}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Tindak lanjut: {scr.rekomendasi}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL PRATINJAU, EDIT LANGSUNG & CETAK A4 SURAT / INFORMED CONSENT  */}
      {/* =================================================================== */}
      {printLetter && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print-modal-backdrop">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col print-sheet-container">
            <div className="vista-titlebar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pratinjau &amp; Editor {LETTER_TYPE_LABELS[printLetter.jenis]}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!editInPreview) {
                      setPreviewDraft({ ...printLetter, data: { ...printLetter.data } });
                    }
                    setEditInPreview((v) => !v);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    editInPreview
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {editInPreview ? 'Lihat Mode Cetak' : 'Edit Isi Surat'}
                </button>
                {editInPreview && (
                  <button
                    type="button"
                    disabled={savingPreviewEdit}
                    onClick={handleSavePreviewEdits}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingPreviewEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-primary-button px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak (A4)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintLetter(null);
                    setEditInPreview(false);
                  }}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {editInPreview && previewDraft ? (
              <div className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nomor Surat
                    </label>
                    <input
                      type="text"
                      value={previewDraft.nomorSurat}
                      onChange={(e) =>
                        setPreviewDraft((p) => (p ? { ...p, nomorSurat: e.target.value } : p))
                      }
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal Surat
                    </label>
                    <input
                      type="text"
                      value={previewDraft.tanggalSurat}
                      onChange={(e) =>
                        setPreviewDraft((p) => (p ? { ...p, tanggalSurat: e.target.value } : p))
                      }
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Dokter Pemeriksa
                    </label>
                    <input
                      type="text"
                      value={previewDraft.doctorName}
                      onChange={(e) =>
                        setPreviewDraft((p) => (p ? { ...p, doctorName: e.target.value } : p))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Pasien (Pada Surat)
                    </label>
                    <input
                      type="text"
                      value={previewDraft.patientName === BLANK_MARKER ? '' : previewDraft.patientName}
                      placeholder="Kosongkan untuk garis titik-titik (balpoin)"
                      onChange={(e) =>
                        setPreviewDraft((p) =>
                          p ? { ...p, patientName: e.target.value || BLANK_MARKER } : p
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      SIP Dokter
                    </label>
                    <input
                      type="text"
                      value={previewDraft.sipNumber || ''}
                      onChange={(e) =>
                        setPreviewDraft((p) => (p ? { ...p, sipNumber: e.target.value } : p))
                      }
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  {Object.entries(previewDraft.data).map(([key, val]) => (
                    <div key={key}>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {PRINT_FIELD_LABELS[key] || key.replace(/([A-Z])/g, ' $1')}
                      </label>
                      <textarea
                        rows={val && val.length > 80 ? 2 : 1}
                        value={val === BLANK_MARKER ? '' : val}
                        placeholder="(Kosong = garis titik-titik untuk isi balpoin)"
                        onChange={(e) =>
                          setPreviewDraft((p) =>
                            p
                              ? {
                                  ...p,
                                  data: {
                                    ...p.data,
                                    [key]: e.target.value || BLANK_MARKER,
                                  },
                                }
                              : p
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-8 bg-white text-slate-900 overflow-y-auto space-y-4 text-xs leading-relaxed print-sheet">
                {renderClinicKopSurat()}

                <div className="text-center space-y-0.5">
                  <div className="text-sm font-bold underline uppercase">
                    {printLetter.jenis === 'keur' && 'SURAT KETERANGAN BERBADAN SEHAT (KEUR)'}
                    {printLetter.jenis === 'catin' &&
                      'SURAT KETERANGAN PEMERIKSAAN CALON PENGANTIN (CATIN)'}
                    {printLetter.jenis === 'sakit' && 'SURAT KETERANGAN SAKIT'}
                    {printLetter.jenis === 'rujukan' && 'SURAT RUJUKAN PASIEN FKTP'}
                    {printLetter.jenis === 'informed_consent' &&
                      'LEMBAR INFORMED CONSENT (PERSETUJUAN / PENOLAKAN TINDAKAN MEDIS)'}
                  </div>
                  <div className="font-mono">Nomor: {printLetter.nomorSurat}</div>
                </div>

                {printLetter.jenis === 'informed_consent' ? (
                  <p>
                    Sesuai Permenkes RI tentang Persetujuan Tindakan Kedokteran, Dokter Pemeriksa pada{' '}
                    <strong>{settings.clinicName}</strong> telah memberikan penjelasan lengkap mengenai
                    diagnosis, rencana tindakan, tujuan, risiko, komplikasi, serta alternatif kepada
                    pasien/keluarga:
                  </p>
                ) : (
                  <p>
                    Yang bertanda tangan di bawah ini, Dokter Pemeriksa pada {settings.clinicName},
                    menerangkan bahwa pasien berikut ini:
                  </p>
                )}

                <table className="w-full text-xs">
                  <tbody>
                    <tr>
                      <td className="py-1 w-44">Nama Lengkap Pasien</td>
                      <td>
                        : <strong>{renderBlankOrValue(printLetter.patientName)}</strong>
                        {printLetter.patientName !== BLANK_MARKER && (() => {
                          const linkedPat = patients.find(
                            (p) =>
                              (printLetter.noRm && p.noRm === printLetter.noRm) ||
                              p.fullName.toLowerCase() === printLetter.patientName.toLowerCase()
                          );
                          const binText = linkedPat ? formatPatientBinLabel(linkedPat) : '';
                          return binText ? (
                            <span className="text-slate-700"> ({binText})</span>
                          ) : null;
                        })()}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1">No. Rekam Medis / NIK</td>
                      <td className="font-mono">
                        :{' '}
                        {printLetter.noRm === BLANK_MARKER ? (
                          renderBlankOrValue(BLANK_MARKER)
                        ) : (
                          <>
                            {printLetter.noRm} / {printLetter.nik || '-'}
                          </>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1">Tanggal Lahir / Gender</td>
                      <td>
                        :{' '}
                        {printLetter.birthDate === BLANK_MARKER ? (
                          renderBlankOrValue(BLANK_MARKER)
                        ) : (
                          <>
                            {printLetter.birthDate} /{' '}
                            {printLetter.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                          </>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1">Alamat</td>
                      <td>: {renderBlankOrValue(printLetter.address || '-')}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="p-4 border border-slate-300 rounded space-y-2">
                  {Object.entries(printLetter.data).map(([key, val]) => (
                    <div key={key} className="grid grid-cols-3 gap-2 items-baseline">
                      <span className="font-semibold">
                        {PRINT_FIELD_LABELS[key] || key.replace(/([A-Z])/g, ' $1')}
                      </span>
                      <div className="col-span-2 flex items-baseline gap-1">
                        <span>:</span>
                        <div className="flex-1">{renderBlankOrValue(val)}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {printLetter.jenis === 'informed_consent' ? (
                  <>
                    <p>
                      Saya menyatakan telah memahami sepenuhnya penjelasan dokter, diberikan kesempatan
                      untuk bertanya, dan dengan sadar tanpa paksaan membuat keputusan{' '}
                      <strong>
                        {printLetter.data.keputusanPasien === BLANK_MARKER
                          ? 'MENYETUJUI / MENOLAK'
                          : printLetter.data.keputusanPasien || 'MENYETUJUI'}
                      </strong>{' '}
                      tindakan medis tersebut di atas.
                    </p>

                    <div className="pt-4 grid grid-cols-3 gap-4 text-center">
                      <div>
                        <div className="text-[11px] text-slate-600">&nbsp;</div>
                        <div>Yang Menyatakan (Pasien/Wali),</div>
                        <div className="h-16" />
                        <div className="font-bold underline">
                          {printLetter.data.namaPenerimaInformasi === BLANK_MARKER
                            ? '( ........................................ )'
                            : printLetter.data.namaPenerimaInformasi || printLetter.patientName}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-600">&nbsp;</div>
                        <div>Saksi Klinik / Keluarga,</div>
                        <div className="h-16" />
                        <div className="font-bold underline">
                          {printLetter.data.saksiKlinik === BLANK_MARKER
                            ? '( ........................................ )'
                            : printLetter.data.saksiKlinik || 'Petugas Saksi'}
                        </div>
                      </div>
                      <div>
                        <div>
                          {settings.city}, {printLetter.tanggalSurat}
                        </div>
                        <div>Dokter Pemberi Informasi,</div>
                        <div className="h-16" />
                        <div className="font-bold underline">{printLetter.doctorName}</div>
                        {printLetter.sipNumber && (
                          <div className="font-mono text-[11px]">{printLetter.sipNumber}</div>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      Demikian surat keterangan medis ini dibuat dengan sebenar-benarnya untuk dapat
                      dipergunakan sebagaimana mestinya.
                    </p>

                    <div className="pt-6 flex justify-end">
                      <div className="text-center w-60">
                        <div>
                          {settings.city}, {printLetter.tanggalSurat}
                        </div>
                        <div>Dokter Pemeriksa,</div>
                        <div className="h-14" />
                        <div className="font-bold underline">{printLetter.doctorName}</div>
                        {printLetter.sipNumber && (
                          <div className="font-mono text-[11px]">{printLetter.sipNumber}</div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Surat */}
      {deleteLetterTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Hapus Surat
              </span>
              <button
                type="button"
                onClick={() => setDeleteLetterTarget(null)}
                className="p-1 rounded hover:bg-white/40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300">
                Hapus arsip <strong>{LETTER_TYPE_LABELS[deleteLetterTarget.jenis]}</strong> nomor{' '}
                <strong className="font-mono">{deleteLetterTarget.nomorSurat}</strong> atas nama{' '}
                <strong>{deleteLetterTarget.patientName}</strong>?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteLetterTarget(null)}
                  className="vista-aero-button px-3 py-1.5 rounded-lg font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingLetter}
                  onClick={handleConfirmDeleteLetter}
                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {deletingLetter ? 'Menghapus...' : 'Hapus Surat'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL BACA / EDIT TEKS DOKUMEN KLINIK                               */}
      {/* =================================================================== */}
      {editDocModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-2xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                Edit &amp; Baca Dokumen · {editDocModal.originalFilename}
              </span>
              <button
                type="button"
                onClick={() => setEditDocModal(null)}
                className="p-1 rounded hover:bg-white/40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSaveDocumentEdit}
              className="p-4 bg-white dark:bg-slate-900 overflow-y-auto space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Judul Dokumen
                  </label>
                  <input
                    type="text"
                    required
                    value={editDocJudul}
                    onChange={(e) => setEditDocJudul(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Dokumen
                  </label>
                  <input
                    type="text"
                    value={editDocNomor}
                    onChange={(e) => setEditDocNomor(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={editDocKategori}
                    onChange={(e) => setEditDocKategori(e.target.value as ClinicDocumentCategory)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {DOCUMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Dokumen
                  </label>
                  <input
                    type="date"
                    value={editDocTanggal}
                    onChange={(e) => setEditDocTanggal(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan
                </label>
                <input
                  type="text"
                  value={editDocCatatan}
                  onChange={(e) => setEditDocCatatan(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Isi Teks Dokumen (Dapat Diedit &amp; Dicetak dengan Kop Klinik)
                  </label>
                  {editDocText && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(editDocText);
                        setCopiedDocText(true);
                        setTimeout(() => setCopiedDocText(false), 1800);
                      }}
                      className="vista-aero-button px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedDocText ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedDocText ? 'Tersalin' : 'Salin Teks'}
                    </button>
                  )}
                </div>
                <textarea
                  rows={10}
                  value={editDocText}
                  onChange={(e) => setEditDocText(e.target.value)}
                  placeholder="Belum ada teks terekstrak. Ketik atau tempel isi surat/legal di sini untuk dicetak dengan kop surat klinik..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-[11px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const draftDoc: ClinicDocument = {
                      ...editDocModal,
                      judul: editDocJudul.trim() || editDocModal.judul,
                      nomorDokumen: editDocNomor.trim() || undefined,
                      kategori: editDocKategori,
                      tanggalDokumen: editDocTanggal,
                      catatan: editDocCatatan.trim() || undefined,
                      extractedText: editDocText,
                    };
                    setPrintDocModal(draftDoc);
                  }}
                  disabled={!editDocText.trim()}
                  className="vista-aero-button px-3 py-1.5 rounded-lg font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Pratinjau &amp; Cetak Kop (A4)
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditDocModal(null)}
                    className="vista-aero-button px-3 py-1.5 rounded-lg font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={savingDocEdit}
                    className="vista-primary-button px-4 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingDocEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL CETAK KOP DOKUMEN KLINIK (WORD / TEKS)                        */}
      {/* =================================================================== */}
      {printDocModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print-modal-backdrop">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col print-sheet-container">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                Cetak Dokumen Kop Klinik · {printDocModal.judul}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-primary-button px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak A4
                </button>
                <button
                  type="button"
                  onClick={() => setPrintDocModal(null)}
                  className="p-1 rounded hover:bg-white/40 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-8 bg-white text-slate-900 overflow-y-auto space-y-4 text-xs leading-relaxed print-sheet">
              {renderClinicKopSurat()}
              <div className="text-center space-y-0.5 pt-1">
                <div className="text-sm font-bold underline uppercase">{printDocModal.judul}</div>
                {printDocModal.nomorDokumen && (
                  <div className="font-mono">Nomor: {printDocModal.nomorDokumen}</div>
                )}
              </div>
              <div className="whitespace-pre-wrap leading-relaxed text-slate-900">
                {printDocModal.extractedText}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL PRATINJAU PDF                                                 */}
      {/* =================================================================== */}
      {pdfPreviewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-4xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                Pratinjau PDF · {pdfPreviewDoc.judul} ({pdfPreviewDoc.originalFilename})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadClinicDocument(pdfPreviewDoc)}
                  className="vista-aero-button px-2.5 py-1 rounded text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF
                </button>
                <button
                  type="button"
                  onClick={handleClosePdfPreview}
                  className="p-1 rounded hover:bg-white/40 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-slate-800 flex-1 min-h-[70vh] flex items-center justify-center">
              {pdfPreviewLoading ? (
                <p className="text-xs text-slate-200">Memuat berkas PDF...</p>
              ) : pdfPreviewUrl ? (
                <iframe
                  title={pdfPreviewDoc.judul}
                  src={pdfPreviewUrl}
                  className="w-full h-[75vh] border-0 bg-white"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Dokumen */}
      {deleteDocTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Konfirmasi Hapus Dokumen
              </span>
              <button
                type="button"
                onClick={() => setDeleteDocTarget(null)}
                className="p-1 rounded hover:bg-white/40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300">
                Hapus dokumen <strong>{deleteDocTarget.judul}</strong> (
                <span className="font-mono">{deleteDocTarget.originalFilename}</span>) secara permanen?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteDocTarget(null)}
                  className="vista-aero-button px-3 py-1.5 rounded-lg font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingDoc}
                  onClick={handleConfirmDeleteDocument}
                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {deletingDoc ? 'Menghapus...' : 'Hapus Dokumen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
