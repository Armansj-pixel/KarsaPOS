import { useMemo, useState } from 'react';
import { ClipboardList, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import type { ActiveTab, Ingredient, MenuProduct, RecipeIngredient } from '../types/pos';
import {
  calculateMaxProduciblePortions,
  calculateProductCogs,
  calculateProductMargin,
  formatQty,
  formatRupiah,
} from '../utils/posEngine';

interface MenuBomViewProps {
  products: MenuProduct[];
  ingredients: Ingredient[];
  ingredientsById: Record<string, Ingredient>;
  onSaveProduct: (input: {
    id?: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    prepMinutes: number;
    isActive: boolean;
    recipe: RecipeIngredient[];
  }) => Promise<void>;
  onToggleActive: (product: MenuProduct) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

export function MenuBomView({
  products,
  ingredients,
  ingredientsById,
  onSaveProduct,
  onToggleActive,
  onDeleteProduct,
  onNavigate,
}: MenuBomViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Makanan');
  const [price, setPrice] = useState('');
  const [prepMinutes, setPrepMinutes] = useState('5');
  const [isActive, setIsActive] = useState(true);
  const [recipe, setRecipe] = useState<RecipeIngredient[]>([]);
  const [selectedIngId, setSelectedIngId] = useState('');
  const [ingQtyInput, setIngQtyInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openAddModal = () => {
    setEditingId(undefined);
    setSku(`MNU-${String(products.length + 1).padStart(3, '0')}`);
    setName('');
    setCategory('Makanan');
    setPrice('');
    setPrepMinutes('5');
    setIsActive(true);
    setRecipe([]);
    setSelectedIngId(ingredients[0]?.id || '');
    setIngQtyInput('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: MenuProduct) => {
    setEditingId(product.id);
    setSku(product.sku);
    setName(product.name);
    setCategory(product.category);
    setPrice(String(product.price));
    setPrepMinutes(String(product.prepMinutes));
    setIsActive(product.isActive);
    setRecipe(product.recipe || []);
    setSelectedIngId(ingredients[0]?.id || '');
    setIngQtyInput('');
    setFormError(null);
    setModalOpen(true);
  };

  const addRecipeIngredient = () => {
    if (!selectedIngId) return;
    const ing = ingredientsById[selectedIngId];
    const qty = Number(ingQtyInput);
    if (!ing || !Number.isFinite(qty) || qty <= 0) {
      setFormError('Pilih bahan baku dan masukkan takaran pemakaian > 0.');
      return;
    }
    setFormError(null);
    setRecipe((prev) => {
      const exists = prev.find((r) => r.ingredientId === ing.id);
      if (exists) {
        return prev.map((r) =>
          r.ingredientId === ing.id ? { ...r, quantity: r.quantity + qty } : r
        );
      }
      return [
        ...prev,
        {
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          quantity: qty,
        },
      ];
    });
    setIngQtyInput('');
  };

  const removeRecipeItem = (ingredientId: string) => {
    setRecipe((prev) => prev.filter((r) => r.ingredientId !== ingredientId));
  };

  const previewCogs = calculateProductCogs(recipe, ingredientsById);
  const previewPrice = Math.max(0, Number(price) || 0);
  const previewMargin = calculateProductMargin(previewPrice, previewCogs);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama menu wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await onSaveProduct({
        id: editingId,
        sku: sku.trim(),
        name: name.trim(),
        category: category.trim() || 'Makanan',
        price: previewPrice,
        prepMinutes: Math.max(1, Number(prepMinutes) || 5),
        isActive,
        recipe,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan menu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="menu-search" className="sr-only">
            Cari produk menu
          </label>
          <input
            id="menu-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari menu, SKU, atau kategori..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
          />
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Menu &amp; Resep</span>
        </button>
      </div>

      {products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-900">
              Belum Ada Daftar Menu &amp; Resep (BOM)
            </h2>
            <p className="text-sm text-slate-500">
              Daftarkan produk makanan atau minuman beserta komposisi bahan bakunya agar HPP dan pemotongan stok berjalan otomatis saat transaksi kasir.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {ingredients.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Isi Bahan Baku Dulu
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
            >
              Buat Produk Menu Pertama
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">SKU &amp; Nama Menu</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Komposisi Bahan (BOM)</th>
                  <th className="py-3 px-4 text-right">Harga Jual</th>
                  <th className="py-3 px-4 text-right">HPP Modal</th>
                  <th className="py-3 px-4 text-right">Margin</th>
                  <th className="py-3 px-4 text-right">Kapasitas Stok</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredProducts.map((product) => {
                  const cogs = calculateProductCogs(product.recipe, ingredientsById);
                  const margin = calculateProductMargin(product.price, cogs);
                  const maxPortions = calculateMaxProduciblePortions(
                    product,
                    ingredientsById
                  );

                  return (
                    <tr key={product.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{product.name}</p>
                        <p className="font-mono-num text-[11px] text-slate-500">
                          {product.sku} · {product.prepMinutes} mnt
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{product.category}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {product.recipe.length === 0 ? (
                          <span className="text-slate-400">Tanpa resep bahan</span>
                        ) : (
                          <span>
                            {product.recipe
                              .map(
                                (r) =>
                                  `${r.ingredientName} (${formatQty(r.quantity)} ${r.unit})`
                              )
                              .join(', ')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                        {formatRupiah(product.price)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                        {formatRupiah(cogs)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-700">
                        {margin.marginPercent}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                        {Number.isFinite(maxPortions) ? `${maxPortions} porsi` : 'Tak terbatas'}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void onToggleActive(product)}
                          className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                            product.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {product.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            aria-label={`Ubah ${product.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteProduct(product.id)}
                            aria-label={`Hapus ${product.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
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
      )}

      {/* Modal Add / Edit Product & BOM */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-modal-title"
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 id="menu-modal-title" className="text-base font-bold text-slate-900">
                {editingId ? 'Ubah Menu & Resep' : 'Tambah Menu & Resep (BOM)'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal menu"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Menu
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Es Kopi Susu"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode SKU
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="prod-category" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <input
                    id="prod-category"
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Makanan / Minuman"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min={0}
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="25000"
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="prod-prep" className="block text-xs font-semibold text-slate-700 mb-1">
                    Estimasi Masak (Menit)
                  </label>
                  <input
                    id="prod-prep"
                    type="number"
                    min={1}
                    max={240}
                    value={prepMinutes}
                    onChange={(e) => setPrepMinutes(e.target.value)}
                    className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {/* Recipe Builder */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Komposisi Bahan Baku per Porsi (BOM)
                  </span>
                  <span className="font-mono-num text-xs text-slate-600">
                    HPP: <strong className="text-slate-900">{formatRupiah(previewCogs)}</strong> · Margin:{' '}
                    <strong className="text-emerald-700">{previewMargin.marginPercent}%</strong>
                  </span>
                </div>

                {ingredients.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    Belum ada bahan baku di inventori. Anda tetap dapat menyimpan menu ini, atau tambahkan bahan baku terlebih dahulu di menu Stok &amp; Bahan.
                  </p>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Pilih bahan baku"
                      value={selectedIngId}
                      onChange={(e) => setSelectedIngId(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    >
                      {ingredients.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name} ({ing.unit} · {formatRupiah(ing.costPerUnit)}/{ing.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={ingQtyInput}
                      onChange={(e) => setIngQtyInput(e.target.value)}
                      placeholder="Takaran"
                      aria-label="Takaran bahan per porsi"
                      className="font-mono-num w-full sm:w-28 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={addRecipeIngredient}
                      className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Tambah Bahan
                    </button>
                  </div>
                )}

                {recipe.length > 0 && (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {recipe.map((r) => {
                      const ing = ingredientsById[r.ingredientId];
                      const lineCost = ing ? Math.round(ing.costPerUnit * r.quantity) : 0;
                      return (
                        <div
                          key={r.ingredientId}
                          className="px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-slate-800">{r.ingredientName}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono-num text-slate-600">
                              {formatQty(r.quantity)} {r.unit} ({formatRupiah(lineCost)})
                            </span>
                            <button
                              type="button"
                              onClick={() => removeRecipeItem(r.ingredientId)}
                              aria-label={`Hapus bahan ${r.ingredientName}`}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Tampilkan menu ini di Kasir (Aktif)</span>
              </label>

              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {formError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Menu'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
