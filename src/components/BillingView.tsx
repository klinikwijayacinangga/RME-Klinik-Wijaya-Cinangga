import React, { useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  FlaskConical,
  Pill,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  DEFAULT_CLINIC_LOGO_URL,
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import {
  getThermalPaperWidth,
  printInvoiceBluetooth,
  setThermalPaperWidth,
  type ThermalPaperWidth,
} from '../lib/bluetoothPrint.ts';
import type {
  BillingInvoice,
  ClinicSettings,
  InventoryItem,
  InvoiceLineItem,
  LabOrder,
  MedicalRecord,
  Patient,
  ServiceTariffItem,
} from '../types/clinic.ts';

interface BillingViewProps {
  invoices: BillingInvoice[];
  patients: Patient[];
  records: MedicalRecord[];
  inventory: InventoryItem[];
  labOrders: LabOrder[];
  serviceTariffs: ServiceTariffItem[];
  settings: ClinicSettings;
  onInvoicesUpdated: (invoices: BillingInvoice[]) => void;
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export const BillingView: React.FC<BillingViewProps> = ({
  invoices,
  patients,
  records,
  inventory,
  labOrders,
  serviceTariffs,
  settings,
  onInvoicesUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'belum_lunas' | 'lunas'>('all');
  const [showModal, setShowModal] = useState(false);
  const [printInvoice, setPrintInvoice] = useState<BillingInvoice | null>(null);
  const [printPaper, setPrintPaper] = useState<'a4' | ThermalPaperWidth>('a4');
  const [btPrinting, setBtPrinting] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const patientById = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients]
  );

  // New invoice form state
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || '');
  const [penjamin, setPenjamin] = useState<BillingInvoice['penjamin']>('Umum');
  const [metodeBayar, setMetodeBayar] = useState<BillingInvoice['metodeBayar']>('Tunai');
  const [diskon, setDiskon] = useState(0);
  const [markPaid, setMarkPaid] = useState(true);
  const [items, setItems] = useState<InvoiceLineItem[]>([
    {
      id: 'item-init-1',
      kategori: 'Konsultasi',
      deskripsi: 'Konsultasi Dokter Poli Umum',
      qty: 1,
      hargaSatuan: 50000,
      subtotal: 50000,
    },
  ]);
  const [saving, setSaving] = useState(false);

  const inventoryPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of inventory) {
      map.set(i.namaObat.trim().toLowerCase(), i.hargaSatuan);
    }
    return map;
  }, [inventory]);

  const totalPaidAmount = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'lunas')
        .reduce((sum, i) => sum + i.totalTagihan, 0),
    [invoices]
  );

  const unpaidList = useMemo(
    () => invoices.filter((i) => i.status === 'belum_lunas'),
    [invoices]
  );

  const totalUnpaidAmount = useMemo(
    () => unpaidList.reduce((sum, i) => sum + i.totalTagihan, 0),
    [unpaidList]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      const linked = patientById.get(inv.patientId);
      return (
        inv.noKwitansi.toLowerCase().includes(q) ||
        inv.patientName.toLowerCase().includes(q) ||
        (linked?.parentName || '').toLowerCase().includes(q) ||
        inv.noRm.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter, patientById]);

  const grossTotal = useMemo(
    () => items.reduce((sum, item) => sum + item.qty * item.hargaSatuan, 0),
    [items]
  );
  const netTotal = Math.max(0, grossTotal - diskon);

  const addLineItem = (
    kategori: InvoiceLineItem['kategori'],
    deskripsi: string,
    qty: number,
    hargaSatuan: number
  ) => {
    setItems((prev) => [
      ...prev,
      {
        id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kategori,
        deskripsi,
        qty,
        hargaSatuan,
        subtotal: qty * hargaSatuan,
      },
    ]);
  };

  const handlePullLatestRx = () => {
    const rec = records
      .filter((r) => r.patientId === selectedPatientId && r.prescriptions.length > 0)
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate))[0];

    if (!rec) {
      setFeedback({ type: 'err', text: 'Pasien ini belum memiliki resep obat pada EMR.' });
      return;
    }
    const pulled: InvoiceLineItem[] = rec.prescriptions.map((rx, idx) => {
      const price = inventoryPriceMap.get(rx.drugName.trim().toLowerCase()) ?? 2000;
      return {
        id: `bi-rx-${Date.now()}-${idx}`,
        kategori: 'Obat',
        deskripsi: `${rx.drugName} (${rx.quantity} ${rx.unit})`,
        qty: rx.quantity,
        hargaSatuan: price,
        subtotal: rx.quantity * price,
      };
    });
    setItems((prev) => [...prev, ...pulled]);
  };

  const handlePullLatestLab = () => {
    const lab = labOrders
      .filter((l) => l.patientId === selectedPatientId)
      .sort((a, b) => b.orderedAt.localeCompare(a.orderedAt))[0];

    if (!lab) {
      setFeedback({ type: 'err', text: 'Pasien ini belum memiliki order laboratorium.' });
      return;
    }
    if (lab.results.length > 0 && lab.results.some((r) => (r.harga || 0) > 0)) {
      const pulled: InvoiceLineItem[] = lab.results.map((r, idx) => ({
        id: `bi-lab-${Date.now()}-${idx}`,
        kategori: 'Laboratorium',
        deskripsi: `Lab: ${r.parameter} (${lab.noLab})`,
        qty: 1,
        hargaSatuan: r.harga || 0,
        subtotal: r.harga || 0,
      }));
      setItems((prev) => [...prev, ...pulled]);
      return;
    }
    const price =
      lab.totalHarga > 0
        ? lab.totalHarga
        : lab.results.reduce((s, r) => s + (r.harga || 0), 0) || 65000;
    addLineItem('Laboratorium', `${lab.panelName} (${lab.noLab})`, 1, price);
  };

  const updateItem = (
    id: string,
    field: keyof InvoiceLineItem,
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, [field]: value };
        next.subtotal = (Number(next.qty) || 0) * (Number(next.hargaSatuan) || 0);
        return next;
      })
    );
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      setFeedback({ type: 'err', text: 'Tambahkan minimal 1 item tagihan.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const normalized = items.map((i) => ({
        ...i,
        subtotal: i.qty * i.hargaSatuan,
      }));
      const created = await apiFetch<BillingInvoice>('/api/billing/invoices', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId,
          penjamin,
          items: normalized,
          diskon,
          metodeBayar,
          markPaid,
        }),
      });
      onInvoicesUpdated([created, ...invoices]);
      setShowModal(false);
      setFeedback({
        type: 'ok',
        text: `Kwitansi ${created.noKwitansi} (${formatRp(created.totalTagihan)}) tersimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat tagihan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (inv: BillingInvoice) => {
    setPayingId(inv.id);
    setFeedback(null);
    try {
      const updated = await apiFetch<BillingInvoice>(`/api/billing/invoices/${inv.id}/pay`, {
        method: 'PATCH',
        body: JSON.stringify({ metodeBayar: inv.metodeBayar }),
      });
      onInvoicesUpdated(invoices.map((i) => (i.id === updated.id ? updated : i)));
      setFeedback({ type: 'ok', text: `${updated.noKwitansi} berhasil ditandai Lunas.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses pelunasan.',
      });
    } finally {
      setPayingId(null);
    }
  };

  const handlePrintInvoiceBluetooth = async (inv: BillingInvoice) => {
    setBtPrinting(true);
    try {
      const linked = patientById.get(inv.patientId);
      const width: ThermalPaperWidth =
        printPaper === '80' || printPaper === '58' ? printPaper : getThermalPaperWidth();
      setThermalPaperWidth(width);
      await printInvoiceBluetooth(inv, settings, linked);
      setFeedback({ type: 'ok', text: `Kwitansi ${inv.noKwitansi} terkirim ke printer Bluetooth.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencetak lewat printer Bluetooth.',
      });
    } finally {
      setBtPrinting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Kasir */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pendapatan Lunas</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {formatRp(totalPaidAmount)}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Piutang / Belum Lunas ({unpaidList.length})
          </div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatRp(totalUnpaidAmount)}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Transaksi Kwitansi</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {invoices.length}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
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
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari No. Kwitansi, pasien, atau No. RM..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'belum_lunas' | 'lunas')}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="all">Semua Status</option>
            <option value="belum_lunas">Belum Lunas</option>
            <option value="lunas">Lunas</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedPatientId(patients[0]?.id || '');
            setDiskon(0);
            setShowModal(true);
          }}
          className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Buat Tagihan Kasir Baru
        </button>
      </div>

      {/* Tabel Tagihan */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4">No. Kwitansi &amp; Tgl</th>
                <th className="py-2.5 px-4">Pasien &amp; Penjamin</th>
                <th className="py-2.5 px-4">Rincian Item</th>
                <th className="py-2.5 px-4 text-right">Total Tagihan</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {inv.noKwitansi}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {new Date(inv.createdAt).toLocaleDateString('id-ID')}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {(() => {
                        const linked = patientById.get(inv.patientId);
                        return linked ? formatPatientFullWithBin(linked, inv.patientName) : inv.patientName;
                      })()}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{inv.noRm}</span> · {inv.penjamin} ·{' '}
                      {inv.metodeBayar}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs">
                    {inv.items.map((it) => it.deskripsi).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatRp(inv.totalTagihan)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold ${
                        inv.status === 'lunas'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {inv.status === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {inv.status === 'belum_lunas' && (
                        <button
                          type="button"
                          disabled={payingId === inv.id}
                          onClick={() => void handleMarkPaid(inv)}
                          className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Lunasi
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintInvoice(inv)}
                        className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Kwitansi
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Buat Tagihan Baru */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Receipt className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Kasir Klinik — Buat Tagihan &amp; Kwitansi
              </span>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateInvoice}
              className="p-5 bg-white dark:bg-slate-900 space-y-4 overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pasien
                  </label>
                  <select
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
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
                    Penjamin
                  </label>
                  <select
                    value={penjamin}
                    onChange={(e) => setPenjamin(e.target.value as BillingInvoice['penjamin'])}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Umum">Umum / Pribadi</option>
                    <option value="BPJS Kesehatan">BPJS Kesehatan</option>
                    <option value="Asuransi">Asuransi Rekanan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={metodeBayar}
                    onChange={(e) =>
                      setMetodeBayar(e.target.value as BillingInvoice['metodeBayar'])
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Tunai">Tunai</option>
                    <option value="QRIS">QRIS</option>
                    <option value="Transfer Bank">Transfer Bank</option>
                    <option value="Klaim BPJS">Klaim BPJS</option>
                  </select>
                </div>
              </div>

              {/* Tombol Tarik Otomatis & Tarif dari Pengaturan */}
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handlePullLatestRx}
                    className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    <Pill className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Tarik Resep Obat Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={handlePullLatestLab}
                    className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Tarik Hasil Lab Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => addLineItem('Tindakan', 'Item Tambahan', 1, 25000)}
                    className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    + Baris Kosong
                  </button>
                </div>

                {serviceTariffs.filter((s) => s.aktif).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {serviceTariffs
                      .filter((s) => s.aktif)
                      .map((srv) => {
                        const lineCat: InvoiceLineItem['kategori'] =
                          srv.kategori === 'Konsultasi' ? 'Konsultasi' : 'Tindakan';
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() =>
                              addLineItem(lineCat, srv.namaLayanan, 1, srv.harga)
                            }
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-teal-600 text-[11px] text-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            + {srv.namaLayanan}{' '}
                            <span className="font-mono text-teal-700 dark:text-teal-400">
                              ({formatRp(srv.harga)})
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2 px-2.5">Kategori</th>
                      <th className="py-2 px-2.5">Deskripsi Layanan / Obat</th>
                      <th className="py-2 px-2.5 w-16">Qty</th>
                      <th className="py-2 px-2.5 w-28">Harga (Rp)</th>
                      <th className="py-2 px-2.5 text-right">Subtotal</th>
                      <th className="py-2 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-1.5 px-2.5">
                          <select
                            value={item.kategori}
                            onChange={(e) => updateItem(item.id, 'kategori', e.target.value)}
                            className="px-1.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          >
                            {['Konsultasi', 'Obat', 'Laboratorium', 'Tindakan', 'Kamar Rawat'].map(
                              (k) => (
                                <option key={k} value={k}>
                                  {k}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={item.deskripsi}
                            onChange={(e) => updateItem(item.id, 'deskripsi', e.target.value)}
                            className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) => updateItem(item.id, 'qty', Number(e.target.value))}
                            className="w-16 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="number"
                            min={0}
                            value={item.hargaSatuan}
                            onChange={(e) =>
                              updateItem(item.id, 'hargaSatuan', Number(e.target.value))
                            }
                            className="w-28 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatRp(item.qty * item.hargaSatuan)}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                            className="text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">Diskon (Rp):</span>
                    <input
                      type="number"
                      min={0}
                      value={diskon}
                      onChange={(e) => setDiskon(Number(e.target.value))}
                      className="w-28 px-2 py-1 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markPaid}
                      onChange={(e) => setMarkPaid(e.target.checked)}
                    />
                    Tandai Langsung Lunas
                  </label>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500">Total Dibayar</div>
                  <div className="text-xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                    {formatRp(netTotal)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Tagihan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Kwitansi Kasir */}
      {printInvoice && (() => {
        const linkedPatient = patientById.get(printInvoice.patientId);
        const binLabel = linkedPatient ? formatPatientBinLabel(linkedPatient) : '';
        return (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print-modal-backdrop">
          <div className="w-full max-w-xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col print-sheet-container">
            <div className="vista-titlebar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pratinjau Kwitansi Resmi
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Ukuran Kertas Kwitansi"
                  value={printPaper}
                  onChange={(e) => {
                    const val = e.target.value as 'a4' | ThermalPaperWidth;
                    setPrintPaper(val);
                    if (val === '58' || val === '80') {
                      setThermalPaperWidth(val);
                    }
                  }}
                  className="px-2 py-1 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="a4">Kertas A4 / Biasa</option>
                  <option value="58">Thermal 58mm</option>
                  <option value="80">Thermal 80mm</option>
                </select>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Printer Biasa
                </button>
                <button
                  type="button"
                  disabled={btPrinting}
                  onClick={() => void handlePrintInvoiceBluetooth(printInvoice)}
                  className="vista-primary-button px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {btPrinting ? 'Mencetak...' : 'Bluetooth'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintInvoice(null)}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              className={`p-7 bg-white text-slate-900 overflow-y-auto space-y-4 text-xs print-sheet ${
                printPaper === '58'
                  ? 'print-thermal-58 max-w-[270px] mx-auto p-3'
                  : printPaper === '80'
                    ? 'print-thermal-80 max-w-[340px] mx-auto p-4'
                    : ''
              }`}
            >
              <div className="border-b-2 border-slate-800 pb-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <img
                    src={settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                    alt="Logo Klinik"
                    className="w-11 h-11 object-contain rounded shrink-0"
                  />
                  <div>
                    <h2 className="font-display text-base font-bold uppercase">
                      {settings.clinicName}
                    </h2>
                    <p>{settings.clinicAddress}, {settings.city}</p>
                    <p>Telp {settings.phone}</p>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-bold text-sm">KWITANSI PEMBAYARAN</div>
                  <div>{printInvoice.noKwitansi}</div>
                  <div>{printInvoice.status === 'lunas' ? 'LUNAS' : 'BELUM LUNAS'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  Telah Diterima Dari: <strong>{printInvoice.patientName}</strong>
                  {binLabel ? <span className="text-slate-600"> ({binLabel})</span> : null}
                </div>
                <div>No. RM: <strong className="font-mono">{printInvoice.noRm}</strong></div>
                <div>Penjamin: <strong>{printInvoice.penjamin}</strong></div>
                <div>Metode Bayar: <strong>{printInvoice.metodeBayar}</strong></div>
              </div>

              <table className="w-full border border-slate-300 border-collapse">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 py-1.5 px-2.5 text-left">Layanan / Obat</th>
                    <th className="border border-slate-300 py-1.5 px-2.5 text-right">Qty</th>
                    <th className="border border-slate-300 py-1.5 px-2.5 text-right">Harga</th>
                    <th className="border border-slate-300 py-1.5 px-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {printInvoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-300 py-1.5 px-2.5">{it.deskripsi}</td>
                      <td className="border border-slate-300 py-1.5 px-2.5 text-right font-mono">
                        {it.qty}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2.5 text-right font-mono">
                        {formatRp(it.hargaSatuan)}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2.5 text-right font-mono">
                        {formatRp(it.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between items-end pt-2">
                <div className="text-[11px] text-slate-600">
                  Dicetak: {new Date().toLocaleString('id-ID')}
                </div>
                <div className="text-right space-y-1">
                  {printInvoice.diskon > 0 && (
                    <div>Diskon: <span className="font-mono">{formatRp(printInvoice.diskon)}</span></div>
                  )}
                  <div className="text-sm font-bold">
                    Total Bayar:{' '}
                    <span className="font-mono">{formatRp(printInvoice.totalTagihan)}</span>
                  </div>
                </div>
              </div>

              <div className="pt-6 flex justify-between items-end gap-4">
                <p className="text-[11px] text-slate-600 italic max-w-xs">
                  {settings.uiPreferences?.receiptFooterNote ||
                    'Terima kasih atas kepercayaan Anda berobat di Klinik Wijaya.'}
                </p>
                <div className="text-center w-48 shrink-0">
                  <div>Kasir {settings.clinicName}</div>
                  <div className="h-12" />
                  <div className="font-bold underline">{printInvoice.cashierName || 'Kasir'}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
};
