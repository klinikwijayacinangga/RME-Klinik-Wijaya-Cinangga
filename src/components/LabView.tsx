import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  DEFAULT_CLINIC_LOGO_URL,
  formatPatientBinLabel,
  formatPatientFullWithBin,
} from '../lib/patientFormat.ts';
import type {
  ClinicSettings,
  LabCategory,
  LabOrder,
  LabResultRow,
  LabTestCatalogItem,
  Patient,
} from '../types/clinic.ts';

interface LabViewProps {
  labOrders: LabOrder[];
  labCatalog: LabTestCatalogItem[];
  patients: Patient[];
  settings: ClinicSettings;
  onLabOrdersUpdated: (orders: LabOrder[]) => void;
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function detectLabFlag(parameter: string, value: string): LabResultRow['flag'] {
  const clean = value.trim().toLowerCase();
  if (!clean) return 'Normal';
  if (clean.includes('reaktif') && !clean.includes('non')) return 'Reaktif';
  if (clean === 'positif' || clean === '+1' || clean === '+2' || clean === '+3') return 'Reaktif';
  if (clean.includes('negatif') || clean.includes('non-reaktif')) return 'Normal';

  const num = parseFloat(value.replace(',', '.'));
  if (Number.isNaN(num)) return 'Normal';

  const p = parameter.toLowerCase();
  if (p.includes('hemoglobin') || p.includes('(hb)')) {
    if (num < 12) return 'Rendah';
    if (num > 16.5) return 'Tinggi';
    return 'Normal';
  }
  if (p.includes('leukosit')) {
    if (num < 4000) return 'Rendah';
    if (num > 10000) return 'Tinggi';
    return 'Normal';
  }
  if (p.includes('trombosit')) {
    if (num < 150000) return 'Rendah';
    if (num > 450000) return 'Tinggi';
    return 'Normal';
  }
  if (p.includes('hematokrit')) {
    if (num < 37) return 'Rendah';
    if (num > 48) return 'Tinggi';
    return 'Normal';
  }
  if (p.includes('gula darah sewaktu') || p.includes('gds')) {
    return num >= 200 ? 'Tinggi' : 'Normal';
  }
  if (p.includes('puasa') || p.includes('gdp')) {
    if (num > 110) return 'Tinggi';
    if (num < 70) return 'Rendah';
    return 'Normal';
  }
  if (p.includes('kolesterol')) {
    return num >= 200 ? 'Tinggi' : 'Normal';
  }
  if (p.includes('trigliserida')) {
    return num >= 150 ? 'Tinggi' : 'Normal';
  }
  if (p.includes('asam urat')) {
    if (num > 7.0) return 'Tinggi';
    if (num < 3.0) return 'Rendah';
    return 'Normal';
  }
  return 'Normal';
}

export const LabView: React.FC<LabViewProps> = ({
  labOrders,
  labCatalog,
  patients,
  settings,
  onLabOrdersUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<LabOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<LabOrder | null>(null);

  // Individual test selection
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || '');
  const [catFilter, setCatFilter] = useState<'Semua' | LabCategory>('Semua');
  const [testSearch, setTestSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [fillNow, setFillNow] = useState(true);
  const [draftRows, setDraftRows] = useState<LabResultRow[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeCatalog = useMemo(() => labCatalog.filter((c) => c.aktif), [labCatalog]);
  const patientById = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients]
  );

  const filteredCatalog = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    return activeCatalog.filter((item) => {
      if (catFilter !== 'Semua' && item.kategori !== catFilter) return false;
      if (!q) return true;
      return (
        item.namaPemeriksaan.toLowerCase().includes(q) ||
        item.kodeLab.toLowerCase().includes(q)
      );
    });
  }, [activeCatalog, catFilter, testSearch]);

  const toggleCatalogItem = (item: LabTestCatalogItem) => {
    setSelectedIds((prev) => {
      const exists = prev.includes(item.id);
      if (exists) {
        setDraftRows((rows) => rows.filter((r) => r.catalogId !== item.id));
        return prev.filter((id) => id !== item.id);
      }
      setDraftRows((rows) => [
        ...rows,
        {
          catalogId: item.id,
          parameter: item.namaPemeriksaan,
          hasil: item.defaultValue,
          satuan: item.satuan,
          nilaiRujukan: item.nilaiRujukan,
          harga: item.harga,
          flag: detectLabFlag(item.namaPemeriksaan, item.defaultValue),
        },
      ]);
      return [...prev, item.id];
    });
  };

  const selectedTotalHarga = useMemo(
    () => draftRows.reduce((sum, r) => sum + (Number(r.harga) || 0), 0),
    [draftRows]
  );

  const openNewOrder = () => {
    setSelectedPatientId(patients[0]?.id || '');
    setCatFilter('Semua');
    setTestSearch('');
    setSelectedIds([]);
    setDraftRows([]);
    setFillNow(true);
    setNotes('');
    setShowOrderModal(true);
  };

  const openEditResult = (order: LabOrder) => {
    setEditingOrder(order);
    setDraftRows(order.results.length > 0 ? order.results : []);
    setNotes(order.notes || '');
  };

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return labOrders;
    return labOrders.filter(
      (o) =>
        o.noLab.toLowerCase().includes(q) ||
        o.patientName.toLowerCase().includes(q) ||
        o.noRm.toLowerCase().includes(q) ||
        o.panelName.toLowerCase().includes(q)
    );
  }, [labOrders, search]);

  const pendingCount = useMemo(
    () => labOrders.filter((o) => o.status === 'menunggu').length,
    [labOrders]
  );
  const completedCount = labOrders.length - pendingCount;

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftRows.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Pilih minimal 1 parameter pemeriksaan laboratorium terpisah.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const panelName = draftRows.map((r) => r.parameter).join(', ');
      const created = await apiFetch<LabOrder>('/api/lab/orders', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId,
          panelName,
          totalHarga: selectedTotalHarga,
          results: draftRows,
          notes,
          completed: fillNow,
        }),
      });
      onLabOrdersUpdated([created, ...labOrders]);
      setShowOrderModal(false);
      setFeedback({
        type: 'ok',
        text: `Order Lab ${created.noLab} (${draftRows.length} parameter · ${formatRp(created.totalHarga)}) berhasil disimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat order laboratorium.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveResults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<LabOrder>(`/api/lab/orders/${editingOrder.id}/results`, {
        method: 'PUT',
        body: JSON.stringify({
          results: draftRows,
          notes,
        }),
      });
      onLabOrdersUpdated(labOrders.map((o) => (o.id === updated.id ? updated : o)));
      setEditingOrder(null);
      setFeedback({
        type: 'ok',
        text: `Hasil Lab ${updated.noLab} telah diverifikasi & selesai.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan hasil laboratorium.',
      });
    } finally {
      setSaving(false);
    }
  };

  const updateRowValue = (idx: number, field: keyof LabResultRow, val: string) => {
    setDraftRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        if (field === 'hasil') {
          return { ...r, hasil: val, flag: detectLabFlag(r.parameter, val) };
        }
        return { ...r, [field]: val };
      })
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Pemeriksaan Lab</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {labOrders.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Menunggu Hasil</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {pendingCount}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Parameter Lab Tersedia</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {activeCatalog.length}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({completedCount} order selesai)
            </span>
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

      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari No. Lab, nama pasien, No. RM, atau jenis tes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>
        <button
          type="button"
          onClick={openNewOrder}
          className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Order Pemeriksaan Lab (Satuan / Terpisah)
        </button>
      </div>

      <div className="space-y-3">
        {filteredOrders.map((order) => (
          <div
            key={order.id}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <FlaskConical className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span className="font-mono tabular-nums">{order.noLab}</span>
                  <span>· {order.patientName}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    ({order.noRm})
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {order.panelName} · Total Biaya:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {formatRp(order.totalHarga)}
                  </strong>{' '}
                  ·{' '}
                  <span className="font-mono tabular-nums">
                    {new Date(order.orderedAt).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`text-xs font-semibold mr-1 ${
                    order.status === 'selesai'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {order.status === 'selesai' ? 'Selesai Diverifikasi' : 'Menunggu Input Hasil'}
                </span>
                <button
                  type="button"
                  onClick={() => openEditResult(order)}
                  className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {order.status === 'selesai' ? 'Edit Hasil' : 'Input Hasil'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOrder(order)}
                  className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak
                </button>
              </div>
            </div>

            {order.results.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className="py-1.5 pr-3 font-medium">Parameter Pemeriksaan</th>
                      <th className="py-1.5 px-3 text-right font-medium">Hasil</th>
                      <th className="py-1.5 px-3 font-medium">Satuan</th>
                      <th className="py-1.5 px-3 font-medium">Nilai Rujukan</th>
                      <th className="py-1.5 px-3 text-right font-medium">Tarif</th>
                      <th className="py-1.5 pl-3 text-right font-medium">Interpretasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {order.results.map((r, idx) => {
                      const abnormal = r.flag !== 'Normal' && r.flag !== 'Non-Reaktif';
                      return (
                        <tr key={`${order.id}-${idx}`}>
                          <td className="py-1.5 pr-3 text-slate-900 dark:text-slate-100 font-medium">
                            {r.parameter}
                          </td>
                          <td
                            className={`py-1.5 px-3 text-right font-mono tabular-nums font-semibold ${
                              abnormal
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {order.status === 'menunggu' ? '-' : r.hasil}
                          </td>
                          <td className="py-1.5 px-3 text-slate-600 dark:text-slate-300">
                            {r.satuan}
                          </td>
                          <td className="py-1.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {r.nilaiRujukan}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {r.harga ? formatRp(r.harga) : '-'}
                          </td>
                          <td
                            className={`py-1.5 pl-3 text-right font-semibold ${
                              abnormal
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {order.status === 'menunggu' ? 'Proses' : r.flag}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {order.notes && (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Catatan Analis/Dokter: {order.notes}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Modal Order Pemeriksaan Terpisah / Edit Hasil */}
      {(showOrderModal || editingOrder) && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {editingOrder
                  ? `Input Hasil Lab · ${editingOrder.noLab} (${editingOrder.patientName})`
                  : 'Order Pemeriksaan Laboratorium Terpisah (Pilih Satuan Parameter)'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowOrderModal(false);
                  setEditingOrder(null);
                }}
                className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={editingOrder ? handleSaveResults : handleCreateOrder}
              className="p-5 bg-white dark:bg-slate-900 space-y-4 overflow-y-auto"
            >
              {!editingOrder && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Pilih Pasien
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
                    <div className="flex items-end justify-between gap-2 pb-1">
                      <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fillNow}
                          onChange={(e) => setFillNow(e.target.checked)}
                        />
                        Langsung Selesai &amp; Isi Hasil Sekarang
                      </label>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Total Tarif Terpilih</div>
                        <div className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400">
                          {formatRp(selectedTotalHarga)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pemilih Parameter Terpisah (Bukan Paketan) */}
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            'Semua',
                            'Hematologi',
                            'Kimia Klinik',
                            'Urinalisis',
                            'Imunoserologi',
                            'Mikrobiologi',
                          ] as const
                        ).map((kat) => (
                          <button
                            key={kat}
                            type="button"
                            onClick={() => setCatFilter(kat)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              catFilter === kat
                                ? 'vista-primary-button'
                                : 'vista-aero-button text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {kat}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="Cari parameter (mis. GDS, Hb, Kolesterol)..."
                        value={testSearch}
                        onChange={(e) => setTestSearch(e.target.value)}
                        className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-56"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                      {filteredCatalog.map((item) => {
                        const checked = selectedIds.includes(item.id);
                        return (
                          <label
                            key={item.id}
                            className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              checked
                                ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/50 dark:border-teal-500'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCatalogItem(item)}
                              />
                              <span className="truncate font-medium text-slate-900 dark:text-white">
                                {item.namaPemeriksaan}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400 shrink-0">
                              {formatRp(item.harga)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {draftRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3">Parameter Terpilih</th>
                        <th className="py-2 px-3">Hasil</th>
                        <th className="py-2 px-3">Rujukan</th>
                        <th className="py-2 px-3">Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {draftRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                            {row.parameter}
                            <div className="text-[11px] text-slate-500">
                              {row.satuan} · {row.harga ? formatRp(row.harga) : ''}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.hasil}
                              onChange={(e) => updateRowValue(idx, 'hasil', e.target.value)}
                              className="w-28 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                            {row.nilaiRujukan}
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={row.flag}
                              onChange={(e) => updateRowValue(idx, 'flag', e.target.value)}
                              className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            >
                              {['Normal', 'Tinggi', 'Rendah', 'Reaktif', 'Non-Reaktif'].map((f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Klinis Laboratorium
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Sampel darah vena diambil pukul 09.10 WIB..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowOrderModal(false);
                    setEditingOrder(null);
                  }}
                  className="vista-aero-button px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="vista-primary-button px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Order & Hasil Lab'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Lembar Hasil Lab */}
      {printOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print-modal-backdrop">
          <div className="w-full max-w-2xl vista-window-frame rounded-xl overflow-hidden max-h-[92vh] flex flex-col print-sheet-container">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between no-print">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pratinjau Cetak Hasil Laboratorium
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-primary-button px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Hasil (A4)
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOrder(null)}
                  className="p-1 rounded hover:bg-white/40 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 bg-white text-slate-900 overflow-y-auto space-y-5 text-xs print-sheet">
              <div className="border-b-2 border-slate-800 pb-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <img
                    src={settings.clinicLogoDataUrl || DEFAULT_CLINIC_LOGO_URL}
                    alt="Logo Klinik"
                    className="w-12 h-12 object-contain rounded shrink-0"
                  />
                  <div>
                    <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                      {settings.clinicName}
                    </h2>
                    <p>{settings.clinicAddress}, {settings.city}</p>
                    <p>Telp {settings.phone} · Kode Faskes {settings.kodeFaskes}</p>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-bold text-sm">HASIL LABORATORIUM</div>
                  <div>No. {printOrder.noLab}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  Nama Pasien: <strong>{printOrder.patientName}</strong>
                  {(() => {
                    const linked = patientById.get(printOrder.patientId);
                    const bin = linked ? formatPatientBinLabel(linked) : '';
                    return bin ? <span className="text-slate-600"> ({bin})</span> : null;
                  })()}
                </div>
                <div>No. Rekam Medis: <strong className="font-mono">{printOrder.noRm}</strong></div>
                <div>Pemeriksaan: <strong>{printOrder.panelName}</strong></div>
                <div>
                  Tanggal Periksa:{' '}
                  <strong className="font-mono">
                    {new Date(printOrder.orderedAt).toLocaleDateString('id-ID')}
                  </strong>
                </div>
              </div>

              <table className="w-full border border-slate-300 border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 py-2 px-3 text-left">Parameter</th>
                    <th className="border border-slate-300 py-2 px-3 text-right">Hasil</th>
                    <th className="border border-slate-300 py-2 px-3 text-left">Satuan</th>
                    <th className="border border-slate-300 py-2 px-3 text-left">Nilai Rujukan</th>
                    <th className="border border-slate-300 py-2 px-3 text-center">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {printOrder.results.map((r, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-300 py-1.5 px-3">{r.parameter}</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono font-bold">
                        {r.hasil}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3">{r.satuan}</td>
                      <td className="border border-slate-300 py-1.5 px-3 font-mono">
                        {r.nilaiRujukan}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-center font-semibold">
                        {r.flag}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {printOrder.notes && (
                <div>
                  <strong>Catatan Klinis:</strong> {printOrder.notes}
                </div>
              )}

              <div className="pt-6 flex justify-end">
                <div className="text-center w-56">
                  <div>{settings.city}, {new Date().toLocaleDateString('id-ID')}</div>
                  <div className="mt-1">Dokter / Penanggung Jawab Lab</div>
                  <div className="h-14" />
                  <div className="font-bold underline">{printOrder.doctorName}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
