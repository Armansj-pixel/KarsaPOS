import { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import type { FinanceEntry, FinanceEntryType } from '../types/pos';
import { calculateFinanceSummary, formatRupiah, getTodayDateIso } from '../utils/posEngine';

interface FinanceViewProps {
  entries: FinanceEntry[];
  onAddEntry: (input: {
    type: FinanceEntryType;
    category: string;
    description: string;
    amount: number;
    paymentMethod: string;
    entryDate: string;
  }) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

const EXPENSE_CATEGORIES = [
  'Operasional',
  'Listrik & Internet',
  'Gaji Karyawan',
  'Sewa Tempat',
  'Pembelian Stok',
  'Perawatan Alat',
  'Lainnya',
];

const INCOME_CATEGORIES = [
  'Penjualan POS',
  'Modal Tambahan',
  'Pendapatan Lain',
];

export function FinanceView({
  entries,
  onAddEntry,
  onDeleteEntry,
}: FinanceViewProps) {
  const [filterType, setFilterType] = useState<'all' | FinanceEntryType>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [type, setType] = useState<FinanceEntryType>('expense');
  const [category, setCategory] = useState('Operasional');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('tunai');
  const [entryDate, setEntryDate] = useState(() => getTodayDateIso());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const summary = useMemo(() => calculateFinanceSummary(entries), [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      const typeOk = filterType === 'all' || e.type === filterType;
      const searchOk =
        !q ||
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.paymentMethod.toLowerCase().includes(q);
      return typeOk && searchOk;
    });
  }, [entries, filterType, search]);

  const openModal = (initialType: FinanceEntryType) => {
    setType(initialType);
    setCategory(initialType === 'expense' ? 'Operasional' : 'Pendapatan Lain');
    setDescription('');
    setAmount('');
    setPaymentMethod('tunai');
    setEntryDate(getTodayDateIso());
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await onAddEntry({
        type,
        category,
        description: description.trim(),
        amount: Number(amount) || 0,
        paymentMethod,
        entryDate,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mencatat transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Tanggal', 'Tipe', 'Kategori', 'Keterangan', 'Metode', 'Nominal', 'HPP'];
    const rows = filteredEntries.map((e) => [
      e.entryDate,
      e.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      `"${e.category.replace(/"/g, '""')}"`,
      `"${e.description.replace(/"/g, '""')}"`,
      e.paymentMethod,
      String(e.amount),
      String(e.cogsAmount || 0),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jurnal-keuangan-${getTodayDateIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const paymentEntries = Object.entries(summary.byPaymentMethod);

  return (
    <div className="space-y-5">
      {/* P&L KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Pemasukan</p>
          <p className="font-mono-num text-xl font-bold text-slate-900 mt-1">
            {formatRupiah(summary.totalIncome)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">HPP Bahan Terpakai</p>
          <p className="font-mono-num text-xl font-bold text-slate-700 mt-1">
            {formatRupiah(summary.totalCogs)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Laba Kotor</p>
          <p className="font-mono-num text-xl font-bold text-emerald-700 mt-1">
            {formatRupiah(summary.grossProfit)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Biaya &amp; Belanja Stok</p>
          <p className="font-mono-num text-xl font-bold text-red-600 mt-1">
            {formatRupiah(summary.totalExpenses)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Laba Bersih</p>
          <p
            className={`font-mono-num text-xl font-bold mt-1 ${
              summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatRupiah(summary.netProfit)}
          </p>
        </div>
      </div>

      {/* Payment Breakdown if available */}
      {paymentEntries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-6">
          <span className="text-xs font-semibold text-slate-700">
            Rincian Penerimaan Metode Bayar:
          </span>
          {paymentEntries.map(([method, val]) => (
            <div key={method} className="flex items-center gap-2 text-xs">
              <span className="uppercase font-medium text-slate-500">{method}</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatRupiah(val)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: `Semua (${entries.length})` },
                { id: 'income', label: `Pemasukan (${summary.incomeCount})` },
                { id: 'expense', label: `Pengeluaran (${summary.expenseCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterType(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterType === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="fin-search" className="sr-only">
              Cari jurnal keuangan
            </label>
            <input
              id="fin-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kategori atau keterangan..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openModal('expense')}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Transaksi Keuangan</span>
          </button>
        </div>
      </div>

      {/* Ledger Table / Empty State */}
      {entries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
            <Wallet className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-900">
              Buku Besar Keuangan Masih Kosong
            </h2>
            <p className="text-sm text-slate-500">
              Setiap transaksi penjualan di Kasir dan pembelian stok bahan akan tercatat otomatis di sini. Anda juga dapat mencatat biaya operasional secara manual.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openModal('expense')}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Catat Pengeluaran atau Pemasukan
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Jenis</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Keterangan</th>
                  <th className="py-3 px-4">Metode</th>
                  <th className="py-3 px-4 text-right">HPP</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                      {entry.entryDate}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded ${
                          entry.type === 'income'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {entry.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">{entry.category}</td>
                    <td className="py-3 px-4 text-slate-700">{entry.description}</td>
                    <td className="py-3 px-4 uppercase text-[11px] font-medium text-slate-500">
                      {entry.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-500">
                      {entry.cogsAmount > 0 ? formatRupiah(entry.cogsAmount) : '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-bold ${
                        entry.type === 'income' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {entry.type === 'income' ? '+' : '-'}
                      {formatRupiah(entry.amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteEntry(entry.id)}
                        aria-label={`Hapus entri ${entry.description}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Add Finance Entry */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fin-modal-title"
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="fin-modal-title" className="text-base font-bold text-slate-900">
                Catat Transaksi Keuangan
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal keuangan"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setType('expense');
                    setCategory('Operasional');
                  }}
                  className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    type === 'expense'
                      ? 'bg-white text-red-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pengeluaran (Biaya)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('income');
                    setCategory('Pendapatan Lain');
                  }}
                  className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    type === 'income'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pemasukan Tambahan
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fin-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    id="fin-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {(type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="fin-date" className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="fin-date"
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="fin-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan
                </label>
                <input
                  id="fin-desc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Contoh: Bayar tagihan listrik & internet"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fin-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                    Nominal (Rp)
                  </label>
                  <input
                    id="fin-amount"
                    type="number"
                    min="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="10000"
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="fin-pay" className="block text-xs font-semibold text-slate-700 mb-1">
                    Metode / Akun Kas
                  </label>
                  <select
                    id="fin-pay"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="tunai">Tunai</option>
                    <option value="transfer">Transfer Bank</option>
                    <option value="qris">QRIS</option>
                    <option value="debit">Kartu Debit</option>
                  </select>
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {formError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Jurnal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
