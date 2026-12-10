import type {
  BillingInvoice,
  ClinicSettings,
  DirectPharmacySale,
  MedicalRecord,
  Patient,
  QueueEntry,
} from '../types/clinic.ts';
import { formatPatientBinLabel } from './patientFormat.ts';

export type ThermalPaperWidth = '58' | '80';

interface BleCharacteristicLike {
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleRemoteGattServerLike {
  connected: boolean;
  connect: () => Promise<BleRemoteGattServerLike>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  id: string;
  name?: string;
  gatt?: BleRemoteGattServerLike;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface WebBluetoothApi {
  requestDevice: (options: {
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }) => Promise<BleDeviceLike>;
}

const POS_OPTIONAL_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
];

const LS_PAPER_KEY = 'kw_thermal_paper_width';
const LS_DEVICE_NAME_KEY = 'kw_bt_printer_name';

let activeDevice: BleDeviceLike | null = null;
let activeCharacteristic: BleCharacteristicLike | null = null;

export function getThermalPaperWidth(): ThermalPaperWidth {
  if (typeof window === 'undefined') return '58';
  const saved = window.localStorage.getItem(LS_PAPER_KEY);
  return saved === '80' ? '80' : '58';
}

export function setThermalPaperWidth(width: ThermalPaperWidth): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LS_PAPER_KEY, width);
}

export function isBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'bluetooth' in navigator &&
    Boolean((navigator as Navigator & { bluetooth?: WebBluetoothApi }).bluetooth)
  );
}

export function getBluetoothPrinterStatus(): {
  supported: boolean;
  connected: boolean;
  deviceName: string;
  paperWidth: ThermalPaperWidth;
} {
  const savedName =
    typeof window !== 'undefined' ? window.localStorage.getItem(LS_DEVICE_NAME_KEY) || '' : '';
  const connected = Boolean(activeDevice?.gatt?.connected && activeCharacteristic);
  return {
    supported: isBluetoothSupported(),
    connected,
    deviceName: activeDevice?.name || (connected ? 'Printer Bluetooth' : savedName),
    paperWidth: getThermalPaperWidth(),
  };
}

export function disconnectBluetoothPrinter(): void {
  try {
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  } catch {
    // ignore disconnect errors
  }
  activeCharacteristic = null;
}

async function resolveWritableCharacteristic(device: BleDeviceLike): Promise<BleCharacteristicLike> {
  if (!device.gatt) {
    throw new Error('Perangkat Bluetooth tidak mendukung layanan GATT/BLE.');
  }
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const service of services) {
    try {
      const chars = await service.getCharacteristics();
      const writable =
        chars.find((c) => c.properties.writeWithoutResponse) ||
        chars.find((c) => c.properties.write);
      if (writable) {
        return writable;
      }
    } catch {
      // skip inaccessible characteristics
    }
  }
  throw new Error(
    'Characteristic tulis printer thermal (ESC/POS) tidak ditemukan. Pastikan printer BLE aktif atau gunakan mode Cetak Thermal via Printer Sistem.'
  );
}

export async function connectBluetoothPrinter(): Promise<string> {
  if (!isBluetoothSupported()) {
    throw new Error(
      'Browser/perangkat ini belum mendukung Web Bluetooth API. Gunakan Chrome/Edge/Chromium lewat localhost atau HTTPS, atau gunakan Cetak Printer Biasa / Thermal Sistem.'
    );
  }
  const bt = (navigator as Navigator & { bluetooth: WebBluetoothApi }).bluetooth;
  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: POS_OPTIONAL_SERVICES,
  });

  const char = await resolveWritableCharacteristic(device);
  activeDevice = device;
  activeCharacteristic = char;
  const label = device.name || 'Printer Thermal Bluetooth';
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LS_DEVICE_NAME_KEY, label);
  }
  device.addEventListener?.('gattserverdisconnected', () => {
    activeCharacteristic = null;
  });
  return label;
}

async function ensureConnectedCharacteristic(): Promise<BleCharacteristicLike> {
  if (activeDevice?.gatt?.connected && activeCharacteristic) {
    return activeCharacteristic;
  }
  if (activeDevice?.gatt) {
    try {
      const char = await resolveWritableCharacteristic(activeDevice);
      activeCharacteristic = char;
      return char;
    } catch {
      // fall through to new picker prompt
    }
  }
  await connectBluetoothPrinter();
  if (!activeCharacteristic) {
    throw new Error('Koneksi printer Bluetooth belum siap.');
  }
  return activeCharacteristic;
}

