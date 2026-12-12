import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Edit2,
  Package,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Ingredient, StockMovement, StockMovementType } from '../types/pos';
import { formatQty, formatRupiah } from '../utils/posEngine';

interface InventoryViewProps {
  ingredients: Ingredient[];
  stockMovements: StockMovement[];
  onSaveIngredient: (input: {
    id?: string;
    sku: string;
    name: string;
    category: string;
    unit: string;
    stock: number;
    minStock: number;
    costPerUnit: number;
  }) => Promise<void>;
  onDeleteIngredient: (ingredientId: string) => Promise<void>;
  onRestockIngredient: (input: {
    ingredient: Ingredient;
    addedQty: number;
    purchaseUnitCost: number;
    note: string;
    recordFinanceExpense: boolean;
    paymentMethod: string;
  }) => Promise<void>;
  onAdjustStock: (input: {
    ingredient: Ingredient;
    type: Extract<StockMovementType, 'adjustment_in' | 'adjustment_out' | 'waste'>;
    quantity: number;
    note: string;
  }) => Promise<void>;
}

const MOVEMENT_LABEL: Record<StockMovementType, { label: string; colorClass: string }> = {
  restock: { label: 'Pembelian Stok', colorClass: 'bg-emerald-100 text-emerald-800' },
  sale_deduction: { label: 'Keluar POS', colorClass: 'bg-sky-100 text-sky-800' },
  adjustment_in: { label: 'Penyesuaian (+)', colorClass: 'bg-slate-100 text-slate-800' },
  adjustment_out: { label: 'Penyesuaian (-)', colorClass: 'bg-amber-100 text-amber-800' },
  waste: { label: 'Susut / Waste', colorClass: 'bg-red-100 text-red-700' },
};

