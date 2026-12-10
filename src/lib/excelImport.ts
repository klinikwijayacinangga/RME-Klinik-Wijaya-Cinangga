import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import type { SheetData } from 'write-excel-file/browser';
import type {
  InpatientBed,
  InventoryItem,
  LabTestCatalogItem,
  MedicalRecord,
  Patient,
  ServiceTariffItem,
} from '../types/clinic.ts';

export interface ParsedSpreadsheet {
  headers: string[];
  records: Array<Record<string, unknown>>;
}

export interface ImportedPatientRow {
  noRm?: string;
  fullName: string;
  parentName?: string;
  nik: string;
  birthDate: string;
  gender: 'L' | 'P';
  phone: string;
  address: string;
  bloodType: string;
  ihsNumber?: string;
  allergies: string[];
  chronicConditions: string[];
}

export interface ImportedInventoryRow {
  kodeObat?: string;
  namaObat: string;
  jenisItem: 'obat' | 'bmhp';
  kategori: string;
  satuan: string;
  stok: number;
  stokMinimal: number;
  hargaSatuan: number;
  batchNo: string;
  expiredDate: string;
}

export interface ImportedTariffRow {
  target: 'lab' | 'service' | 'bed';
  code?: string;
  name: string;
  category?: string;
  unit?: string;
  reference?: string;
  harga: number;
  aktif: boolean;
}

export interface ImportedMedicalRecordRow {
  id?: string;
  visitDate: string;
  noRm?: string;
  patientName: string;
  parentName?: string;
  nik?: string;
  birthDate?: string;
  gender?: 'L' | 'P';
  phone?: string;
  poli: string;
  doctorName: string;
  icd10Code: string;
  icd10Name: string;
  subjective: string;
  objective: string;
  systolic: number;
  diastolic: number;
  heartRate: number;
  temperature: number;
  respiratoryRate: number;
  spo2?: number;
  weightKg: number;
  heightCm: number;
  assessmentNote: string;
  planNote: string;
  prescriptionsSummary?: string;
  satusehatStatus?: 'belum' | 'terkirim' | 'gagal';
}

const MAX_SPREADSHEET_BYTES = 250 * 1024 * 1024; // 250 MB

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s._\-/()]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvText(text: string): unknown[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';
  return lines.map((l) => splitCsvLine(l, delimiter));
}

function parseXmlOrHtmlSpreadsheetText(text: string): unknown[][] | null {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned.startsWith('<')) return null;

  const parser = new DOMParser();
  const isHtmlTable = /<table[\s>]/i.test(cleaned) && !/<Workbook[\s>]/i.test(cleaned);
  if (isHtmlTable) {
    const doc = parser.parseFromString(cleaned, 'text/html');
    const trNodes = Array.from(doc.querySelectorAll('tr'));
    if (trNodes.length === 0) return null;
    return trNodes.map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) => (cell.textContent || '').trim())
    );
  }

  if (/<Workbook[\s>]/i.test(cleaned) || /<Row[\s>]/i.test(cleaned)) {
    const doc = parser.parseFromString(cleaned, 'application/xml');
    const rowNodes = Array.from(doc.getElementsByTagName('Row'));
    if (rowNodes.length === 0) return null;
    return rowNodes.map((rowEl) => {
      const cells: string[] = [];
      const cellNodes = Array.from(rowEl.getElementsByTagName('Cell'));
      let colCursor = 0;
      for (const cellEl of cellNodes) {
        const idxAttr =
          cellEl.getAttribute('ss:Index') ||
          cellEl.getAttribute('Index');
        if (idxAttr) {
          const targetIdx = Math.max(0, Number(idxAttr) - 1);
          while (colCursor < targetIdx) {
            cells.push('');
            colCursor += 1;
          }
        }
        const dataEl = cellEl.getElementsByTagName('Data')[0];
        const val = ((dataEl ? dataEl.textContent : cellEl.textContent) || '').trim();
        cells.push(val);
        colCursor += 1;
      }
      return cells;
    });
  }

  return null;
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheet> {
  if (file.size > MAX_SPREADSHEET_BYTES) {
    throw new Error('Ukuran file melebihi batas pembacaan browser (250 MB).');
  }
  const lower = file.name.toLowerCase();

  let rawRows: unknown[][];
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    rawRows = parseCsvText(text);
  } else if (lower.endsWith('.xls') && !lower.endsWith('.xlsx')) {
    const headBuf = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const isOle2Binary =
      headBuf.length >= 4 &&
      headBuf[0] === 0xd0 &&
      headBuf[1] === 0xcf &&
      headBuf[2] === 0x11 &&
      headBuf[3] === 0xe0;
    if (isOle2Binary) {
      throw new Error(
        'File .xls biner lama (Excel 97-2003) tidak dapat dibaca langsung. Buka di Excel/LibreOffice Calc lalu Save As .xlsx atau .csv, atau gunakan .xls XML hasil ekspor sistem.'
      );
    }
    const text = await file.text();
    const parsedXmlHtml = parseXmlOrHtmlSpreadsheetText(text);
    rawRows = parsedXmlHtml ?? parseCsvText(text);
  } else if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
    rawRows = await readSheet(file);
  } else {
    throw new Error('Format file harus .xlsx, .xls (XML/HTML/CSV), atau .csv.');
  }

  if (!rawRows || rawRows.length < 2) {
    throw new Error('File tidak memiliki baris data (minimal 1 baris judul kolom dan 1 baris isi).');
  }

  const headerRow = rawRows[0];
  const headers = headerRow.map((cell, idx) => {
    const label = String(cell ?? '').trim();
    return label || `Kolom_${idx + 1}`;
  });
  const normHeaders = headers.map((h) => normalizeHeader(h));

  const records: Array<Record<string, unknown>> = [];
  for (let r = 1; r < rawRows.length; r += 1) {
    const row = rawRows[r] || [];
    const hasAnyValue = row.some((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (!hasAnyValue) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < normHeaders.length; c += 1) {
      const key = normHeaders[c];
      if (!key) continue;
      obj[key] = row[c] ?? '';
    }
    records.push(obj);
  }

  if (records.length === 0) {
    throw new Error('Semua baris data di bawah header kolom tampak kosong.');
  }

  return { headers, records };
}