function cleanAscii(text: string): string {
  return String(text || '')
    .replace(/[—–]/g, '-')
    .replace(/[·•]/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function wrapTextLines(text: string, maxCols: number): string[] {
  const cleaned = cleanAscii(text).trim();
  if (!cleaned) return [];
  const paragraphs = cleaned.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w.length > maxCols ? w.slice(0, maxCols) : w;
      } else if (current.length + 1 + w.length <= maxCols) {
        current = `${current} ${w}`;
      } else {
        lines.push(current);
        current = w.length > maxCols ? w.slice(0, maxCols) : w;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function formatTwoColumnLine(left: string, right: string, maxCols: number): string {
  const l = cleanAscii(left).trim();
  const r = cleanAscii(right).trim();
  const minGap = 1;
  const availableLeft = Math.max(4, maxCols - r.length - minGap);
  const clippedLeft = l.length > availableLeft ? l.slice(0, availableLeft) : l;
  const spaces = Math.max(minGap, maxCols - clippedLeft.length - r.length);
  return `${clippedLeft}${' '.repeat(spaces)}${r}`;
}

class EscPosBuilder {
  private bytes: number[] = [];
  private readonly cols: number;

  constructor(paperWidth: ThermalPaperWidth) {
    this.cols = paperWidth === '80' ? 48 : 32;
    this.raw(0x1b, 0x40); // ESC @ Reset
  }

  private raw(...codes: number[]): this {
    this.bytes.push(...codes);
    return this;
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(0x1b, 0x61, n);
  }

  bold(on: boolean): this {
    return this.raw(0x1b, 0x45, on ? 1 : 0);
  }

  doubleSize(on: boolean): this {
    return this.raw(0x1d, 0x21, on ? 0x11 : 0x00);
  }

  textLine(text: string): this {
    const wrapped = wrapTextLines(text, this.cols);
    if (wrapped.length === 0) {
      this.bytes.push(0x0a);
      return this;
    }
    for (const line of wrapped) {
      for (let i = 0; i < line.length; i += 1) {
        this.bytes.push(line.charCodeAt(i) & 0x7f);
      }
      this.bytes.push(0x0a);
    }
    return this;
  }

  row(left: string, right: string): this {
    const line = formatTwoColumnLine(left, right, this.cols);
    for (let i = 0; i < line.length; i += 1) {
      this.bytes.push(line.charCodeAt(i) & 0x7f);
    }
    this.bytes.push(0x0a);
    return this;
  }

  hr(ch = '-'): this {
    return this.textLine(ch.repeat(this.cols));
  }

  feed(lines = 3): this {
    return this.raw(0x1b, 0x64, Math.max(1, lines));
  }

  cut(): this {
    return this.raw(0x1d, 0x56, 0x00);
  }

  clinicHeader(settings: ClinicSettings, subtitle?: string): this {
    this.align('center').bold(true).textLine(settings.clinicName.toUpperCase()).bold(false);
    if (settings.clinicAddress) {
      this.textLine(`${settings.clinicAddress}${settings.city ? `, ${settings.city}` : ''}`);
    }
    if (settings.phone) {
      this.textLine(`Telp ${settings.phone}`);
    }
    if (subtitle) {
      this.hr('=').bold(true).textLine(subtitle).bold(false);
    }
    this.hr('-').align('left');
    return this;
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

async function sendEscPosBytes(data: Uint8Array): Promise<void> {
  const char = await ensureConnectedCharacteristic();
  const chunkSize = 64;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const chunk = data.slice(offset, offset + chunkSize);
    if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) {
      await char.writeValueWithoutResponse(chunk);
    } else if (char.writeValueWithResponse) {
      await char.writeValueWithResponse(chunk);
    } else if (char.writeValue) {
      await char.writeValue(chunk);
    } else {
      throw new Error('Printer Bluetooth tidak menyediakan metode penulisan data.');
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function rp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export async function printTestBluetooth(settings: ClinicSettings): Promise<string> {
  const width = getThermalPaperWidth();
  const builder = new EscPosBuilder(width);
  builder
    .clinicHeader(settings, 'UJI CETAK PRINTER BLUETOOTH')
    .textLine(`Kertas: ${width} mm`)
    .textLine(`Waktu : ${new Date().toLocaleString('id-ID')}`)
    .hr('-')
    .align('center')
    .textLine('Koneksi Printer Bluetooth Berhasil!')
    .textLine(settings.uiPreferences?.receiptFooterNote || 'Terima kasih.')
    .feed(3)
    .cut();
  await sendEscPosBytes(builder.toUint8Array());
  return getBluetoothPrinterStatus().deviceName || 'Printer Bluetooth';
}

export async function printInvoiceBluetooth(
  invoice: BillingInvoice,
  settings: ClinicSettings,
  patient?: Patient | null
): Promise<void> {
  const width = getThermalPaperWidth();
  const b = new EscPosBuilder(width);
  const binLabel = formatPatientBinLabel(patient);

  b.clinicHeader(settings, 'KWITANSI PEMBAYARAN')
    .row('No', invoice.noKwitansi)
    .row('Tgl', new Date(invoice.createdAt).toLocaleString('id-ID'))
    .textLine(`Pasien : ${invoice.patientName}${binLabel ? ` (${binLabel})` : ''}`)
    .row('No RM', invoice.noRm)
    .row('Penjamin', `${invoice.penjamin} | ${invoice.metodeBayar}`)
    .hr('-');

  for (const it of invoice.items) {
    b.textLine(it.deskripsi);
    b.row(`  ${it.qty} x ${rp(it.hargaSatuan)}`, rp(it.subtotal));
  }

  b.hr('-');
  if (invoice.diskon > 0) {
    b.row('Diskon', `-${rp(invoice.diskon)}`);
  }
  b.bold(true)
    .row('TOTAL', rp(invoice.totalTagihan))
    .row('STATUS', invoice.status === 'lunas' ? 'LUNAS' : 'BELUM LUNAS')
    .bold(false)
    .hr('-')
    .textLine(`Kasir: ${invoice.cashierName || 'Kasir'}`)
    .align('center')
    .textLine(
      settings.uiPreferences?.receiptFooterNote ||
        'Terima kasih atas kepercayaan Anda.'
    )
    .feed(3)
    .cut();

  await sendEscPosBytes(b.toUint8Array());
}

export async function printPharmacySaleBluetooth(
  sale: DirectPharmacySale,
  settings: ClinicSettings
): Promise<void> {
  const width = getThermalPaperWidth();
  const b = new EscPosBuilder(width);

  b.clinicHeader(settings, 'STRUK APOTEK')
    .row('Struk', sale.noStruk)
    .row('Waktu', new Date(sale.createdAt).toLocaleString('id-ID'))
    .textLine(`Pembeli: ${sale.buyerName}`)
    .textLine(`Petugas: ${sale.petugas}`)
    .hr('-');

  for (const it of sale.items) {
    b.textLine(it.namaItem);
    b.row(`  ${it.qty} ${it.satuan} x ${rp(it.hargaSatuan)}`, rp(it.subtotal));
  }

  b.hr('-').row('Subtotal', rp(sale.subtotal));
  if (sale.diskon > 0) {
    b.row('Diskon', `-${rp(sale.diskon)}`);
  }
  b.bold(true)
    .row(`TOTAL (${sale.metodeBayar})`, rp(sale.totalBayar))
    .bold(false)
    .hr('-')
    .align('center')
    .textLine(
      settings.uiPreferences?.receiptFooterNote ||
        'Terima kasih — Semoga lekas sembuh.'
    )
    .feed(3)
    .cut();

  await sendEscPosBytes(b.toUint8Array());
}

export async function printQueueTicketBluetooth(
  entry: QueueEntry,
  settings: ClinicSettings,
  patient?: Patient | null
): Promise<void> {
  const width = getThermalPaperWidth();
  const b = new EscPosBuilder(width);
  const binLabel = formatPatientBinLabel(patient);

  b.clinicHeader(settings, 'TIKET ANTREAN PASIEN')
    .align('center')
    .doubleSize(true)
    .bold(true)
    .textLine(entry.queueNumber)
    .doubleSize(false)
    .bold(false)
    .textLine(entry.poli)
    .hr('-')
    .align('left')
    .textLine(`Nama   : ${entry.patientName}${binLabel ? ` (${binLabel})` : ''}`)
    .row('Kode', entry.bookingCode)
    .row('No RM', patient?.noRm || '-')
    .row('Daftar', new Date(entry.registeredAt).toLocaleTimeString('id-ID'))
    .hr('-')
    .align('center')
    .textLine('Mohon menunggu panggilan di ruang tunggu.')
    .feed(3)
    .cut();

  await sendEscPosBytes(b.toUint8Array());
}

export async function printMedicalRecordSummaryBluetooth(
  record: MedicalRecord,
  patient: Patient | undefined,
  settings: ClinicSettings
): Promise<void> {
  const width = getThermalPaperWidth();
  const b = new EscPosBuilder(width);
  const binLabel = formatPatientBinLabel(patient);

  b.clinicHeader(settings, 'RINGKASAN KUNJUNGAN MEDIS')
    .row('No RM', patient?.noRm || '-')
    .textLine(`Pasien : ${patient?.fullName || record.patientId}${binLabel ? ` (${binLabel})` : ''}`)
    .row('Tgl', record.visitDate.slice(0, 16).replace('T', ' '))
    .textLine(`Poli   : ${record.poli}`)
    .textLine(`Dokter : ${record.doctorName}`)
    .hr('-')
    .textLine(
      `TTV: TD ${record.vitals.systolic}/${record.vitals.diastolic}, N ${record.vitals.heartRate}, S ${record.vitals.temperature}C`
    )
    .textLine(`Diagnosis: ${record.icd10Code} - ${record.icd10Name}`);

  if (record.prescriptions.length > 0) {
    b.hr('-').bold(true).textLine('Resep Obat:').bold(false);
    for (const rx of record.prescriptions) {
      b.textLine(`- ${rx.drugName} (${rx.quantity} ${rx.unit})`);
      if (rx.instructions) {
        b.textLine(`  ${rx.instructions}`);
      }
    }
  }

  if (record.planNote) {
    b.hr('-').textLine(`Anjuran: ${record.planNote}`);
  }

  b.hr('-')
    .align('center')
    .textLine(settings.uiPreferences?.receiptFooterNote || 'Semoga lekas sembuh.')
    .feed(3)
    .cut();

  await sendEscPosBytes(b.toUint8Array());
}
