import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Minus,
  Package,
  Pill,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  DEFAULT_CLINIC_LOGO_URL,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import {
  getThermalPaperWidth,
  printPharmacySaleBluetooth,
  setThermalPaperWidth,
  type ThermalPaperWidth,
} from '../lib/bluetoothPrint.ts';
import {
  downloadInventoryExcel,
  mapRowsToInventory,
  parseSpreadsheetFile,
  type ImportedInventoryRow,
} from '../lib/excelImport.ts';
import type {
  BillingInvoice,
  ClinicSettings,
  DirectPharmacySale,
  InventoryItem,
  MedicalRecord,
  Patient,
} from '../types/clinic.ts';

interface PharmacyViewProps {
  inventory: InventoryItem[];
  records: MedicalRecord[];
  patients: Patient[];
  directSales: DirectPharmacySale[];
  settings: ClinicSettings;
  onInventoryUpdated: (items: InventoryItem[]) => void;
  onRecordUpdated: (rec: MedicalRecord) => void;
  onDirectSaleCompleted: (payload: {
    sale: DirectPharmacySale;
    inventory: InventoryItem[];
    invoice: BillingInvoice;
  }) => void;
}

function formatRupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

export const PharmacyView: React.FC<PharmacyViewProps> = ({
  inventory,
  records,
  patients,
  directSales,
  settings,
  onInventoryUpdated,
  onRecordUpdated,
  onDirectSaleCompleted,
}) => {
  const allowDirectSales = settings.featureFlags?.enableDirectPharmacySales !== false;
  const [subTab, setSubTab] = useState<'queue' | 'direct' | 'stock'>(
    allowDirectSales ? 'direct' : 'queue'
  );
  const [search, setSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<'all' | 'obat' | 'bmhp'>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [dispensingId, setDispensingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Direct OTC & BMHP Cart State
  const [cart, setCart] = useState<Array<{ item: InventoryItem; qty: number }>>([]);
  const [linkedPatientId, setLinkedPatientId] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [saleDiscount, setSaleDiscount] = useState(0);
  const [saleMethod, setSaleMethod] = useState<DirectPharmacySale['metodeBayar']>('Tunai');
  const [saleNote, setSaleNote] = useState('');
  const [submittingSale, setSubmittingSale] = useState(false);
  const [receiptSale, setReceiptSale] = useState<DirectPharmacySale | null>(null);
  const [receiptPaper, setReceiptPaper] = useState<'a4' | ThermalPaperWidth>(() => getThermalPaperWidth());
  const [btPrinting, setBtPrinting] = useState(false);

  // Add new drug / BMHP modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKode, setNewKode] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newJenisItem, setNewJenisItem] = useState<'obat' | 'bmhp'>('obat');
  const [newKategori, setNewKategori] = useState('Analgesik & Antipiretik');
  const [newSatuan, setNewSatuan] = useState('Tablet');
  const [newStok, setNewStok] = useState(100);
  const [newStokMin, setNewStokMin] = useState(25);
  const [newHarga, setNewHarga] = useState(1000);
  const [newBatch, setNewBatch] = useState('BCH-2601');
  const [newExpired, setNewExpired] = useState('2027-12-31');
  const [savingItem, setSavingItem] = useState(false);

  // Restock modal
  const [restockTarget, setRestockTarget] = useState<InventoryItem | null>(null);
  const [addStockQty, setAddStockQty] = useState(50);
  const [editPrice, setEditPrice] = useState(0);
  const [editBatch, setEditBatch] = useState('');
  const [editExpired, setEditExpired] = useState('');

  // Import Excel Obat, BMHP & Harga
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState<
    'update_price_add_stock' | 'update_price_set_stock' | 'skip'
  >('update_price_add_stock');
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState<ImportedInventoryRow[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const inventoryByName = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    for (const item of inventory) {
      map.set(item.namaObat.trim().toLowerCase(), item);
    }
    return map;
  }, [inventory]);

  const prescriptionRecords = useMemo(() => {
    return records
      .filter((r) => r.prescriptions && r.prescriptions.length > 0)
      .sort((a, b) => {
        const aDone = a.dispenseStatus === 'diserahkan' ? 1 : 0;
        const bDone = b.dispenseStatus === 'diserahkan' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.visitDate.localeCompare(a.visitDate);
      });
  }, [records]);

  const pendingRxCount = useMemo(
    () => prescriptionRecords.filter((r) => r.dispenseStatus !== 'diserahkan').length,
    [prescriptionRecords]
  );

  const dispensedRxCount = prescriptionRecords.length - pendingRxCount;

  const lowStockItems = useMemo(
    () => inventory.filter((i) => i.stok <= i.stokMinimal),
    [inventory]
  );

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      const jenis = item.jenisItem === 'bmhp' ? 'bmhp' : 'obat';
      if (itemTypeFilter !== 'all' && jenis !== itemTypeFilter) return false;
      if (lowStockOnly && item.stok > item.stokMinimal) return false;
      if (!q) return true;
      return (
        item.namaObat.toLowerCase().includes(q) ||
        item.kodeObat.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        item.batchNo.toLowerCase().includes(q)
      );
    });
  }, [inventory, search, lowStockOnly, itemTypeFilter]);

  const filteredPrescriptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return prescriptionRecords;
    return prescriptionRecords.filter((rec) => {
      const p = patientMap.get(rec.patientId);
      return (
        (p?.fullName || '').toLowerCase().includes(q) ||
        (p?.parentName || '').toLowerCase().includes(q) ||
        (p?.noRm || '').toLowerCase().includes(q) ||
        rec.doctorName.toLowerCase().includes(q) ||
        rec.prescriptions.some((rx) => rx.drugName.toLowerCase().includes(q))
      );
    });
  }, [prescriptionRecords, patientMap, search]);

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, c) => sum + c.item.hargaSatuan * c.qty, 0),
    [cart]
  );
  const cartTotal = Math.max(0, cartSubtotal - Math.max(0, Math.min(cartSubtotal, saleDiscount || 0)));

  const handleAddToCart = (item: InventoryItem) => {
    if (item.stok <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.item.id === item.id ? { ...c, qty: Math.min(item.stok, c.qty + 1) } : c
        );
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const handleUpdateCartQty = (invId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.item.id === invId
            ? { ...c, qty: Math.min(c.item.stok, Math.max(0, c.qty + delta)) }
            : c
        )
        .filter((c) => c.qty > 0)
    );
  };

  const handleSelectLinkedPatient = (pid: string) => {
    setLinkedPatientId(pid);
    const p = patientMap.get(pid);
    if (p) {
      setBuyerName(formatPatientFullWithBin(p));
      setBuyerPhone(p.phone || '');
    }
  };

  const handlePrintSaleBluetooth = async (sale: DirectPharmacySale) => {
    setBtPrinting(true);
    try {
      const width: ThermalPaperWidth = receiptPaper === '80' ? '80' : '58';
      setThermalPaperWidth(width);
      await printPharmacySaleBluetooth(sale, settings);
      setFeedback({ type: 'ok', text: `Struk ${sale.noStruk} terkirim ke printer Bluetooth.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencetak lewat printer Bluetooth.',
      });
    } finally {
      setBtPrinting(false);
    }
  };

  const handleCheckoutDirectSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setFeedback({ type: 'err', text: 'Keranjang masih kosong. Pilih obat atau BMHP dulu.' });
      return;
    }
    setSubmittingSale(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        sale: DirectPharmacySale;
        inventory: InventoryItem[];
        invoice: BillingInvoice;
      }>('/api/pharmacy/direct-sale', {
        method: 'POST',
        body: JSON.stringify({
          buyerName: buyerName.trim(),
          buyerPhone: buyerPhone.trim() || undefined,
          patientId: linkedPatientId || undefined,
          items: cart.map((c) => ({ inventoryId: c.item.id, qty: c.qty })),
          diskon: saleDiscount,
          metodeBayar: saleMethod,
          catatan: saleNote.trim() || undefined,
        }),
      });
      onDirectSaleCompleted(res);
      setCart([]);
      setLinkedPatientId('');
      setBuyerName('');
      setBuyerPhone('');
      setSaleDiscount(0);
      setSaleNote('');
      setReceiptSale(res.sale);
      setFeedback({
        type: 'ok',
        text: `Penjualan ${res.sale.noStruk} (${formatRupiah(res.sale.totalBayar)}) lunas. Stok & Akuntansi otomatis diperbarui.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses penjualan langsung apotek.',
      });
    } finally {
      setSubmittingSale(false);
    }
  };

  const handleDispense = async (recordId: string) => {
    setDispensingId(recordId);
    setFeedback(null);
    try {
      const res = await apiFetch<{ record: MedicalRecord; inventory: InventoryItem[] }>(
        `/api/pharmacy/dispense/${recordId}`,
        { method: 'POST' }
      );
      onRecordUpdated(res.record);
      onInventoryUpdated(res.inventory);
      setFeedback({
        type: 'ok',
        text: 'Resep berhasil diserahkan dan stok obat apotek otomatis diperbarui.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyerahkan resep.',
      });
    } finally {
      setDispensingId(null);
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);
    setFeedback(null);
    try {
      const created = await apiFetch<InventoryItem>('/api/pharmacy/items', {
        method: 'POST',
        body: JSON.stringify({
          kodeObat: newKode || undefined,
          namaObat: newNama,
          jenisItem: newJenisItem,
          kategori: newKategori,
          satuan: newSatuan,
          stok: newStok,
          stokMinimal: newStokMin,
          hargaSatuan: newHarga,
          batchNo: newBatch,
          expiredDate: newExpired,
        }),
      });
      onInventoryUpdated([created, ...inventory]);
      setShowAddModal(false);
      setNewKode('');
      setNewNama('');
      setFeedback({
        type: 'ok',
        text: `${created.jenisItem === 'bmhp' ? 'BMHP' : 'Obat'} "${created.namaObat}" ditambahkan ke inventori.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan item apotek.',
      });
    } finally {
      setSavingItem(false);
    }
  };

  const openRestock = (item: InventoryItem) => {
    setRestockTarget(item);
    setAddStockQty(50);
    setEditPrice(item.hargaSatuan);
    setEditBatch(item.batchNo);
    setEditExpired(item.expiredDate);
  };

  const handleSaveRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    setSavingItem(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<InventoryItem>(`/api/pharmacy/items/${restockTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          addStock: addStockQty,
          hargaSatuan: editPrice,
          batchNo: editBatch,
          expiredDate: editExpired,
        }),
      });
      onInventoryUpdated(inventory.map((i) => (i.id === updated.id ? updated : i)));
      setRestockTarget(null);
      setFeedback({
        type: 'ok',
        text: `Stok "${updated.namaObat}" diperbarui menjadi ${updated.stok} ${updated.satuan}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui stok obat.',
      });
    } finally {
      setSavingItem(false);
    }
  };

  const handleSelectInventoryExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    setImportFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapped = mapRowsToInventory(parsed.records);
      if (mapped.validRows.length === 0) {
        setImportRows([]);
        setImportWarnings(mapped.warnings);
        setImportError(
          'Tidak ditemukan baris obat/BMHP yang valid. Pastikan ada kolom "Nama Obat" atau "Nama".'
        );
        return;
      }
      setImportRows(mapped.validRows);
      setImportWarnings(mapped.warnings);
    } catch (err) {
      setImportRows([]);
      setImportWarnings([]);
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const handleConfirmImportInventory = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    setImportError('');
    setImportProgress('');
    const CHUNK_SIZE = 1500;
    const total = importRows.length;
    const totalBatches = Math.max(1, Math.ceil(total / CHUNK_SIZE));
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let latestInventory: InventoryItem[] = inventory;

    try {
      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx += 1) {
        const start = batchIdx * CHUNK_SIZE;
        const chunk = importRows.slice(start, start + CHUNK_SIZE);
        const isLast = batchIdx === totalBatches - 1;
        setImportProgress(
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
          errors: string[];
          inventory: InventoryItem[];
        }>('/api/pharmacy/import', {
          method: 'POST',
          body: JSON.stringify({
            mode: importMode,
            returnList: isLast,
            rows: chunk,
          }),
        });
        totalInserted += res.insertedCount || 0;
        totalUpdated += res.updatedCount || 0;
        totalSkipped += res.skippedCount || 0;
        if (isLast && Array.isArray(res.inventory)) {
          latestInventory = res.inventory;
        }
      }

      onInventoryUpdated(latestInventory);
      setShowImportModal(false);
      setImportRows([]);
      setImportFileName('');
      setImportWarnings([]);
      setFeedback({
        type: 'ok',
        text: `Import Excel obat & harga selesai: ${totalInserted.toLocaleString('id-ID')} item baru, ${totalUpdated.toLocaleString('id-ID')} diperbarui, ${totalSkipped.toLocaleString('id-ID')} dilewati.`,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal mengimpor data obat & harga.');
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Ringkasan Apotek */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Resep Menunggu</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {pendingRxCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Siap disiapkan &amp; diserahkan
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Resep Diserahkan</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {dispensedRxCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Total resep terlayani
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Item Obat</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {inventory.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Formularium aktif klinik
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stok Menipis</div>
          <div
            className={`mt-1 text-2xl font-display font-bold font-mono tabular-nums ${
              lowStockItems.length > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {lowStockItems.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Di bawah batas minimal
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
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
          {allowDirectSales && (
            <button
              type="button"
              onClick={() => setSubTab('direct')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'direct'
                  ? 'vista-primary-button'
                  : 'vista-aero-button text-slate-800 dark:text-slate-100'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Beli Obat &amp; BMHP (Tanpa Dokter)
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'queue'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            Antrean Resep ({pendingRxCount} Menunggu)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'stock'
                ? 'vista-primary-button'
                : 'vista-aero-button text-slate-800 dark:text-slate-100'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Inventori Obat &amp; BMHP ({inventory.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(subTab === 'direct' || subTab === 'stock') && (
            <div className="flex items-center gap-1">
              {[
                { id: 'all' as const, label: 'Semua' },
                { id: 'obat' as const, label: 'Obat' },
                { id: 'bmhp' as const, label: 'BMHP' },
              ].map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setItemTypeFilter(flt.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    itemTypeFilter === flt.id
                      ? 'vista-primary-button font-semibold'
                      : 'vista-aero-button text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={
                subTab === 'queue'
                  ? 'Cari pasien, dokter, atau obat resep...'
                  : 'Cari obat, BMHP, kode, batch...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {subTab === 'stock' && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                />
                Stok Menipis Saja
              </label>
              <button
                type="button"
                onClick={() => {
                  setImportError('');
                  setShowImportModal(true);
                }}
                className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Import Excel Obat &amp; Harga
              </button>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Obat / BMHP
              </button>
            </>
          )}
        </div>
      </div>

      {subTab === 'direct' && allowDirectSales ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Katalog Obat & BMHP Bebas */}
            <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Katalog Obat Bebas &amp; BMHP Habis Pakai
                </h3>
                <span className="text-xs text-slate-500 font-mono">
                  {filteredInventory.length} item tersedia
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {filteredInventory.map((item) => {
                  const inCart = cart.find((c) => c.item.id === item.id);
                  const isBmhp = item.jenisItem === 'bmhp';
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500">
                            {item.kodeObat} · {isBmhp ? 'BMHP' : 'Obat'}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              item.stok <= item.stokMinimal
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            Stok {item.stok} {item.satuan}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {item.namaObat}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.kategori}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatRupiah(item.hargaSatuan)} / {item.satuan}
                        </span>
                        <button
                          type="button"
                          disabled={item.stok <= 0}
                          onClick={() => handleAddToCart(item)}
                          className="vista-primary-button px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Plus className="w-3 h-3" />
                          {inCart ? `Keranjang (${inCart.qty})` : 'Keranjang'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Panel POS Checkout Tanpa Dokter */}
            <form
              onSubmit={handleCheckoutDirectSale}
              className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShoppingCart className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    Kasir Langsung Obat &amp; BMHP
                  </h3>
                  <span className="text-[11px] text-slate-500">Tanpa Antrean Dokter</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-0.5">
                      Tautkan Pasien Terdaftar (Opsional)
                    </label>
                    <select
                      value={linkedPatientId}
                      onChange={(e) => handleSelectLinkedPatient(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="">-- Pembeli Umum / Tanpa Rekam Medis --</option>
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.noRm} — {formatPatientFullWithBin(p)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-0.5">
                        Nama Pembeli
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Nama pembeli..."
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-0.5">
                        No. HP / WA (Opsional)
                      </label>
                      <input
                        type="tel"
                        placeholder="08..."
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Daftar Item Keranjang */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {cart.length === 0 ? (
                    <div className="py-6 text-center text-slate-500">
                      Pilih Obat atau BMHP dari katalog di sebelah kiri.
                    </div>
                  ) : (
                    cart.map(({ item, qty }) => (
                      <div key={item.id} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {item.namaObat}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {formatRupiah(item.hargaSatuan)} × {qty} ={' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {formatRupiah(item.hargaSatuan * qty)}
                            </strong>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleUpdateCartQty(item.id, -1)}
                            className="vista-aero-button p-1 rounded cursor-pointer"
                            aria-label="Kurangi"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-7 text-center font-mono font-bold">{qty}</span>
                          <button
                            type="button"
                            disabled={qty >= item.stok}
                            onClick={() => handleUpdateCartQty(item.id, 1)}
                            className="vista-aero-button p-1 rounded cursor-pointer disabled:opacity-40"
                            aria-label="Tambah"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateCartQty(item.id, -qty)}
                            className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                            aria-label="Hapus item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-0.5">
                      Diskon (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={cartSubtotal}
                      value={saleDiscount}
                      onChange={(e) => setSaleDiscount(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-0.5">
                      Metode Bayar
                    </label>
                    <select
                      value={saleMethod}
                      onChange={(e) =>
                        setSaleMethod(e.target.value as DirectPharmacySale['metodeBayar'])
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS</option>
                      <option value="Transfer Bank">Transfer Bank</option>
                    </select>
                  </div>
                </div>

                <input
                  type="text"
                  placeholder="Catatan tambahan (opsional)..."
                  value={saleNote}
                  onChange={(e) => setSaleNote(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Total Pembayaran
                  </span>
                  <span className="font-display font-bold font-mono tabular-nums text-lg text-teal-700 dark:text-teal-400">
                    {formatRupiah(cartTotal)}
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submittingSale || cart.length === 0}
                  className="vista-primary-button w-full py-2.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingSale ? 'Memproses...' : 'Bayar & Cetak Struk'}
                </button>
              </div>
            </form>
          </div>

          {/* Riwayat Penjualan Langsung */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span>Riwayat Beli Obat &amp; BMHP Tanpa Dokter ({directSales.length})</span>
              <span className="font-mono text-slate-500">Otomatis sinkron Kasir &amp; Akuntansi</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-4">No. Struk &amp; Waktu</th>
                    <th className="py-2 px-4">Pembeli</th>
                    <th className="py-2 px-4">Item Obat / BMHP</th>
                    <th className="py-2 px-4 text-right">Total Bayar</th>
                    <th className="py-2 px-4 text-right">Struk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {directSales.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        Belum ada transaksi beli obat / BMHP tanpa dokter.
                      </td>
                    </tr>
                  ) : (
                    directSales.map((ds) => (
                      <tr key={ds.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ds.noStruk}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {new Date(ds.createdAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ds.buyerName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {ds.patientNoRm ? `${ds.patientNoRm} · ` : ''}
                            {ds.metodeBayar}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                          {ds.items.map((it) => `${it.namaItem} (${it.qty} ${it.satuan})`).join(', ')}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400">
                          {formatRupiah(ds.totalBayar)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setReceiptSale(ds)}
                            className="vista-aero-button px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Struk
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : subTab === 'queue' ? (
        <div className="space-y-3">
          {filteredPrescriptions.length === 0 ? (
            <div className="p-8 text-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
              Belum ada resep dokter yang sesuai pencarian.
            </div>
          ) : (
            filteredPrescriptions.map((rec) => {
              const patient = patientMap.get(rec.patientId);
              const isDone = rec.dispenseStatus === 'diserahkan';
              const estTotal = rec.prescriptions.reduce((sum, rx) => {
                const inv = inventoryByName.get(rx.drugName.trim().toLowerCase());
                return sum + (inv ? inv.hargaSatuan * rx.quantity : 0);
              }, 0);

              return (
                <div
                  key={rec.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <span>{patient ? formatPatientFullWithBin(patient) : 'Pasien'}</span>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          · {patient?.noRm || '-'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {rec.poli} · {rec.doctorName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(rec.visitDate).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {rec.icd10Code ? ` · Dx ${rec.icd10Code}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-semibold ${
                          isDone
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isDone
                          ? `Sudah Diserahkan (${rec.dispensedBy || 'Apotek'})`
                          : 'Menunggu Penyerahan'}
                      </span>

                      {!isDone && (
                        <button
                          type="button"
                          disabled={dispensingId === rec.id}
                          onClick={() => void handleDispense(rec.id)}
                          className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {dispensingId === rec.id
                            ? 'Memproses...'
                            : 'Serahkan Obat & Potong Stok'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-3 font-medium">Nama Obat</th>
                          <th className="py-1.5 px-3 font-medium">Dosis &amp; Aturan Pakai</th>
                          <th className="py-1.5 px-3 text-right font-medium">Jml Resep</th>
                          <th className="py-1.5 px-3 text-right font-medium">Stok Gudang</th>
                          <th className="py-1.5 pl-3 text-right font-medium">Subtotal Est.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {rec.prescriptions.map((rx) => {
                          const inv = inventoryByName.get(rx.drugName.trim().toLowerCase());
                          const stokCukup = inv ? inv.stok >= rx.quantity : true;
                          return (
                            <tr key={rx.id}>
                              <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                                {rx.drugName}
                              </td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                {rx.dosage} · {rx.instructions}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                {rx.quantity} {rx.unit}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums ${
                                  inv
                                    ? stokCukup
                                      ? 'text-slate-700 dark:text-slate-300'
                                      : 'text-red-600 dark:text-red-400 font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                {inv ? `${inv.stok} ${inv.satuan}` : 'Non-stok'}
                              </td>
                              <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {inv ? formatRupiah(inv.hargaSatuan * rx.quantity) : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {estTotal > 0 && (
                    <div className="flex justify-end text-xs text-slate-600 dark:text-slate-300 pt-1">
                      Estimasi Biaya Obat:{' '}
                      <span className="ml-1.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatRupiah(estTotal)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Kode</th>
                  <th className="py-2.5 px-4">Nama Obat &amp; Kategori</th>
                  <th className="py-2.5 px-4 text-right">Stok / Min</th>
                  <th className="py-2.5 px-4 text-right">Harga Satuan</th>
                  <th className="py-2.5 px-4">Batch &amp; Exp</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredInventory.map((item) => {
                  const isLow = item.stok <= item.stokMinimal;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                        {item.kodeObat}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {item.namaObat}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {item.kategori} · {item.satuan}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div
                          className={`font-semibold inline-flex items-center gap-1 ${
                            isLow
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                          {item.stok} {item.satuan}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Min {item.stokMinimal}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatRupiah(item.hargaSatuan)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <div>{item.batchNo}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Exp {item.expiredDate}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openRestock(item)}
                          className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                        >
                          + Restok / Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah Obat Baru */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Tambah Item Obat Baru
              </span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateItem} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jenis Item
                  </label>
                  <select
                    value={newJenisItem}
                    onChange={(e) => setNewJenisItem(e.target.value as 'obat' | 'bmhp')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="obat">Obat / Farmasi</option>
                    <option value="bmhp">BMHP / Alkes Habis Pakai</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode Item
                  </label>
                  <input
                    type="text"
                    placeholder="Otomatis jika kosong"
                    value={newKode}
                    onChange={(e) => setNewKode(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Obat / BMHP
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kasa Steril / Ibuprofen 400 mg"
                    value={newNama}
                    onChange={(e) => setNewNama(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Farmakologi / BMHP
                  </label>
                  <input
                    type="text"
                    value={newKategori}
                    onChange={(e) => setNewKategori(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Satuan Kemasan
                  </label>
                  <select
                    value={newSatuan}
                    onChange={(e) => setNewSatuan(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {['Tablet', 'Kapsul', 'Kaplet', 'Botol', 'Tube', 'Sachet', 'Ampul', 'Pcs', 'Box', 'Strip'].map(
                      (u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Awal
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newStok}
                    onChange={(e) => setNewStok(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Minimal
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newStokMin}
                    onChange={(e) => setNewStokMin(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newHarga}
                    onChange={(e) => setNewHarga(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Batch
                  </label>
                  <input
                    type="text"
                    value={newBatch}
                    onChange={(e) => setNewBatch(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Kedaluwarsa
                  </label>
                  <input
                    type="date"
                    value={newExpired}
                    onChange={(e) => setNewExpired(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingItem ? 'Menyimpan...' : 'Simpan Obat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Restok / Edit Obat */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Restok: {restockTarget.namaObat}
              </span>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveRestock} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Stok saat ini:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {restockTarget.stok} {restockTarget.satuan}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tambah Stok (+)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={addStockQty}
                    onChange={(e) => setAddStockQty(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editPrice}
                    onChange={(e) => setEditPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Batch
                  </label>
                  <input
                    type="text"
                    value={editBatch}
                    onChange={(e) => setEditBatch(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Expired Date
                  </label>
                  <input
                    type="date"
                    value={editExpired}
                    onChange={(e) => setEditExpired(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingItem ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Printable Struk Penjualan Langsung Apotek */}
      {receiptSale && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print-modal-backdrop">
          <div className="w-full max-w-md vista-window-frame rounded-xl overflow-hidden print-sheet-container">
            <div className="vista-titlebar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Struk Apotek — {receiptSale.noStruk}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Ukuran Kertas Struk"
                  value={receiptPaper}
                  onChange={(e) => {
                    const val = e.target.value as 'a4' | ThermalPaperWidth;
                    setReceiptPaper(val);
                    if (val === '58' || val === '80') {
                      setThermalPaperWidth(val);
                    }
                  }}
                  className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="58">Thermal 58mm</option>
                  <option value="80">Thermal 80mm</option>
                  <option value="a4">Kertas A4 / Biasa</option>
                </select>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-aero-button px-2.5 py-1 rounded text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Biasa
                </button>
                <button
                  type="button"
                  disabled={btPrinting}
                  onClick={() => void handlePrintSaleBluetooth(receiptSale)}
                  className="vista-primary-button px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {btPrinting ? '...' : 'Bluetooth'}
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptSale(null)}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              className={`print-sheet p-5 bg-white text-slate-900 space-y-3 text-xs ${
                receiptPaper === '58'
                  ? 'print-thermal-58 max-w-[270px] mx-auto p-3'
                  : receiptPaper === '80'
                    ? 'print-thermal-80 max-w-[340px] mx-auto p-4'
                    : ''
              }`}
            >
              <div className="text-center border-b border-slate-300 pb-2.5 flex flex-col items-center gap-1">
                <img
                  src={settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                  alt="Logo Klinik"
                  className="w-10 h-10 object-contain rounded"
                />
                <div className="font-display text-base font-bold">{settings.clinicName}</div>
                <div className="text-[11px] text-slate-600">
                  {settings.clinicAddress}, {settings.city} · Telp {settings.phone}
                </div>
                <div className="mt-1 font-semibold uppercase tracking-wide text-[11px]">
                  Struk Penjualan Obat &amp; BMHP (Tanpa Dokter)
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <div>
                  No. Struk: <strong className="font-mono">{receiptSale.noStruk}</strong>
                </div>
                <div className="text-right font-mono">
                  {new Date(receiptSale.createdAt).toLocaleString('id-ID')}
                </div>
                <div>
                  Pembeli: <strong>{receiptSale.buyerName}</strong>
                </div>
                <div className="text-right">
                  Petugas: <strong>{receiptSale.petugas}</strong>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[11px] border-t border-b border-slate-300">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-1.5">Item</th>
                    <th className="py-1.5 text-right">Qty</th>
                    <th className="py-1.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receiptSale.items.map((it, idx) => (
                    <tr key={`${it.inventoryId}-${idx}`}>
                      <td className="py-1.5">
                        <div className="font-medium">{it.namaItem}</div>
                        <div className="text-[10px] text-slate-500">
                          {it.jenisItem === 'bmhp' ? 'BMHP' : 'Obat'} · @{' '}
                          {formatRupiah(it.hargaSatuan)}
                        </div>
                      </td>
                      <td className="py-1.5 text-right font-mono">
                        {it.qty} {it.satuan}
                      </td>
                      <td className="py-1.5 text-right font-mono font-semibold">
                        {formatRupiah(it.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="space-y-1 text-right font-mono">
                <div>Subtotal: {formatRupiah(receiptSale.subtotal)}</div>
                {receiptSale.diskon > 0 && (
                  <div>Diskon: -{formatRupiah(receiptSale.diskon)}</div>
                )}
                <div className="text-sm font-bold text-slate-900">
                  TOTAL ({receiptSale.metodeBayar}): {formatRupiah(receiptSale.totalBayar)}
                </div>
              </div>

              <div className="pt-2 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-600">
                {settings.uiPreferences?.receiptFooterNote ||
                  'Terima kasih atas kunjungan Anda — Semoga lekas sembuh.'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Import Data Obat, BMHP & Harga dari Excel */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl vista-window-frame rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Import Data Obat, BMHP &amp; Harga (.xlsx / .xls / .csv · Unlimited)
              </span>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Template &amp; Ekspor Harga Obat/BMHP
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Kolom: Kode Obat, Nama Obat / BMHP (wajib), Jenis (obat/bmhp), Kategori, Satuan, Stok, Stok Minimal, Harga Satuan (Rp), No Batch, Expired.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadInventoryExcel(inventory, true)}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Template .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadInventoryExcel(inventory, false)}
                    className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                    Export Obat &amp; Harga .xlsx
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih File Excel (.xlsx, .xls, atau .csv — Unlimited baris)
                  </label>
                  <input
                    type="file"
                    accept=".xlsx,.xlsm,.xls,.csv"
                    onChange={(e) => void handleSelectInventoryExcel(e)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
                  />
                  {importFileName && (
                    <div className="text-[11px] text-slate-500 mt-1">
                      File: {importFileName} · {importRows.length.toLocaleString('id-ID')} item siap impor
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jika Kode / Nama Obat Sudah Ada
                  </label>
                  <select
                    value={importMode}
                    onChange={(e) =>
                      setImportMode(
                        e.target.value as
                          | 'update_price_add_stock'
                          | 'update_price_set_stock'
                          | 'skip'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="update_price_add_stock">
                      Perbarui Harga &amp; Tambahkan ke Stok Lama
                    </option>
                    <option value="update_price_set_stock">
                      Perbarui Harga &amp; Timpa Jumlah Stok Sesuai Excel
                    </option>
                    <option value="skip">Lewati item yang sudah ada</option>
                  </select>
                </div>
              </div>

              {importError && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                  {importError}
                </div>
              )}

              {importWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-semibold">
                    {importWarnings.length} baris dilewati saat pembacaan:
                  </div>
                  <div className="max-h-20 overflow-y-auto text-[11px]">
                    {importWarnings.slice(0, 8).map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {importRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 flex justify-between">
                    <span>Pratinjau Obat, BMHP &amp; Harga ({importRows.length} baris)</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      Menampilkan maks. 10 baris pertama
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-1.5 px-2.5">Kode</th>
                          <th className="py-1.5 px-2.5">Nama Obat / BMHP</th>
                          <th className="py-1.5 px-2.5">Jenis</th>
                          <th className="py-1.5 px-2.5">Satuan</th>
                          <th className="py-1.5 px-2.5 text-right">Stok</th>
                          <th className="py-1.5 px-2.5 text-right">Harga Satuan</th>
                          <th className="py-1.5 px-2.5">Expired</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {importRows.slice(0, 10).map((r, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500">
                              {r.kodeObat || '(Otomatis)'}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-white">
                              {r.namaObat}
                            </td>
                            <td className="py-1.5 px-2.5 uppercase">{r.jenisItem}</td>
                            <td className="py-1.5 px-2.5">{r.satuan}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                              {r.stok}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                              {formatRupiah(r.hargaSatuan)}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono">{r.expiredDate}</td>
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
                  onClick={() => setShowImportModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importing || importRows.length === 0}
                  onClick={() => void handleConfirmImportInventory()}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {importing
                    ? importProgress || 'Mengimpor...'
                    : `Import ${importRows.length.toLocaleString('id-ID')} Item & Harga`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