export function InventoryView({
  ingredients,
  stockMovements,
  onSaveIngredient,
  onDeleteIngredient,
  onRestockIngredient,
  onAdjustStock,
}: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'items' | 'history'>('items');
  const [search, setSearch] = useState('');
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Bahan Pokok');
  const [unit, setUnit] = useState('gram');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('100');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [restockTarget, setRestockTarget] = useState<Ingredient | null>(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockCost, setRestockCost] = useState('');
  const [restockNote, setRestockNote] = useState('');
  const [restockRecordFinance, setRestockRecordFinance] = useState(true);
  const [restockPayMethod, setRestockPayMethod] = useState('tunai');

  const [adjustTarget, setAdjustTarget] = useState<Ingredient | null>(null);
  const [adjustType, setAdjustType] = useState<
    Extract<StockMovementType, 'adjustment_in' | 'adjustment_out' | 'waste'>
  >('waste');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');

  const summary = useMemo(() => {
    let totalValuation = 0;
    let lowCount = 0;
    for (const ing of ingredients) {
      totalValuation += ing.stock * ing.costPerUnit;
      if (ing.stock <= ing.minStock) lowCount += 1;
    }
    return {
      totalItems: ingredients.length,
      totalValuation: Math.round(totalValuation),
      lowCount,
    };
  }, [ingredients]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter(
      (i) =>
        !q ||
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [ingredients, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockMovements.filter(
      (m) =>
        !q ||
        m.ingredientName.toLowerCase().includes(q) ||
        m.referenceId.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q)
    );
  }, [stockMovements, search]);

  const openAddItem = () => {
    setEditingIng(null);
    setSku(`BHN-${String(ingredients.length + 1).padStart(3, '0')}`);
    setName('');
    setCategory('Bahan Pokok');
    setUnit('gram');
    setStock('0');
    setMinStock('100');
    setCostPerUnit('0');
    setFormError(null);
    setItemModalOpen(true);
  };

  const openEditItem = (ing: Ingredient) => {
    setEditingIng(ing);
    setSku(ing.sku);
    setName(ing.name);
    setCategory(ing.category);
    setUnit(ing.unit);
    setStock(String(ing.stock));
    setMinStock(String(ing.minStock));
    setCostPerUnit(String(ing.costPerUnit));
    setFormError(null);
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama bahan baku wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await onSaveIngredient({
        id: editingIng?.id,
        sku: sku.trim(),
        name: name.trim(),
        category: category.trim() || 'Umum',
        unit: unit.trim() || 'pcs',
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
        costPerUnit: Number(costPerUnit) || 0,
      });
      setItemModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan bahan.');
    } finally {
      setSaving(false);
    }
  };

  const openRestock = (ing: Ingredient) => {
    setRestockTarget(ing);
    setRestockQty('');
    setRestockCost(String(ing.costPerUnit));
    setRestockNote('');
    setRestockRecordFinance(true);
    setRestockPayMethod('tunai');
    setFormError(null);
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      await onRestockIngredient({
        ingredient: restockTarget,
        addedQty: Number(restockQty) || 0,
        purchaseUnitCost: Number(restockCost) || 0,
        note: restockNote.trim(),
        recordFinanceExpense: restockRecordFinance,
        paymentMethod: restockPayMethod,
      });
      setRestockTarget(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mencatat pembelian stok.');
    } finally {
      setSaving(false);
    }
  };

  const openAdjust = (ing: Ingredient) => {
    setAdjustTarget(ing);
    setAdjustType('waste');
    setAdjustQty('');
    setAdjustNote('');
    setFormError(null);
  };

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      await onAdjustStock({
        ingredient: adjustTarget,
        type: adjustType,
        quantity: Number(adjustQty) || 0,
        note: adjustNote.trim(),
      });
      setAdjustTarget(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan penyesuaian stok.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Item Bahan &amp; Barang</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {summary.totalItems}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Nilai Valuasi Persediaan</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {formatRupiah(summary.totalValuation)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Peringatan Stok Menipis</p>
          <p
            className={`font-mono-num text-2xl font-bold mt-1 ${
              summary.lowCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {summary.lowCount}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setSubTab('items')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                subTab === 'items'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Bahan Baku ({ingredients.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                subTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kartu Mutasi Stok ({stockMovements.length})
            </button>
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="inv-search" className="sr-only">
              Cari bahan atau riwayat stok
            </label>
            <input
              id="inv-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama bahan, SKU, atau referensi..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={openAddItem}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Bahan Baku</span>
        </button>
      </div>

      {/* Main Table / Empty State */}
      {subTab === 'items' ? (
        ingredients.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
              <Package className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-bold text-slate-900">
                Belum Ada Bahan Baku Terdaftar
              </h2>
              <p className="text-sm text-slate-500">
                Catat bahan baku seperti biji kopi, susu, tepung, daging, atau kemasan agar dapat dihubungkan ke resep menu dan dipantau stoknya.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddItem}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
            >
              Tambah Bahan Baku Pertama
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">SKU &amp; Nama Bahan</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4 text-right">Stok Tersedia</th>
                    <th className="py-3 px-4 text-right">Min. Stok</th>
                    <th className="py-3 px-4 text-right">Harga Pokok / Unit</th>
                    <th className="py-3 px-4 text-right">Nilai Aset</th>
                    <th className="py-3 px-4">Kondisi</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredIngredients.map((ing) => {
                    const isLow = ing.stock <= ing.minStock;
                    const isEmpty = ing.stock <= 0;
                    return (
                      <tr key={ing.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{ing.name}</p>
                          <p className="font-mono-num text-[11px] text-slate-500">{ing.sku}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{ing.category}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                          {formatQty(ing.stock)} {ing.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                          {formatQty(ing.minStock)} {ing.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                          {formatRupiah(ing.costPerUnit)}/{ing.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                          {formatRupiah(ing.stock * ing.costPerUnit)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded ${
                              isEmpty
                                ? 'bg-red-100 text-red-700'
                                : isLow
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isEmpty ? 'Habis' : isLow ? 'Menipis' : 'Aman'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openRestock(ing)}
                              aria-label={`Restock ${ing.name}`}
                              title="Pembelian / Restock"
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              <span>Restock</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openAdjust(ing)}
                              aria-label={`Opname ${ing.name}`}
                              title="Opname / Penyesuaian"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <ArrowDownUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditItem(ing)}
                              aria-label={`Ubah ${ing.name}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteIngredient(ing.id)}
                              aria-label={`Hapus ${ing.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : stockMovements.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          Belum ada riwayat mutasi stok. Setiap pembelian stok, opname, maupun penjualan POS akan tercatat otomatis di sini.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Nama Bahan</th>
                  <th className="py-3 px-4">Jenis Mutasi</th>
                  <th className="py-3 px-4 text-right">Perubahan</th>
                  <th className="py-3 px-4 text-right">Sisa Saldo</th>
                  <th className="py-3 px-4">Keterangan / Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMovements.map((mov) => {
                  const meta = MOVEMENT_LABEL[mov.type];
                  return (
                    <tr key={mov.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                        {new Date(mov.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {mov.ingredientName}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 text-[11px] font-semibold rounded ${meta.colorClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold ${
                          mov.quantityDelta >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {mov.quantityDelta >= 0 ? '+' : ''}
                        {formatQty(mov.quantityDelta)} {mov.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-800">
                        {formatQty(mov.balanceAfter)} {mov.unit}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {mov.note || mov.referenceId}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Add/Edit Ingredient */}
      {itemModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ing-modal-title"
        >
          <form
            onSubmit={(e) => void handleSaveItem(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="ing-modal-title" className="text-base font-bold text-slate-900">
                {editingIng ? 'Ubah Bahan Baku' : 'Tambah Bahan Baku Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Tutup modal bahan"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ing-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Bahan
                  </label>
                  <input
                    id="ing-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Biji Kopi Arabika"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="ing-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode SKU
                  </label>
                  <input
                    id="ing-sku"
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ing-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <input
                    id="ing-cat"
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="ing-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                    Satuan
                  </label>
                  <input
                    id="ing-unit"
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="gram / ml / pcs"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {!editingIng && (
                  <div>
                    <label htmlFor="ing-stock" className="block text-xs font-semibold text-slate-700 mb-1">
                      Stok Awal
                    </label>
                    <input
                      id="ing-stock"
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                )}
                <div className={editingIng ? 'col-span-1' : ''}>
                  <label htmlFor="ing-min" className="block text-xs font-semibold text-slate-700 mb-1">
                    Min. Stok
                  </label>
                  <input
                    id="ing-min"
                    type="number"
                    step="any"
                    min={0}
                    required
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div className={editingIng ? 'col-span-2' : ''}>
                  <label htmlFor="ing-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                    Harga Beli / Unit (Rp)
                  </label>
                  <input
                    id="ing-cost"
                    type="number"
                    step="any"
                    min={0}
                    required
                    value={costPerUnit}
                    onChange={(e) => setCostPerUnit(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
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
                onClick={() => setItemModalOpen(false)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Bahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Restock */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restock-modal-title"
        >
          <form
            onSubmit={(e) => void handleConfirmRestock(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="restock-modal-title" className="text-base font-bold text-slate-900">
                Restock · {restockTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                aria-label="Tutup modal restock"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600">
                Stok saat ini:{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatQty(restockTarget.stock)} {restockTarget.unit}
                </strong>
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rs-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                    Jumlah Masuk ({restockTarget.unit})
                  </label>
                  <input
                    id="rs-qty"
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="rs-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                    Harga Beli / {restockTarget.unit} (Rp)
                  </label>
                  <input
                    id="rs-cost"
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={restockCost}
                    onChange={(e) => setRestockCost(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rs-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Supplier / Catatan
                </label>
                <input
                  id="rs-note"
                  type="text"
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="Contoh: Beli dari Supplier Jaya"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={restockRecordFinance}
                  onChange={(e) => setRestockRecordFinance(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Catat otomatis sebagai Pengeluaran di Buku Keuangan</span>
              </label>

              {restockRecordFinance && (
                <div>
                  <label htmlFor="rs-pay" className="block text-xs font-semibold text-slate-700 mb-1">
                    Sumber Dana
                  </label>
                  <select
                    id="rs-pay"
                    value={restockPayMethod}
                    onChange={(e) => setRestockPayMethod(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="tunai">Kas Tunai</option>
                    <option value="transfer">Transfer Bank</option>
                    <option value="debit">Kartu Debit</option>
                  </select>
                </div>
              )}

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
                onClick={() => setRestockTarget(null)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Konfirmasi Restock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Stock Opname / Adjustment */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
        >
          <form
            onSubmit={(e) => void handleConfirmAdjust(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="adjust-modal-title" className="text-base font-bold text-slate-900">
                Opname / Penyesuaian · {adjustTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Tutup modal penyesuaian"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label htmlFor="adj-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jenis Penyesuaian
                </label>
                <select
                  id="adj-type"
                  value={adjustType}
                  onChange={(e) =>
                    setAdjustType(
                      e.target.value as Extract<
                        StockMovementType,
                        'adjustment_in' | 'adjustment_out' | 'waste'
                      >
                    )
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="waste">Bahan Rusak / Terbuang (Waste)</option>
                  <option value="adjustment_out">Kurangi Stok (Selisih Opname)</option>
                  <option value="adjustment_in">Tambah Stok (Selisih Opname)</option>
                </select>
              </div>

              <div>
                <label htmlFor="adj-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jumlah ({adjustTarget.unit})
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label htmlFor="adj-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan / Catatan
                </label>
                <input
                  id="adj-note"
                  type="text"
                  required
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Contoh: Susu tumpah / hasil hitung fisik"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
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
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