function pickCell(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (key in row && row[key] !== '' && row[key] !== null && row[key] !== undefined) {
      return row[key];
    }
  }
  return '';
}

function pickString(row: Record<string, unknown>, aliases: string[]): string {
  const val = pickCell(row, aliases);
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val ?? '').trim();
}

export function parseNumberCell(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const raw = String(val ?? '').trim();
  if (!raw) return fallback;
  let cleaned = raw.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return fallback;
  // Format Indonesia: "15.000" atau "15.000,50"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeDateCell(val: unknown, fallback = '1990-01-01'): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 1000 && val < 100000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86400 * 1000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  const s = String(val ?? '').trim();
  if (!s) return fallback;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return fallback;
}

export function mapRowsToPatients(records: Array<Record<string, unknown>>): {
  validRows: ImportedPatientRow[];
  warnings: string[];
} {
  const validRows: ImportedPatientRow[] = [];
  const warnings: string[] = [];

  records.forEach((row, index) => {
    const fullName = pickString(row, [
      'nama_lengkap',
      'nama_pasien',
      'nama',
      'full_name',
      'pasien',
    ]);
    if (fullName.length < 2) {
      warnings.push(`Baris ${index + 2}: dilewati karena kolom Nama Pasien kosong.`);
      return;
    }

    const noRm = pickString(row, ['no_rm', 'norm', 'no_rekam_medis', 'rekam_medis', 'mrn']);
    const parentName =
      pickString(row, [
        'bin_nama_orang_tua',
        'bin_binti',
        'bin',
        'binti',
        'nama_orang_tua',
        'orang_tua',
        'nama_ayah',
        'parent_name',
      ]) || undefined;
    const nik = pickString(row, ['nik', 'no_ktp', 'ktp', 'no_nik']);
    const birthDate = normalizeDateCell(
      pickCell(row, ['tgl_lahir', 'tanggal_lahir', 'birth_date', 'dob', 'ttl']),
      '1990-01-01'
    );
    const genderRaw = pickString(row, ['gender', 'jenis_kelamin', 'jk', 'kelamin', 'lp']).toLowerCase();
    const gender: 'L' | 'P' =
      genderRaw.startsWith('p') || genderRaw === 'w' || genderRaw === 'wanita' || genderRaw === 'f'
        ? 'P'
        : 'L';
    const phone = pickString(row, ['no_hp', 'hp', 'no_telp', 'telepon', 'whatsapp', 'wa', 'phone']);
    const address = pickString(row, ['alamat', 'alamat_domisili', 'address']);
    const bloodType = pickString(row, ['gol_darah', 'golongan_darah', 'darah', 'blood_type']) || '-';
    const ihsNumber = pickString(row, ['no_ihs', 'ihs', 'ihs_number', 'satusehat']) || undefined;
    const allergiesRaw = pickString(row, ['alergi', 'riwayat_alergi', 'allergies']);
    const chronicRaw = pickString(row, ['kronis', 'penyakit_kronis', 'komorbid', 'chronic']);

    validRows.push({
      noRm: noRm || undefined,
      fullName,
      parentName,
      nik,
      birthDate,
      gender,
      phone,
      address,
      bloodType,
      ihsNumber,
      allergies: allergiesRaw
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter((s) => s && s !== '-'),
      chronicConditions: chronicRaw
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter((s) => s && s !== '-'),
    });
  });

  return { validRows, warnings };
}

