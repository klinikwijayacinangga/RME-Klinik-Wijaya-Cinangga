import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Download,
  Landmark,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DEFAULT_CLINIC_LOGO_URL } from '../lib/patientFormat.ts';
import type {
  AccountingCategory,
  AccountingEntry,
  AccountingEntryType,
  BillingInvoice,
  ClinicAccount,
  ClinicSettings,
  DailyStaffFeeEntry,
  TaxSettings,
} from '../types/clinic.ts';

interface AccountingViewProps {
  accountingEntries: AccountingEntry[];
  taxSettings: TaxSettings;
  staffFeeLogs: DailyStaffFeeEntry[];
  invoices: BillingInvoice[];
  currentUser: ClinicAccount;
  settings: ClinicSettings;
  onAccountingUpdated: (entries: AccountingEntry[], tax: TaxSettings) => void;
}

const CATEGORIES: AccountingCategory[] = [
  'Layanan Klinik',
  'Gaji & Jasa Karyawan',
  'Pembelian Obat & Alkes',
  'Operasional & Utilitas',
  'Setoran Pajak',
  'Lainnya',
];

function formatRp(val: number): string {
  return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  accountingEntries,
  taxSettings,
  staffFeeLogs,
  invoices,
  currentUser,
  settings,
  onAccountingUpdated,
}) => {
  const isServerAdmin = currentUser.role === 'server_admin';
  const [subTab, setSubTab] = useState<'ledger' | 'payroll' | 'tax'>('ledger');
  const [monthFilter, setMonthFilter] = useState<string>(new Date().toISOString().slice(0, 7));
  const [typeFilter, setTypeFilter] = useState<'all' | AccountingEntryType>('all');
  const [catFilter, setCatFilter] = useState<'all' | AccountingCategory>('all');
  const [search, setSearch] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [savingTax, setSavingTax] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Tax Settings Draft
  const [npwpKlinik, setNpwpKlinik] = useState(taxSettings.npwpKlinik);
  const [namaWajibPajak, setNamaWajibPajak] = useState(taxSettings.namaWajibPajak);
  const [pphFinalPersen, setPphFinalPersen] = useState(taxSettings.pphFinalPersen);
  const [pph21Persen, setPph21Persen] = useState(taxSettings.pph21Persen);
  const [ppnPersen, setPpnPersen] = useState(taxSettings.ppnPersen);

  // Add Entry Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTanggal, setNewTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [newTipe, setNewTipe] = useState<AccountingEntryType>('pengeluaran');
  const [newKategori, setNewKategori] = useState<AccountingCategory>('Operasional & Utilitas');
  const [newDeskripsi, setNewDeskripsi] = useState('');
  const [newNominal, setNewNominal] = useState(100000);
  const [newMetode, setNewMetode] = useState<AccountingEntry['metode']>('Tunai');
  const [savingEntry, setSavingEntry] = useState(false);

  const periodEntries = useMemo(() => {
    return accountingEntries.filter((e) =>
      monthFilter ? e.tanggal.startsWith(monthFilter) : true
    );
  }, [accountingEntries, monthFilter]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodEntries
      .filter((e) => {
        if (typeFilter !== 'all' && e.tipe !== typeFilter) return false;
        if (catFilter !== 'all' && e.kategori !== catFilter) return false;
        if (!q) return true;
        return (
          e.deskripsi.toLowerCase().includes(q) ||
          e.kategori.toLowerCase().includes(q) ||
          e.petugas.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [periodEntries, typeFilter, catFilter, search]);

  const periodFeeLogs = useMemo(() => {
    return staffFeeLogs.filter((f) => (monthFilter ? f.tanggal.startsWith(monthFilter) : true));
  }, [staffFeeLogs, monthFilter]);

  const summary = useMemo(() => {
    const pemasukan = periodEntries
      .filter((e) => e.tipe === 'pemasukan')
      .reduce((s, e) => s + e.nominal, 0);
    const gajiLedger = periodEntries
      .filter((e) => e.tipe === 'pengeluaran' && e.kategori === 'Gaji & Jasa Karyawan')
      .reduce((s, e) => s + e.nominal, 0);
    const operasional = periodEntries
      .filter((e) => e.tipe === 'pengeluaran' && e.kategori !== 'Gaji & Jasa Karyawan')
      .reduce((s, e) => s + e.nominal, 0);
    const setoranPajakTercatat = periodEntries
      .filter((e) => e.tipe === 'pajak')
      .reduce((s, e) => s + e.nominal, 0);

    const totalGajiFeeDibayar = periodFeeLogs
      .filter((f) => f.statusBayar === 'dibayar')
      .reduce((s, f) => s + f.totalJasa, 0);
    const totalGajiFeeBelum = periodFeeLogs
      .filter((f) => f.statusBayar === 'belum_dibayar')
      .reduce((s, f) => s + f.totalJasa, 0);

    const estPphFinal = Math.round((pemasukan * taxSettings.pphFinalPersen) / 100);
    const dasarPph21 = Math.max(gajiLedger, totalGajiFeeDibayar);
    const estPph21 = Math.round((dasarPph21 * taxSettings.pph21Persen) / 100);
    const estPpn = Math.round((pemasukan * taxSettings.ppnPersen) / 100);
    const totalEstimasiPajak = estPphFinal + estPph21 + estPpn;

    const totalBeban = gajiLedger + operasional;
    const labaBersihSebelumSetoran = pemasukan - totalBeban - totalEstimasiPajak;
    const kasBersihSetelahSetoran = pemasukan - totalBeban - setoranPajakTercatat;

    return {
      pemasukan,
      gajiLedger,
      operasional,
      totalBeban,
      setoranPajakTercatat,
      totalGajiFeeDibayar,
      totalGajiFeeBelum,
      estPphFinal,
      estPph21,
      estPpn,
      totalEstimasiPajak,
      labaBersihSebelumSetoran,
      kasBersihSetelahSetoran,
    };
  }, [periodEntries, periodFeeLogs, taxSettings]);

  const handleSyncFromClinic = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        addedCount: number;
        accountingEntries: AccountingEntry[];
        taxSettings: TaxSettings;
      }>('/api/accounting/sync-from-clinic', { method: 'POST' });
      onAccountingUpdated(res.accountingEntries, res.taxSettings);
      setFeedback({
        type: 'ok',
        text:
          res.addedCount > 0
            ? `Sinkronisasi selesai: ${res.addedCount} transaksi Kasir Lunas & Pembayaran Jasa Karyawan dimasukkan ke Buku Kas.`
            : 'Semua kwitansi kasir lunas dan pembayaran jasa karyawan sudah tersinkron di Buku Kas.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan data kasir & gaji.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEntry(true);
    setFeedback(null);
    try {
      const created = await apiFetch<AccountingEntry>('/api/accounting/entries', {
        method: 'POST',
        body: JSON.stringify({
          tanggal: newTanggal,
          tipe: newTipe,
          kategori: newKategori,
          deskripsi: newDeskripsi,
          nominal: newNominal,
          metode: newMetode,
        }),
      });
      onAccountingUpdated([created, ...accountingEntries], taxSettings);
      setShowAddModal(false);
      setNewDeskripsi('');
      setFeedback({ type: 'ok', text: `Transaksi "${created.deskripsi}" tercatat di Buku Kas.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat transaksi.',
      });
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean }>(`/api/accounting/entries/${id}`, { method: 'DELETE' });
      onAccountingUpdated(
        accountingEntries.filter((e) => e.id !== id),
        taxSettings
      );
      setFeedback({ type: 'ok', text: 'Transaksi dihapus dari jurnal.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus transaksi.',
      });
    }
  };

  const handleSaveTaxSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isServerAdmin) return;
    setSavingTax(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<TaxSettings>('/api/accounting/tax-settings', {
        method: 'PUT',
        body: JSON.stringify({
          npwpKlinik,
          namaWajibPajak,
          pphFinalPersen,
          pph21Persen,
          ppnPersen,
        }),
      });
      onAccountingUpdated(accountingEntries, updated);
      setFeedback({ type: 'ok', text: 'Tarif pajak & NPWP klinik berhasil diperbarui.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan pajak.',
      });
    } finally {
      setSavingTax(false);
    }
  };

  const handleRecordTaxPayment = async () => {
    if (summary.totalEstimasiPajak <= 0) {
      setFeedback({ type: 'err', text: 'Belum ada nominal estimasi pajak terhitung pada periode ini.' });
      return;
    }
    setFeedback(null);
    try {
      const created = await apiFetch<AccountingEntry>('/api/accounting/entries', {
        method: 'POST',
        body: JSON.stringify({
          tanggal: new Date().toISOString().slice(0, 10),
          tipe: 'pajak',
          kategori: 'Setoran Pajak',
          deskripsi: `Setoran Pajak Periode ${monthFilter || 'Semua'} (PPh Final ${formatRp(summary.estPphFinal)} + PPh 21 ${formatRp(summary.estPph21)})`,
          nominal: summary.totalEstimasiPajak,
          metode: 'Transfer Bank',
        }),
      });
      onAccountingUpdated([created, ...accountingEntries], taxSettings);
      setFeedback({
        type: 'ok',
        text: `Setoran pajak ${formatRp(created.nominal)} berhasil dibukukan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membukukan setoran pajak.',
      });
    }
  };

  const handleExportCsv = () => {
    const headers = ['Tanggal', 'Tipe', 'Kategori', 'Deskripsi', 'Metode', 'Nominal', 'Petugas'];
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredEntries.map((e) =>
      [e.tanggal, e.tipe, e.kategori, e.deskripsi, e.metode, e.nominal, e.petugas]
        .map(esc)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `akuntansi-${monthFilter || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const paidInvoicesCount = useMemo(
    () => invoices.filter((i) => i.status === 'lunas').length,
    [invoices]
  );

  return (
    <div className="space-y-4">
      {/* KPI Keuangan Klinik */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Total Pemasukan</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatRp(summary.pemasukan)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {paidInvoicesCount} kwitansi lunas tersedia
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Gaji &amp; Jasa Karyawan</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatRp(summary.gajiLedger)}
          </div>
          <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
            Tertunggak SDM: {formatRp(summary.totalGajiFeeBelum)}
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Operasional &amp; Obat</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {formatRp(summary.operasional)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Stok obat, listrik, alkes</div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Estimasi Pajak Periode</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatRp(summary.totalEstimasiPajak)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            PPh Final {taxSettings.pphFinalPersen}% + PPh 21 {taxSettings.pph21Persen}%
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Laba Bersih (Est.)</div>
          <div
            className={`mt-1 text-xl font-display font-bold font-mono tabular-nums ${
              summary.labaBersihSebelumSetoran >= 0
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatRp(summary.labaBersihSebelumSetoran)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Setelah beban &amp; est. pajak</div>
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

      {/* Control Toolbar */}
      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ledger' as const, label: `Buku Kas (${filteredEntries.length})`, icon: BookOpen },
            { id: 'payroll' as const, label: `Rekap Gaji SDM (${periodFeeLogs.length})`, icon: Landmark },
            { id: 'tax' as const, label: 'Kalkulator & Tarif Pajak', icon: Calculator },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  subTab === t.id
                    ? 'vista-primary-button'
                    : 'vista-aero-button text-slate-800 dark:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">Periode:</label>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            {monthFilter && (
              <button
                type="button"
                onClick={() => setMonthFilter('')}
                className="text-xs text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Semua
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncFromClinic()}
            className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-800 dark:text-teal-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Menyinkronkan...' : 'Sinkron Kasir & Gaji'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Transaksi
          </button>
        </div>
      </div>

      {/* SubTab 1: Buku Kas & Jurnal Transaksi */}
      {subTab === 'ledger' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center gap-2 no-print">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | AccountingEntryType)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Tipe Jurnal</option>
              <option value="pemasukan">Pemasukan</option>
              <option value="pengeluaran">Pengeluaran</option>
              <option value="pajak">Setoran Pajak</option>
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | AccountingCategory)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Kategori</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari uraian transaksi..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Tipe &amp; Kategori</th>
                  <th className="py-2.5 px-4">Deskripsi Transaksi</th>
                  <th className="py-2.5 px-4">Metode / Petugas</th>
                  <th className="py-2.5 px-4 text-right">Nominal</th>
                  {isServerAdmin && <th className="py-2.5 px-4 text-right no-print">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isServerAdmin ? 6 : 5}
                      className="py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada catatan transaksi akuntansi pada filter periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {entry.tanggal}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            entry.tipe === 'pemasukan'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : entry.tipe === 'pajak'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {entry.tipe === 'pemasukan'
                            ? 'Pemasukan'
                            : entry.tipe === 'pajak'
                            ? 'Setoran Pajak'
                            : 'Pengeluaran'}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">{entry.kategori}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-900 dark:text-slate-100">
                        {entry.deskripsi}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                        {entry.metode} · {entry.petugas}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          entry.tipe === 'pemasukan'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : entry.tipe === 'pajak'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {entry.tipe === 'pemasukan' ? '+' : '-'} {formatRp(entry.nominal)}
                      </td>
                      {isServerAdmin && (
                        <td className="py-3 px-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            aria-label="Hapus entri"
                            className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab 2: Rekap Pembayaran Karyawan */}
      {subTab === 'payroll' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Rekap Pembayaran Jasa &amp; Gaji Karyawan ({monthFilter || 'Semua Periode'})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Terhubung langsung dengan entri jasa harian tenaga medis &amp; non-medis serta estimasi PPh 21 ({taxSettings.pph21Persen}%).
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums flex items-center gap-4">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Sudah Dibayar: {formatRp(summary.totalGajiFeeDibayar)}
              </span>
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                Belum Dibayar: {formatRp(summary.totalGajiFeeBelum)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Nama &amp; Profesi</th>
                  <th className="py-2.5 px-4 text-right">Bruto Jasa</th>
                  <th className="py-2.5 px-4 text-right">Est. PPh 21 ({taxSettings.pph21Persen}%)</th>
                  <th className="py-2.5 px-4 text-right">Take Home Pay</th>
                  <th className="py-2.5 px-4">Status Pembayaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {periodFeeLogs.map((f) => {
                  const pph21 = Math.round((f.totalJasa * taxSettings.pph21Persen) / 100);
                  const netPay = f.totalJasa - pph21;
                  return (
                    <tr key={f.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {f.tanggal} · {f.shift}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{f.nama}</div>
                        <div className="text-slate-500 dark:text-slate-400">{f.profesi}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatRp(f.totalJasa)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatRp(pph21)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatRp(netPay)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            f.statusBayar === 'dibayar'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-amber-700 dark:text-amber-400 font-semibold'
                          }
                        >
                          {f.statusBayar === 'dibayar' ? 'Dibayar' : 'Menunggu Pembayaran'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab 3: Kalkulator & Tarif Pajak */}
      {subTab === 'tax' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSaveTaxSettings}
            className="lg:col-span-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Konfigurasi NPWP &amp; Tarif Pajak Klinik
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                NPWP Klinik / Badan Usaha
              </label>
              <input
                type="text"
                disabled={!isServerAdmin}
                value={npwpKlinik}
                onChange={(e) => setNpwpKlinik(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Wajib Pajak
              </label>
              <input
                type="text"
                disabled={!isServerAdmin}
                value={namaWajibPajak}
                onChange={(e) => setNamaWajibPajak(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PPh Final (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={30}
                  disabled={!isServerAdmin}
                  value={pphFinalPersen}
                  onChange={(e) => setPphFinalPersen(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PPh 21 Jasa (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={35}
                  disabled={!isServerAdmin}
                  value={pph21Persen}
                  onChange={(e) => setPph21Persen(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PPN (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  disabled={!isServerAdmin}
                  value={ppnPersen}
                  onChange={(e) => setPpnPersen(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
            </div>
            {isServerAdmin && (
              <button
                type="submit"
                disabled={savingTax}
                className="vista-primary-button w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingTax ? 'Menyimpan...' : 'Simpan Pengaturan Pajak'}
              </button>
            )}
          </form>

          <div className="lg:col-span-7 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Simulasi &amp; Kewajiban Pajak ({monthFilter || 'Semua Periode'})
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  NPWP {taxSettings.npwpKlinik || '-'} · {taxSettings.namaWajibPajak}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRecordTaxPayment()}
                className="vista-primary-button px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Catat Setoran Pajak ke Buku Kas
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    PPh Final UMKM ({taxSettings.pphFinalPersen}% dari Omzet Bruto)
                  </div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    Dasar Omzet: {formatRp(summary.pemasukan)}
                  </div>
                </div>
                <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatRp(summary.estPphFinal)}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    PPh 21 Jasa Medis &amp; Karyawan ({taxSettings.pph21Persen}%)
                  </div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    Dasar Jasa Dibayarkan: {formatRp(Math.max(summary.gajiLedger, summary.totalGajiFeeDibayar))}
                  </div>
                </div>
                <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatRp(summary.estPph21)}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    PPN ({taxSettings.ppnPersen}%)
                  </div>
                  <div className="text-slate-500">Jasa pelayanan medis umumnya dibebaskan (0%)</div>
                </div>
                <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatRp(summary.estPpn)}
                </div>
              </div>

              <div className="pt-3 flex items-center justify-between text-sm">
                <span className="font-display font-bold text-slate-900 dark:text-white">
                  Total Estimasi Kewajiban Pajak
                </span>
                <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatRp(summary.totalEstimasiPajak)}
                </span>
              </div>
              <div className="pt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Total Setoran Pajak Sudah Dibukukan di Periode Ini</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRp(summary.setoranPajakTercatat)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Financial Summary Sheet */}
      <div className="hidden print:block print-sheet text-slate-900 text-xs space-y-4">
        <div className="border-b-2 border-slate-900 pb-3 flex items-center gap-3">
          <img
            src={settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
            alt="Logo Klinik"
            className="w-12 h-12 object-contain rounded shrink-0"
          />
          <div>
            <div className="text-base font-bold uppercase">{settings.clinicName}</div>
            <div>{settings.clinicAddress}, {settings.city} · Telp {settings.phone}</div>
            <div className="font-semibold mt-1">
              LAPORAN KEUANGAN, PENGGAJIAN &amp; PAJAK — PERIODE {monthFilter || 'SEMUA'}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-3 font-mono tabular-nums border p-3">
          <div>
            <div>Total Pemasukan</div>
            <div className="font-bold">{formatRp(summary.pemasukan)}</div>
          </div>
          <div>
            <div>Gaji &amp; Jasa SDM</div>
            <div className="font-bold">{formatRp(summary.gajiLedger)}</div>
          </div>
          <div>
            <div>Operasional</div>
            <div className="font-bold">{formatRp(summary.operasional)}</div>
          </div>
          <div>
            <div>Laba Bersih (Est.)</div>
            <div className="font-bold">{formatRp(summary.labaBersihSebelumSetoran)}</div>
          </div>
        </div>
        <table className="w-full border-collapse border border-slate-400">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 p-1.5 text-left">Tanggal</th>
              <th className="border border-slate-400 p-1.5 text-left">Kategori</th>
              <th className="border border-slate-400 p-1.5 text-left">Deskripsi</th>
              <th className="border border-slate-400 p-1.5 text-right">Nominal</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((e) => (
              <tr key={e.id}>
                <td className="border border-slate-400 p-1.5 font-mono">{e.tanggal}</td>
                <td className="border border-slate-400 p-1.5">{e.kategori}</td>
                <td className="border border-slate-400 p-1.5">{e.deskripsi}</td>
                <td className="border border-slate-400 p-1.5 text-right font-mono">
                  {e.tipe === 'pemasukan' ? '+' : '-'} {formatRp(e.nominal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Entry Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-lg vista-window-frame rounded-xl overflow-hidden vista-window-animate">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Catat Transaksi Akuntansi Klinik
              </span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddEntry} className="p-5 bg-white dark:bg-slate-900 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pemasukan', label: 'Pemasukan' },
                    { id: 'pengeluaran', label: 'Pengeluaran' },
                    { id: 'pajak', label: 'Setoran Pajak' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setNewTipe(t.id);
                      if (t.id === 'pemasukan') setNewKategori('Layanan Klinik');
                      if (t.id === 'pajak') setNewKategori('Setoran Pajak');
                      if (t.id === 'pengeluaran') setNewKategori('Operasional & Utilitas');
                    }}
                    className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      newTipe === t.id
                        ? 'vista-primary-button'
                        : 'vista-aero-button text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={newTanggal}
                    onChange={(e) => setNewTanggal(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Akun
                  </label>
                  <select
                    value={newKategori}
                    onChange={(e) => setNewKategori(e.target.value as AccountingCategory)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi / Keterangan Transaksi
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Pembelian stok obat PBF / Listrik PLN / Pembayaran jasa"
                  value={newDeskripsi}
                  onChange={(e) => setNewDeskripsi(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nominal (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step={500}
                    value={newNominal}
                    onChange={(e) => setNewNominal(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Metode Kas / Bank
                  </label>
                  <select
                    value={newMetode}
                    onChange={(e) => setNewMetode(e.target.value as AccountingEntry['metode'])}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Tunai">Tunai</option>
                    <option value="Transfer Bank">Transfer Bank</option>
                    <option value="QRIS">QRIS</option>
                    <option value="Autodebet / Potong">Autodebet / Potong</option>
                  </select>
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
                  disabled={savingEntry}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingEntry ? 'Menyimpan...' : 'Simpan Jurnal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
