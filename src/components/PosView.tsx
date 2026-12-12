import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  CartItem,
  Ingredient,
  MenuProduct,
  Order,
  OrderType,
  OutletProfile,
  PaymentMethod,
} from '../types/pos';
import {
  calculateCartTotals,
  calculateMaxProduciblePortions,
  formatRupiah,
  validateCartStock,
} from '../utils/posEngine';
import {
  generateQrisReferenceId,
  type BorderPayMode,
  type QrisTransactionView,
} from '../utils/borderpay';

interface PosViewProps {
  outlet: OutletProfile;
  products: MenuProduct[];
  ingredientsById: Record<string, Ingredient>;
  onCheckout: (input: {
    cartItems: CartItem[];
    orderType: OrderType;
    tableOrCustomer: string;
    cashierName: string;
    notes: string;
    discount: number;
    paymentMethod: PaymentMethod;
    amountPaid: number;
  }) => Promise<Order>;
  onOrderCompleted: (order: Order) => void;
  onNavigate: (tab: ActiveTab) => void;
}

export function PosView({
  outlet,
  products,
  ingredientsById,
  onCheckout,
  onOrderCompleted,
  onNavigate,
}: PosViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableOrCustomer, setTableOrCustomer] = useState('');
  const [cashierName, setCashierName] = useState('Kasir 1');
  const [orderNotes, setOrderNotes] = useState('');
  const [discountInput, setDiscountInput] = useState('0');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // BorderPay QRIS state
  const [qrisConfig, setQrisConfig] = useState<{ configured: boolean; mode: BorderPayMode } | null>(null);
  const [qrisLoadingConfig, setQrisLoadingConfig] = useState(false);
  const [qrisTx, setQrisTx] = useState<QrisTransactionView | null>(null);
  const [qrisQrDataUrl, setQrisQrDataUrl] = useState<string | null>(null);
  const [qrisCreating, setQrisCreating] = useState(false);
  const [qrisChecking, setQrisChecking] = useState(false);
  const [qrisSimulating, setQrisSimulating] = useState(false);
  const qrisCompletedRef = useRef(false);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    for (const p of activeProducts) set.add(p.category);
    return Array.from(set);
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const catOk = selectedCategory === 'Semua' || p.category === selectedCategory;
      const searchOk =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [activeProducts, search, selectedCategory]);

  const discountVal = Math.max(0, Number(discountInput) || 0);
  const totals = useMemo(
    () =>
      calculateCartTotals(
        cart,
        discountVal,
        outlet.taxRate,
        outlet.serviceChargeRate,
        ingredientsById
      ),
    [cart, discountVal, outlet.taxRate, outlet.serviceChargeRate, ingredientsById]
  );

  const stockCheck = useMemo(
    () => validateCartStock(cart, ingredientsById),
    [cart, ingredientsById]
  );

  const addToCart = (product: MenuProduct) => {
    setErrorMsg(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1, note: '' }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setErrorMsg(null);
    setCart((prev) =>
      prev
        .map((c) =>
          c.product.id === productId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const updateItemNote = (productId: string, note: string) => {
    setCart((prev) =>
      prev.map((c) => (c.product.id === productId ? { ...c, note } : c))
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const resetQrisState = useCallback(() => {
    setQrisTx(null);
    setQrisQrDataUrl(null);
    setQrisCreating(false);
    setQrisChecking(false);
    setQrisSimulating(false);
    qrisCompletedRef.current = false;
  }, []);

  const openPaymentModal = () => {
    if (cart.length === 0) return;
    if (!stockCheck.ok) {
      const s = stockCheck.shortages[0];
      setErrorMsg(
        `Stok "${s.ingredientName}" kurang (${s.available} ${s.unit} tersedia, butuh ${s.required} ${s.unit}).`
      );
      return;
    }
    setErrorMsg(null);
    resetQrisState();
    setCashReceivedInput(String(totals.total));
    setPaymentModalOpen(true);

    setQrisLoadingConfig(true);
    fetch('/api/qris/config')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Status config gagal'))))
      .then((data: { configured: boolean; mode: BorderPayMode }) => {
        setQrisConfig(data);
      })
      .catch(() => {
        setQrisConfig({ configured: false, mode: 'unconfigured' });
      })
      .finally(() => {
        setQrisLoadingConfig(false);
      });
  };

  const finalizeCheckout = useCallback(
    async (method: PaymentMethod, paidAmount: number) => {
      setErrorMsg(null);
      setSubmitting(true);
      try {
        const order = await onCheckout({
          cartItems: cart,
          orderType,
          tableOrCustomer: tableOrCustomer.trim() || 'Tamu Umum',
          cashierName: cashierName.trim() || 'Kasir 1',
          notes: orderNotes.trim(),
          discount: discountVal,
          paymentMethod: method,
          amountPaid: paidAmount,
        });
        setCart([]);
        setTableOrCustomer('');
        setOrderNotes('');
        setDiscountInput('0');
        resetQrisState();
        setPaymentModalOpen(false);
        onOrderCompleted(order);
      } catch (err) {
        qrisCompletedRef.current = false;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses transaksi.');
      } finally {
        setSubmitting(false);
      }
    },
    [
      cart,
      cashierName,
      discountVal,
      onCheckout,
      onOrderCompleted,
      orderNotes,
      orderType,
      resetQrisState,
      tableOrCustomer,
    ]
  );

  const handleCreateBorderPayQris = async () => {
    setErrorMsg(null);
    setQrisCreating(true);
    qrisCompletedRef.current = false;
    try {
      const referenceId = generateQrisReferenceId();
      const res = await fetch('/api/qris/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceId,
          amount: totals.total,
          customerName: tableOrCustomer.trim() || 'Tamu Umum',
        }),
      });
      const data = (await res.json()) as QrisTransactionView & { error?: string; code?: string };
      if (!res.ok) {
        if (data.code === 'MISSING_API_KEY') {
          setQrisConfig({ configured: false, mode: 'unconfigured' });
        }
        throw new Error(data.error || 'Gagal membuat kode QRIS.');
      }

      if (data.qrString) {
        const dataUrl = await QRCode.toDataURL(data.qrString, {
          width: 224,
          margin: 1,
          errorCorrectionLevel: 'M',
        });
        if (dataUrl.startsWith('data:image/png;base64,')) {
          setQrisQrDataUrl(dataUrl);
        }
      } else {
        setQrisQrDataUrl(null);
      }

      setQrisTx(data);
      if (data.status === 'paid' && !qrisCompletedRef.current) {
        qrisCompletedRef.current = true;
        await finalizeCheckout('qris', totals.total);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat QRIS BorderPay.');
    } finally {
      setQrisCreating(false);
    }
  };

  const checkBorderPayStatus = useCallback(
    async (referenceId: string) => {
      setQrisChecking(true);
      try {
        const res = await fetch(`/api/qris/status/${encodeURIComponent(referenceId)}`);
        const data = (await res.json()) as { status?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memeriksa status pembayaran.');
        }
        const nextStatus = (data.status || 'pending') as QrisTransactionView['status'];
        setQrisTx((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        if (nextStatus === 'paid' && !qrisCompletedRef.current) {
          qrisCompletedRef.current = true;
          await finalizeCheckout('qris', totals.total);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal cek status QRIS.');
      } finally {
        setQrisChecking(false);
      }
    },
    [finalizeCheckout, totals.total]
  );

  const handleSimulateQrisPayment = async () => {
    if (!qrisTx) return;
    setErrorMsg(null);
    setQrisSimulating(true);
    try {
      const res = await fetch(`/api/qris/simulate/${encodeURIComponent(qrisTx.referenceId)}`, {
        method: 'POST',
      });
      const data = (await res.json()) as { status?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimulasikan pembayaran.');
      }
      const nextStatus = (data.status || 'paid') as QrisTransactionView['status'];
      setQrisTx((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      if (nextStatus === 'paid' && !qrisCompletedRef.current) {
        qrisCompletedRef.current = true;
        await finalizeCheckout('qris', totals.total);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Simulasi QRIS gagal.');
    } finally {
      setQrisSimulating(false);
    }
  };

  useEffect(() => {
    if (!paymentModalOpen || paymentMethod !== 'qris' || !qrisTx || qrisTx.status !== 'pending') {
      return;
    }
    const timer = window.setInterval(() => {
      void checkBorderPayStatus(qrisTx.referenceId);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [checkBorderPayStatus, paymentMethod, paymentModalOpen, qrisTx]);

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentMethod === 'qris' && qrisConfig?.configured) {
      if (!qrisTx) {
        await handleCreateBorderPayQris();
      } else if (qrisTx.status === 'pending') {
        await checkBorderPayStatus(qrisTx.referenceId);
      }
      return;
    }

    const amountPaid =
      paymentMethod === 'tunai' ? Number(cashReceivedInput) || 0 : totals.total;

    if (paymentMethod === 'tunai' && amountPaid < totals.total) {
      setErrorMsg('Nominal uang tunai kurang dari total tagihan.');
      return;
    }

    await finalizeCheckout(paymentMethod, amountPaid);
  };

  const cashReceived = Number(cashReceivedInput) || 0;
  const changePreview = Math.max(0, cashReceived - totals.total);

  return (
    <div className="h-full flex flex-col lg:flex-row gap-5">
      {/* Left: Catalog */}
      <section className="flex-1 min-w-0 flex flex-col gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="pos-search" className="sr-only">
              Cari menu atau SKU
            </label>
            <input
              id="pos-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama menu atau SKU..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {activeProducts.length === 0 ? (
          <div className="flex-1 bg-white border border-slate-200 rounded-xl p-10 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-bold text-slate-900">
                Belum Ada Produk Menu Aktif
              </h2>
              <p className="text-sm text-slate-500">
                Tambahkan bahan baku dan buat produk menu terlebih dahulu agar kasir dapat mulai menerima pesanan.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Kelola Bahan Baku
              </button>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
              >
                Buat Produk Menu
              </button>
            </div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex-1 bg-white border border-slate-200 rounded-xl p-10 flex flex-col items-center justify-center text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">Menu tidak ditemukan</p>
            <p className="text-xs text-slate-500">
              Ubah kata kunci pencarian atau pilih kategori lain.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 content-start">
            {filteredProducts.map((product) => {
              const maxPortions = calculateMaxProduciblePortions(
                product,
                ingredientsById
              );
              const outOfStock = maxPortions <= 0;
              const inCart = cart.find((c) => c.product.id === product.id);

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(product)}
                  className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                    outOfStock
                      ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                      : inCart
                      ? 'bg-emerald-50/40 border-emerald-600 cursor-pointer'
                      : 'bg-white border-slate-200 hover:border-slate-400 cursor-pointer'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {product.name}
                      </h3>
                      {inCart && (
                        <span className="font-mono-num text-xs font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">
                          {inCart.quantity}x
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {product.category} <span aria-hidden="true">·</span> {product.sku}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="font-mono-num text-sm font-bold text-slate-900">
                      {formatRupiah(product.price)}
                    </span>
                    <span
                      className={`font-mono-num text-[11px] font-medium ${
                        outOfStock
                          ? 'text-red-600'
                          : Number.isFinite(maxPortions) && maxPortions <= 5
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {outOfStock
                        ? 'Stok Habis'
                        : Number.isFinite(maxPortions)
                        ? `Sisa ${maxPortions} porsi`
                        : 'Tersedia'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right: Active Cart */}
      <aside className="w-full lg:w-96 shrink-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden lg:sticky lg:top-0 lg:max-h-[calc(100vh-6.5rem)]">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Pesanan Aktif</h2>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
            >
              Kosongkan
            </button>
          )}
        </div>

        <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/50">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'dine_in', label: 'Dine-In' },
                { id: 'takeaway', label: 'Takeaway' },
                { id: 'delivery', label: 'Delivery' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOrderType(t.id)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  orderType === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pos-table" className="block text-[11px] font-medium text-slate-600 mb-1">
                {orderType === 'dine_in' ? 'No. Meja / Pelanggan' : 'Nama Pelanggan'}
              </label>
              <input
                id="pos-table"
                type="text"
                value={tableOrCustomer}
                onChange={(e) => setTableOrCustomer(e.target.value)}
                placeholder={orderType === 'dine_in' ? 'Contoh: Meja 04' : 'Nama tamu'}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="pos-cashier" className="block text-[11px] font-medium text-slate-600 mb-1">
                Nama Kasir
              </label>
              <input
                id="pos-cashier"
                type="text"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                placeholder="Kasir 1"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[180px]">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 text-xs text-slate-400">
              Pilih menu di sebelah kiri untuk menambahkan ke pesanan.
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.product.id}
                className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {item.product.name}
                    </p>
                    <p className="font-mono-num text-[11px] text-slate-500">
                      {formatRupiah(item.product.price)} / porsi
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.product.id)}
                    aria-label={`Hapus ${item.product.name}`}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, -1)}
                      aria-label={`Kurangi ${item.product.name}`}
                      className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono-num px-2.5 text-xs font-bold text-slate-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, 1)}
                      aria-label={`Tambah ${item.product.name}`}
                      className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-slate-900">
                    {formatRupiah(item.product.price * item.quantity)}
                  </span>
                </div>

                <input
                  type="text"
                  value={item.note}
                  onChange={(e) => updateItemNote(item.product.id, e.target.value)}
                  placeholder="Catatan dapur (opsional, mis. tidak pedas)..."
                  aria-label={`Catatan untuk ${item.product.name}`}
                  className="w-full px-2.5 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>
            ))
          )}
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
          {!stockCheck.ok && cart.length > 0 && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
              <span>
                Stok {stockCheck.shortages[0].ingredientName} kurang (butuh{' '}
                {stockCheck.shortages[0].required} {stockCheck.shortages[0].unit}, tersedia{' '}
                {stockCheck.shortages[0].available} {stockCheck.shortages[0].unit}).
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pos-discount" className="block text-[11px] font-medium text-slate-600 mb-1">
                Diskon (Rp)
              </label>
              <input
                id="pos-discount"
                type="number"
                min={0}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="font-mono-num w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="pos-notes" className="block text-[11px] font-medium text-slate-600 mb-1">
                Catatan Order
              </label>
              <input
                id="pos-notes"
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Catatan umum"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="space-y-1 text-xs pt-1">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatRupiah(totals.subtotal)}</span>
            </div>
            {totals.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Diskon</span>
                <span className="font-mono-num">-{formatRupiah(totals.discount)}</span>
              </div>
            )}
            {outlet.serviceChargeRate > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Layanan ({outlet.serviceChargeRate}%)</span>
                <span className="font-mono-num">{formatRupiah(totals.serviceChargeAmount)}</span>
              </div>
            )}
            {outlet.taxRate > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Pajak ({outlet.taxRate}%)</span>
                <span className="font-mono-num">{formatRupiah(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
              <span>Total Tagihan</span>
              <span className="font-mono-num">{formatRupiah(totals.total)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || !stockCheck.ok}
            onClick={openPaymentModal}
            className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            Bayar &amp; Kirim ke Dapur
          </button>
        </div>
      </aside>

      {/* Payment Modal */}
      {paymentModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-modal-title"
        >
          <form
            onSubmit={(e) => void handleConfirmPayment(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="payment-modal-title" className="text-base font-bold text-slate-900">
                Pembayaran Pesanan
              </h2>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                aria-label="Tutup modal pembayaran"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Total Tagihan</span>
                <span className="font-mono-num text-xl font-bold text-slate-900">
                  {formatRupiah(totals.total)}
                </span>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Metode Pembayaran
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'tunai', label: 'Tunai', icon: Banknote },
                      { id: 'qris', label: 'QRIS', icon: QrCode },
                      { id: 'debit', label: 'Kartu Debit', icon: CreditCard },
                      { id: 'transfer', label: 'Transfer Bank', icon: CreditCard },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setPaymentMethod(m.id);
                          if (m.id !== 'qris') {
                            resetQrisState();
                          }
                        }}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {paymentMethod === 'tunai' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="cash-received"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Uang Diterima (Rp)
                    </label>
                    <input
                      id="cash-received"
                      type="number"
                      min={totals.total}
                      required
                      value={cashReceivedInput}
                      onChange={(e) => setCashReceivedInput(e.target.value)}
                      className="font-mono-num w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[totals.total, 20000, 50000, 100000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCashReceivedInput(String(preset))}
                        className="font-mono-num px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                      >
                        {preset === totals.total ? 'Uang Pas' : formatRupiah(preset)}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-600">Kembalian</span>
                    <span className="font-mono-num text-sm font-bold text-emerald-700">
                      {formatRupiah(changePreview)}
                    </span>
                  </div>
                </div>
              )}

              {paymentMethod === 'qris' && (
                <div className="space-y-3">
                  {qrisLoadingConfig ? (
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                      Memeriksa koneksi gateway QRIS BorderPay...
                    </div>
                  ) : !qrisConfig?.configured ? (
                    <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                      <p className="font-semibold">BorderPay QRIS belum dikonfigurasi</p>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        Tambahkan <code className="font-mono-num font-semibold">BORDERPAY_API_KEY</code> di panel Secrets AI Studio lalu restart server untuk membuat kode QRIS dinamis otomatis. Anda tetap dapat mencatat pembayaran QRIS manual.
                      </p>
                    </div>
                  ) : !qrisTx ? (
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-600">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">Gateway BorderPay QRIS</span>
                        <span className="font-mono-num text-[11px] font-medium text-emerald-700">
                          {qrisConfig.mode === 'sandbox' ? 'Mode Sandbox' : 'Mode Live'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Klik tombol di bawah untuk membuat kode QRIS dinamis senilai{' '}
                        <span className="font-mono-num font-semibold text-slate-800">
                          {formatRupiah(totals.total)}
                        </span>
                        .
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono-num font-medium text-slate-600">
                          {qrisTx.referenceId}
                        </span>
                        <span
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                            qrisTx.status === 'paid'
                              ? 'text-emerald-700'
                              : qrisTx.status === 'expired' || qrisTx.status === 'failed'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {qrisTx.status === 'paid' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {qrisTx.status === 'paid'
                            ? 'Pembayaran Lunas'
                            : qrisTx.status === 'expired'
                            ? 'Kedaluwarsa'
                            : qrisTx.status === 'failed'
                            ? 'Gagal'
                            : 'Menunggu Pembayaran'}
                        </span>
                      </div>

                      {qrisQrDataUrl && (
                        <div className="flex flex-col items-center justify-center bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                          <img
                            src={qrisQrDataUrl}
                            alt={`Kode QRIS ${qrisTx.referenceId}`}
                            className="w-48 h-48 object-contain"
                          />
                          <span className="font-mono-num text-xs font-bold text-slate-900">
                            {formatRupiah(qrisTx.customerPays)}
                          </span>
                          {qrisTx.expiresAt && (
                            <span className="font-mono-num text-[11px] text-slate-500">
                              Berlaku s/d {new Date(qrisTx.expiresAt).toLocaleTimeString('id-ID')}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={qrisChecking || submitting}
                          onClick={() => void checkBorderPayStatus(qrisTx.referenceId)}
                          className="flex-1 py-1.5 px-2.5 bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${qrisChecking ? 'animate-spin' : ''}`} />
                          <span>Cek Status</span>
                        </button>

                        {qrisTx.mode === 'sandbox' && qrisTx.status === 'pending' && (
                          <button
                            type="button"
                            disabled={qrisSimulating || submitting}
                            onClick={() => void handleSimulateQrisPayment()}
                            className="flex-1 py-1.5 px-2.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-lg cursor-pointer"
                          >
                            {qrisSimulating ? 'Memproses...' : 'Simulasi Bayar'}
                          </button>
                        )}

                        {qrisTx.payUrl && (
                          <a
                            href={qrisTx.payUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-1.5 px-2.5 bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-lg hover:bg-slate-100 inline-flex items-center gap-1"
                          >
                            <span>Link Bayar</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {(qrisTx.status === 'expired' || qrisTx.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => void handleCreateBorderPayQris()}
                          className="w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Buat Kode QRIS Baru
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {errorMsg}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetQrisState();
                  setPaymentModalOpen(false);
                }}
                className="flex-1 py-2 px-3 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>

              {paymentMethod === 'qris' && qrisConfig?.configured ? (
                !qrisTx ? (
                  <button
                    type="submit"
                    disabled={qrisCreating || submitting}
                    className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {qrisCreating ? 'Membuat QRIS...' : 'Buat Kode QRIS'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={qrisChecking || submitting}
                    className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {submitting
                      ? 'Menyelesaikan...'
                      : qrisChecking
                      ? 'Mengecek...'
                      : 'Verifikasi Pembayaran'}
                  </button>
                )
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {submitting
                    ? 'Memproses...'
                    : paymentMethod === 'qris'
                    ? 'Catat QRIS Manual'
                    : 'Konfirmasi & Cetak'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