export function mapRowsToInventory(records: Array<Record<string, unknown>>): {
  validRows: ImportedInventoryRow[];
  warnings: string[];
} {
  const validRows: ImportedInventoryRow[] = [];
  const warnings: string[] = [];

  records.forEach((row, index) => {
    const namaObat = pickString(row, [
      'nama_obat',
      'nama_item',
      'nama_barang',
      'nama',
      'obat',
      'bmhp',
      'item',
    ]);
    if (namaObat.length < 2) {
      warnings.push(`Baris ${index + 2}: dilewati karena kolom Nama Obat / BMHP kosong.`);
      return;
    }

    const kodeObat = pickString(row, ['kode_obat', 'kode_item', 'kode', 'sku', 'code']);
    const jenisRaw = pickString(row, ['jenis', 'jenis_item', 'tipe', 'type']).toLowerCase();
    const jenisItem: 'obat' | 'bmhp' =
      jenisRaw.includes('bmhp') || jenisRaw.includes('alkes') ? 'bmhp' : 'obat';
    const kategori =
      pickString(row, ['kategori', 'golongan', 'category']) ||
      (jenisItem === 'bmhp' ? 'BMHP & Alkes Habis Pakai' : 'Umum');
    const satuan =
      pickString(row, ['satuan', 'unit', 'kemasan']) ||
      (jenisItem === 'bmhp' ? 'Pcs' : 'Tablet');
    const stok = Math.max(
      0,
      Math.round(parseNumberCell(pickCell(row, ['stok', 'stock', 'qty', 'jumlah', 'sisa_stok']), 0))
    );
    const stokMinimal = Math.max(
      0,
      Math.round(
        parseNumberCell(
          pickCell(row, ['stok_minimal', 'stok_min', 'min_stok', 'minimal']),
          20
        )
      )
    );
    const hargaSatuan = Math.max(
      0,
      Math.round(
        parseNumberCell(
          pickCell(row, ['harga_satuan', 'harga_jual', 'harga_rp', 'harga', 'tarif', 'price']),
          0
        )
      )
    );
    const batchNo = pickString(row, ['no_batch', 'batch_no', 'batch']) || '-';
    const expiredDate = normalizeDateCell(
      pickCell(row, ['expired', 'expired_date', 'tgl_kadaluarsa', 'kadaluarsa', 'ed']),
      '2027-12-31'
    );

    validRows.push({
      kodeObat: kodeObat || undefined,
      namaObat,
      jenisItem,
      kategori,
      satuan,
      stok,
      stokMinimal,
      hargaSatuan,
      batchNo,
      expiredDate,
    });
  });

  return { validRows, warnings };
}

export function mapRowsToTariffs(
  records: Array<Record<string, unknown>>,
  defaultTarget: 'lab' | 'service' | 'bed' = 'service'
): {
  validRows: ImportedTariffRow[];
  warnings: string[];
} {
  const validRows: ImportedTariffRow[] = [];
  const warnings: string[] = [];

  records.forEach((row, index) => {
    const name = pickString(row, [
      'nama',
      'nama_layanan',
      'nama_pemeriksaan',
      'parameter',
      'layanan',
      'tindakan',
      'kamar',
    ]);
    const code = pickString(row, ['kode', 'kode_tarif', 'kode_lab', 'kode_layanan', 'kode_kamar', 'code']);
    if (!name && !code) {
      warnings.push(`Baris ${index + 2}: dilewati karena Kode dan Nama Tarif kosong.`);
      return;
    }

    const jenisRaw = pickString(row, ['jenis', 'tipe', 'target', 'kelompok']).toLowerCase();
    let target: 'lab' | 'service' | 'bed' = defaultTarget;
    if (jenisRaw.includes('lab')) target = 'lab';
    else if (jenisRaw.includes('kamar') || jenisRaw.includes('bed') || jenisRaw.includes('ranap')) target = 'bed';
    else if (jenisRaw.includes('layanan') || jenisRaw.includes('tindakan') || jenisRaw.includes('konsultasi') || jenisRaw.includes('service')) {
      target = 'service';
    }

    const category = pickString(row, ['kategori', 'category']) || undefined;
    const unit = pickString(row, ['satuan', 'unit']) || undefined;
    const reference = pickString(row, ['nilai_rujukan', 'rujukan']) || undefined;
    const harga = Math.max(
      0,
      Math.round(
        parseNumberCell(
          pickCell(row, ['harga', 'tarif', 'biaya', 'harga_rp', 'tarif_rp', 'price']),
          0
        )
      )
    );
    const aktifRaw = pickString(row, ['aktif', 'status']).toLowerCase();
    const aktif = aktifRaw === 'tidak' || aktifRaw === 'nonaktif' || aktifRaw === 'false' || aktifRaw === '0' ? false : true;

    validRows.push({
      target,
      code: code || undefined,
      name,
      category,
      unit,
      reference,
      harga,
      aktif,
    });
  });

  return { validRows, warnings };
}

export async function downloadPatientsExcel(patients: Patient[], templateOnly = false): Promise<void> {
  const header = [
    'No RM',
    'Nama Lengkap',
    'Bin / Nama Orang Tua',
    'NIK',
    'Tgl Lahir',
    'Gender',
    'No HP',
    'Alamat',
    'Gol Darah',
    'Alergi',
    'Penyakit Kronis',
    'No IHS',
  ].map((value) => ({ value, fontWeight: 'bold' as const }));

  const sampleRows = templateOnly
    ? [
        [
          '',
          'Siti Aminah',
          'H. Abdullah',
          '3201015005920001',
          '1992-05-10',
          'P',
          '081234567890',
          'Jl. Merdeka No. 12',
          'O',
          'Penisilin',
          'Hipertensi',
          '',
        ],
        [
          '',
          'Budi Santoso',
          'H. Mulyono',
          '3201011208850002',
          '1985-08-12',
          'L',
          '081398765432',
          'Jl. Melati No. 8',
          'A',
          '',
          '',
          '',
        ],
      ]
    : patients.map((p) => [
        p.noRm,
        p.fullName,
        p.parentName || '',
        p.nik,
        p.birthDate,
        p.gender,
        p.phone,
        p.address,
        p.bloodType,
        p.allergies.join(', '),
        p.chronicConditions.join(', '),
        p.ihsNumber || '',
      ]);

  const sheetData: SheetData = [header, ...sampleRows];
  await writeXlsxFile(sheetData, {
    sheet: 'Data Pasien',
    columns: [
      { width: 16 },
      { width: 26 },
      { width: 22 },
      { width: 18 },
      { width: 13 },
      { width: 9 },
      { width: 16 },
      { width: 28 },
      { width: 11 },
      { width: 20 },
      { width: 22 },
      { width: 16 },
    ],
  }).toFile(templateOnly ? 'Template_Import_Pasien.xlsx' : `Export_Pasien_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function downloadInventoryExcel(
  inventory: InventoryItem[],
  templateOnly = false
): Promise<void> {
  const header = [
    'Kode Obat',
    'Nama Obat / BMHP',
    'Jenis (obat/bmhp)',
    'Kategori',
    'Satuan',
    'Stok',
    'Stok Minimal',
    'Harga Satuan (Rp)',
    'No Batch',
    'Expired (YYYY-MM-DD)',
  ].map((value) => ({ value, fontWeight: 'bold' as const }));

  const sampleRows = templateOnly
    ? [
        [
          'OBT-NEW1',
          'Paracetamol 500 mg',
          'obat',
          'Analgesik & Antipiretik',
          'Tablet',
          200,
          30,
          1000,
          'BCH-2601',
          '2027-12-31',
        ],
        [
          'BMHP-NEW1',
          'Spuit 3 cc Steril',
          'bmhp',
          'BMHP & Alkes Habis Pakai',
          'Pcs',
          100,
          20,
          3500,
          'BCH-2602',
          '2028-06-30',
        ],
      ]
    : inventory.map((item) => [
        item.kodeObat,
        item.namaObat,
        item.jenisItem || 'obat',
        item.kategori,
        item.satuan,
        item.stok,
        item.stokMinimal,
        item.hargaSatuan,
        item.batchNo,
        item.expiredDate,
      ]);

  const sheetData: SheetData = [header, ...sampleRows];
  await writeXlsxFile(sheetData, {
    sheet: 'Obat & Harga',
    columns: [
      { width: 14 },
      { width: 28 },
      { width: 16 },
      { width: 24 },
      { width: 12 },
      { width: 10 },
      { width: 14 },
      { width: 18 },
      { width: 14 },
      { width: 20 },
    ],
  }).toFile(
    templateOnly
      ? 'Template_Import_Obat_Harga.xlsx'
      : `Export_Obat_Harga_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export async function downloadTariffsExcel(
  labCatalog: LabTestCatalogItem[],
  serviceTariffs: ServiceTariffItem[],
  beds: InpatientBed[]
): Promise<void> {
  const header = [
    'Jenis (lab/service/bed)',
    'Kode',
    'Nama Layanan / Parameter Lab / Kamar',
    'Kategori',
    'Satuan',
    'Nilai Rujukan',
    'Harga (Rp)',
    'Aktif (Ya/Tidak)',
  ].map((value) => ({ value, fontWeight: 'bold' as const }));

  const rows: SheetData = [
    header,
    ...labCatalog.map((l) => [
      'lab',
      l.kodeLab,
      l.namaPemeriksaan,
      l.kategori,
      l.satuan,
      l.nilaiRujukan,
      l.harga,
      l.aktif ? 'Ya' : 'Tidak',
    ]),
    ...serviceTariffs.map((s) => [
      'service',
      s.kodeLayanan,
      s.namaLayanan,
      s.kategori,
      '-',
      '-',
      s.harga,
      s.aktif ? 'Ya' : 'Tidak',
    ]),
    ...beds.map((b) => [
      'bed',
      b.kodeKamar,
      b.namaKamar,
      b.kelas,
      'Hari',
      '-',
      b.tarifPerHari,
      'Ya',
    ]),
  ];

  await writeXlsxFile(rows, {
    sheet: 'Tarif Harga Klinik',
    columns: [
      { width: 20 },
      { width: 14 },
      { width: 32 },
      { width: 20 },
      { width: 12 },
      { width: 18 },
      { width: 16 },
      { width: 14 },
    ],
  }).toFile(`Tarif_Harga_Klinik_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function escapeXml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSpreadsheetCell(raw: unknown): string {
  const s = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function isTraumaMedicalRecord(record: MedicalRecord): boolean {
  const code = String(record.icd10Code || '').trim().toUpperCase();
  if (/^[ST]\d/.test(code)) {
    return true;
  }
  const haystack = [
    record.icd10Name,
    record.subjective,
    record.objective,
    record.assessmentNote,
    record.planNote,
  ]
    .join(' ')
    .toLowerCase();
  return /\b(trauma|cedera|fraktur|patah\s*tulang|vulnus|laserasi|dislokasi|kll|kecelakaan|luka\s*bakar|luka\s*robek|luka\s*tusuk|memar|kontusio|hematoma|sprain|strain|benturan)\b/.test(
    haystack
  );
}

export function downloadMedicalRecordsXls(
  records: MedicalRecord[],
  patients: Patient[],
  filenamePrefix = 'Rekam_Medis_Klinik'
): void {
  const patientMap = new Map<string, Patient>();
  for (const p of patients) {
    patientMap.set(p.id, p);
  }

  const columns: Array<{ header: string; width: number }> = [
    { header: 'No', width: 38 },
    { header: 'ID Rekam Medis', width: 115 },
    { header: 'Tanggal Kunjungan', width: 118 },
    { header: 'No. RM', width: 95 },
    { header: 'Nama Pasien', width: 155 },
    { header: 'Bin / Nama Orang Tua', width: 130 },
    { header: 'NIK', width: 120 },
    { header: 'Tgl Lahir', width: 82 },
    { header: 'Gender', width: 52 },
    { header: 'No. HP', width: 105 },
    { header: 'Poli', width: 105 },
    { header: 'Dokter Pemeriksa', width: 145 },
    { header: 'Kasus Trauma', width: 82 },
    { header: 'Kode ICD-10', width: 78 },
    { header: 'Diagnosis (ICD-10)', width: 185 },
    { header: 'Subjektif (S / Keluhan)', width: 210 },
    { header: 'Objektif (O / Pemeriksaan)', width: 210 },
    { header: 'TD (mmHg)', width: 78 },
    { header: 'Nadi (x/mnt)', width: 72 },
    { header: 'Suhu (C)', width: 65 },
    { header: 'RR (x/mnt)', width: 68 },
    { header: 'SpO2 (%)', width: 65 },
    { header: 'Berat (kg)', width: 65 },
    { header: 'Tinggi (cm)', width: 70 },
    { header: 'Assessment (A)', width: 185 },
    { header: 'Plan & Terapi (P)', width: 205 },
    { header: 'Jumlah Resep', width: 78 },
    { header: 'Daftar Obat & Dosis', width: 240 },
    { header: 'Status Obat', width: 95 },
    { header: 'Foto Hasil Pemeriksaan', width: 110 },
    { header: 'Penanda Wilayah Tubuh', width: 220 },
    { header: 'Status SATUSEHAT', width: 105 },
    { header: 'ID Encounter SATUSEHAT', width: 145 },
  ];

  const colXml = columns
    .map((col) => `<Column ss:AutoFitWidth="0" ss:Width="${col.width}"/>`)
    .join('\n');

  const headerCells = columns
    .map(
      (col) =>
        `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${escapeXml(col.header)}</Data></Cell>`
    )
    .join('');

  const stringCell = (value: unknown) =>
    `<Cell ss:StyleID="sCell"><Data ss:Type="String">${escapeXml(
      sanitizeSpreadsheetCell(value)
    )}</Data></Cell>`;

  const numberCell = (value: number | undefined | null) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return `<Cell ss:StyleID="sNum"><Data ss:Type="Number">${value}</Data></Cell>`;
    }
    return `<Cell ss:StyleID="sCell"><Data ss:Type="String">-</Data></Cell>`;
  };

  const dataRowsXml = records
    .map((rec, idx) => {
      const pat = patientMap.get(rec.patientId);
      const traumaLabel = isTraumaMedicalRecord(rec) ? 'Ya' : 'Tidak';
      const rxSummary =
        rec.prescriptions.length > 0
          ? rec.prescriptions
              .map(
                (p) =>
                  `${p.drugName} (${p.dosage || '-'} | ${p.quantity} ${p.unit || ''} | ${
                    p.instructions || '-'
                  })`
              )
              .join('; ')
          : '-';
      const photoSummary =
        rec.examPhotos && rec.examPhotos.length > 0
          ? `${rec.examPhotos.length} foto (${rec.examPhotos.map((p) => p.title).join(', ')})`
          : '-';
      const bodyMarkerSummary =
        rec.bodyMarkers && rec.bodyMarkers.length > 0
          ? rec.bodyMarkers
              .map(
                (m, mIdx) =>
                  `#${mIdx + 1} ${m.regionLabel} [${m.view === 'front' ? 'Depan' : 'Belakang'}] (${
                    m.findingType
                  })${m.note ? `: ${m.note}` : ''}`
              )
              .join('; ')
          : '-';

      const cells = [
        numberCell(idx + 1),
        stringCell(rec.id),
        stringCell(rec.visitDate.slice(0, 16).replace('T', ' ')),
        stringCell(pat?.noRm || '-'),
        stringCell(pat?.fullName || rec.patientId),
        stringCell(pat?.parentName || '-'),
        stringCell(pat?.nik || '-'),
        stringCell(pat?.birthDate || '-'),
        stringCell(pat?.gender || '-'),
        stringCell(pat?.phone || '-'),
        stringCell(rec.poli),
        stringCell(rec.doctorName),
        stringCell(traumaLabel),
        stringCell(rec.icd10Code),
        stringCell(rec.icd10Name),
        stringCell(rec.subjective),
        stringCell(rec.objective),
        stringCell(`${rec.vitals.systolic}/${rec.vitals.diastolic}`),
        numberCell(rec.vitals.heartRate),
        numberCell(rec.vitals.temperature),
        numberCell(rec.vitals.respiratoryRate),
        numberCell(rec.vitals.spo2),
        numberCell(rec.vitals.weightKg),
        numberCell(rec.vitals.heightCm),
        stringCell(rec.assessmentNote),
        stringCell(rec.planNote),
        numberCell(rec.prescriptions.length),
        stringCell(rxSummary),
        stringCell(rec.dispenseStatus === 'diserahkan' ? 'Sudah Diserahkan' : 'Menunggu Farmasi'),
        stringCell(photoSummary),
        stringCell(bodyMarkerSummary),
        stringCell(rec.satusehatStatus),
        stringCell(rec.satusehatEncounterId || '-'),
      ].join('');

      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Top"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
  </Style>
  <Style ss:ID="sHeader">
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0F766E" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0F172A"/>
   </Borders>
  </Style>
  <Style ss:ID="sCell">
   <Alignment ss:Vertical="Top" ss:WrapText="1"/>
  </Style>
  <Style ss:ID="sNum">
   <Alignment ss:Horizontal="Right" ss:Vertical="Top"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="Rekam Medis">
  <Table ss:ExpandedColumnCount="${columns.length}" ss:ExpandedRowCount="${records.length + 1}" x:FullColumns="1" x:FullRows="1">
   ${colXml}
   <Row ss:Height="24">${headerCells}</Row>
   ${dataRowsXml}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob(['\uFEFF', xml], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}

export function mapRowsToMedicalRecords(records: Array<Record<string, unknown>>): {
  validRows: ImportedMedicalRecordRow[];
  warnings: string[];
} {
  const validRows: ImportedMedicalRecordRow[] = [];
  const warnings: string[] = [];

  records.forEach((row, index) => {
    const patientName = pickString(row, [
      'nama_pasien',
      'nama_lengkap',
      'pasien',
      'nama',
      'patient_name',
    ]);
    const noRm = pickString(row, ['no_rm', 'norm', 'no_rekam_medis', 'rekam_medis', 'mrn']);
    if (patientName.length < 2 && !noRm) {
      warnings.push(
        `Baris ${index + 2}: dilewati karena Nama Pasien dan No. RM sama-sama kosong.`
      );
      return;
    }

    const id = pickString(row, ['id_rekam_medis', 'id_rm', 'record_id', 'id']) || undefined;
    const rawVisit = pickString(row, [
      'tanggal_kunjungan',
      'tgl_kunjungan',
      'tanggal',
      'tgl',
      'visit_date',
    ]);
    let visitDate = normalizeDateCell(
      pickCell(row, ['tanggal_kunjungan', 'tgl_kunjungan', 'tanggal', 'tgl', 'visit_date']),
      new Date().toISOString().slice(0, 10)
    );
    const timeMatch = rawVisit.match(/(\d{2}:\d{2})/);
    visitDate = `${visitDate}T${timeMatch ? `${timeMatch[1]}:00.000Z` : '09:00:00.000Z'}`;

    const nik = pickString(row, ['nik', 'no_ktp', 'ktp']).replace(/\s+/g, '');
    const parentName =
      pickString(row, [
        'bin_nama_orang_tua',
        'bin_binti',
        'bin',
        'binti',
        'nama_orang_tua',
        'orang_tua',
        'nama_ayah',
        'parent_name',
      ]) || undefined;
    const birthDate = normalizeDateCell(
      pickCell(row, ['tgl_lahir', 'tanggal_lahir', 'birth_date']),
      '1990-01-01'
    );
    const genderRaw = pickString(row, ['gender', 'jenis_kelamin', 'jk', 'l_p']).toUpperCase();
    const gender: 'L' | 'P' =
      genderRaw.startsWith('P') || genderRaw.startsWith('W') || genderRaw.startsWith('F')
        ? 'P'
        : 'L';
    const phone = pickString(row, ['no_hp', 'hp', 'telepon', 'telp', 'phone', 'wa']);
    const poli = pickString(row, ['poli', 'unit_poli', 'poliklinik']) || 'Poli Umum';
    const doctorName =
      pickString(row, ['dokter_pemeriksa', 'dokter', 'nama_dokter', 'doctor']) ||
      'dr. Pemeriksa Klinik';
    const icd10Code = (
      pickString(row, ['kode_icd_10', 'kode_icd10', 'icd10', 'icd_10', 'kode_diagnosis']) ||
      'Z00.0'
    ).toUpperCase();
    const icd10Name =
      pickString(row, ['diagnosis_icd_10', 'diagnosis', 'nama_diagnosis', 'diagnosa']) ||
      'Pemeriksaan Medis Umum';
    const subjective =
      pickString(row, [
        'subjektif_s_keluhan',
        'subjektif_s',
        'subjektif',
        'keluhan',
        'subjective',
        's',
      ]) || '-';
    const objective =
      pickString(row, [
        'objektif_o_pemeriksaan',
        'objektif_o',
        'objektif',
        'pemeriksaan_fisik',
        'objective',
        'o',
      ]) || 'Dalam batas wajar';

    const tdRaw = pickString(row, ['td_mmhg', 'tekanan_darah', 'td', 'bp']);
    const tdMatch = tdRaw.match(/(\d{2,3})\s*[/\\-]\s*(\d{2,3})/);
    const systolic = tdMatch
      ? Math.max(40, Math.min(280, Number(tdMatch[1])))
      : Math.round(parseNumberCell(pickCell(row, ['sistolik', 'systolic']), 120));
    const diastolic = tdMatch
      ? Math.max(30, Math.min(180, Number(tdMatch[2])))
      : Math.round(parseNumberCell(pickCell(row, ['diastolik', 'diastolic']), 80));

    const heartRate = Math.round(parseNumberCell(pickCell(row, ['nadi_x_mnt', 'nadi', 'hr']), 80));
    const temperature = Number(
      parseNumberCell(pickCell(row, ['suhu_c', 'suhu', 'temp']), 36.6).toFixed(1)
    );
    const respiratoryRate = Math.round(
      parseNumberCell(pickCell(row, ['rr_x_mnt', 'rr', 'nafas']), 18)
    );
    const spo2 = Math.round(parseNumberCell(pickCell(row, ['spo2', 'saturasi']), 98));
    const weightKg = Number(parseNumberCell(pickCell(row, ['berat_kg', 'bb', 'berat']), 60).toFixed(1));
    const heightCm = Math.round(
      parseNumberCell(pickCell(row, ['tinggi_cm', 'tb', 'tinggi']), 165)
    );

    const assessmentNote =
      pickString(row, ['assessment_a', 'assessment', 'asesmen', 'a']) ||
      `${icd10Code} ${icd10Name}`;
    const planNote =
      pickString(row, ['plan_terapi_p', 'plan_p', 'plan', 'rencana_terapi', 'terapi', 'p']) ||
      'Terapi sesuai indikasi klinis.';
    const prescriptionsSummary = pickString(row, [
      'daftar_obat_dosis',
      'obat_diresepkan',
      'resep',
      'obat',
    ]);
    const ssRaw = pickString(row, ['status_satusehat', 'satusehat']).toLowerCase();
    const satusehatStatus: 'belum' | 'terkirim' | 'gagal' =
      ssRaw === 'terkirim' ? 'terkirim' : ssRaw === 'gagal' ? 'gagal' : 'belum';

    validRows.push({
      id,
      visitDate,
      noRm: noRm && noRm !== '-' ? noRm : undefined,
      patientName: patientName || `Pasien ${noRm}`,
      parentName: parentName && parentName !== '-' ? parentName : undefined,
      nik: nik && nik !== '-' ? nik : undefined,
      birthDate,
      gender,
      phone: phone && phone !== '-' ? phone : undefined,
      poli,
      doctorName,
      icd10Code,
      icd10Name,
      subjective,
      objective,
      systolic,
      diastolic,
      heartRate,
      temperature,
      respiratoryRate,
      spo2,
      weightKg,
      heightCm,
      assessmentNote,
      planNote,
      prescriptionsSummary:
        prescriptionsSummary && prescriptionsSummary !== '-' ? prescriptionsSummary : undefined,
      satusehatStatus,
    });
  });

  return { validRows, warnings };
}

export async function downloadMedicalRecordsTemplateXlsx(): Promise<void> {
  const header = [
    'Tanggal Kunjungan',
    'No. RM',
    'Nama Pasien',
    'Bin / Nama Orang Tua',
    'NIK',
    'Tgl Lahir',
    'Gender',
    'No. HP',
    'Poli',
    'Dokter Pemeriksa',
    'Kode ICD-10',
    'Diagnosis (ICD-10)',
    'Subjektif (S / Keluhan)',
    'Objektif (O / Pemeriksaan)',
    'TD (mmHg)',
    'Nadi (x/mnt)',
    'Suhu (C)',
    'RR (x/mnt)',
    'SpO2 (%)',
    'Berat (kg)',
    'Tinggi (cm)',
    'Assessment (A)',
    'Plan & Terapi (P)',
    'Daftar Obat & Dosis',
  ].map((value) => ({ value, fontWeight: 'bold' as const }));

  const sample: SheetData = [
    header,
    [
      '2026-12-09 09:30',
      'KW-2026-0001',
      'Budi Santoso',
      'H. Mulyono',
      '3201015005920001',
      '1992-05-15',
      'L',
      '081234567890',
      'Poli Umum',
      'dr. Aditya Pratama',
      'J06.9',
      'Infeksi Saluran Pernapasan Akut',
      'Demam 2 hari, batuk berdahak',
      'Faring hiperemis ringan',
      '120/80',
      82,
      37.8,
      20,
      98,
      68,
      170,
      'ISPA Akut',
      'Edukasi minum air hangat dan istirahat',
      'Paracetamol 500mg (3x1 sesudah makan); Ambroxol 30mg (3x1)',
    ],
  ];

  await writeXlsxFile(sample, {
    sheet: 'Template Import RM',
    columns: [
      { width: 18 },
      { width: 14 },
      { width: 22 },
      { width: 20 },
      { width: 18 },
      { width: 12 },
      { width: 8 },
      { width: 14 },
      { width: 14 },
      { width: 22 },
      { width: 12 },
      { width: 28 },
      { width: 28 },
      { width: 26 },
      { width: 12 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 22 },
      { width: 28 },
      { width: 32 },
    ],
  }).toFile('Template_Import_Rekam_Medis.xlsx');
}


