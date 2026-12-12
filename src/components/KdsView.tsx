import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChefHat, Clock, Flame, PackageCheck, XCircle } from 'lucide-react';
import type { ActiveTab, KdsStatus, Order } from '../types/pos';
import { buildIngredientRequirementsForOrder, formatQty } from '../utils/posEngine';

interface KdsViewProps {
  orders: Order[];
  onUpdateStatus: (orderId: string, nextStatus: KdsStatus) => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

type KdsFilter = 'active' | 'pending' | 'preparing' | 'ready' | 'completed';

const STATUS_META: Record<
  KdsStatus,
  { label: string; headerClass: string; badgeClass: string }
> = {
  pending: {
    label: 'Menunggu',
    headerClass: 'bg-amber-50 border-b border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  preparing: {
    label: 'Dimasak',
    headerClass: 'bg-sky-50 border-b border-sky-200',
    badgeClass: 'bg-sky-100 text-sky-800',
  },
  ready: {
    label: 'Siap Saji',
    headerClass: 'bg-emerald-50 border-b border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
  completed: {
    label: 'Selesai',
    headerClass: 'bg-slate-50 border-b border-slate-200',
    badgeClass: 'bg-slate-200 text-slate-700',
  },
  cancelled: {
    label: 'Dibatalkan',
    headerClass: 'bg-red-50 border-b border-red-200',
    badgeClass: 'bg-red-100 text-red-700',
  },
};

const ORDER_TYPE_LABEL = {
  dine_in: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
} as const;

function formatElapsed(createdAt: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - createdAt) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function KdsView({ orders, onUpdateStatus, onNavigate }: KdsViewProps) {
  const [filter, setFilter] = useState<KdsFilter>('active');
  const [showBomDetail, setShowBomDetail] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const counts = useMemo(() => {
    let pending = 0;
    let preparing = 0;
    let ready = 0;
    let completed = 0;
    for (const o of orders) {
      if (o.kdsStatus === 'pending') pending += 1;
      else if (o.kdsStatus === 'preparing') preparing += 1;
      else if (o.kdsStatus === 'ready') ready += 1;
      else if (o.kdsStatus === 'completed') completed += 1;
    }
    return {
      active: pending + preparing + ready,
      pending,
      preparing,
      ready,
      completed,
    };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filter === 'active') {
        return o.kdsStatus === 'pending' || o.kdsStatus === 'preparing' || o.kdsStatus === 'ready';
      }
      return o.kdsStatus === filter;
    });
  }, [orders, filter]);

  const handleTransition = async (orderId: string, nextStatus: KdsStatus) => {
    setUpdatingId(orderId);
    try {
      await onUpdateStatus(orderId, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'active', label: `Aktif (${counts.active})` },
              { id: 'pending', label: `Menunggu (${counts.pending})` },
              { id: 'preparing', label: `Dimasak (${counts.preparing})` },
              { id: 'ready', label: `Siap Saji (${counts.ready})` },
              { id: 'completed', label: `Selesai (${counts.completed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showBomDetail}
            onChange={(e) => setShowBomDetail(e.target.checked)}
            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
          />
          <span>Tampilkan Rincian Bahan Baku (BOM)</span>
        </label>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
            <ChefHat className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-900">
              {orders.length === 0
                ? 'Antrean Kitchen Display Masih Kosong'
                : 'Tidak Ada Tiket pada Filter Ini'}
            </h2>
            <p className="text-sm text-slate-500">
              {orders.length === 0
                ? 'Pesanan yang dibayar melalui Kasir (POS) akan otomatis muncul di layar dapur beserta daftar bahan bakunya.'
                : 'Semua pesanan pada status ini sudah selesai diproses atau coba ganti tab status.'}
            </p>
          </div>
          {orders.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
            >
              Buka Kasir (POS)
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {visibleOrders.map((order) => {
            const meta = STATUS_META[order.kdsStatus];
            const needs = buildIngredientRequirementsForOrder(order.items);
            const isBusy = updatingId === order.id;
            const targetPrepMins = order.items.reduce(
              (max, it) => Math.max(max, it.prepMinutes || 5),
              5
            );
            const elapsedMins = Math.floor(Math.max(0, now - order.createdAt) / 60000);
            const isOverdue =
              order.kdsStatus !== 'completed' &&
              order.kdsStatus !== 'cancelled' &&
              elapsedMins >= targetPrepMins;

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className={`px-4 py-3 flex items-center justify-between gap-2 ${meta.headerClass}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-sm font-bold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {ORDER_TYPE_LABEL[order.orderType]} <span aria-hidden="true">·</span>{' '}
                      <span className="font-semibold text-slate-800">{order.tableOrCustomer}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div
                      className={`inline-flex items-center gap-1 font-mono-num text-xs font-semibold ${
                        isOverdue ? 'text-red-700' : 'text-slate-700'
                      }`}
                    >
                      <Clock className={`w-3.5 h-3.5 ${isOverdue ? 'text-red-600' : 'text-slate-500'}`} />
                      <span>{formatElapsed(order.createdAt, now)}</span>
                    </div>
                    <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                      Target {targetPrepMins} mnt ·{' '}
                      {new Date(order.createdAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>

                <div className="p-4 space-y-4 flex-1">
                  <div className="space-y-2.5">
                    {order.items.map((item, idx) => (
                      <div key={`${item.productId}-${idx}`} className="space-y-0.5">
                        <div className="flex items-start justify-between gap-2 text-sm">
                          <span className="font-bold text-slate-900">
                            <span className="font-mono-num text-emerald-700 mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.productName}
                          </span>
                        </div>
                        {item.note && (
                          <p className="text-xs text-amber-800 bg-amber-50 px-2 py-1 rounded">
                            Catatan: {item.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {order.notes && (
                    <div className="text-xs text-slate-700 bg-slate-100 px-3 py-2 rounded-lg">
                      <span className="font-semibold">Catatan Order:</span> {order.notes}
                    </div>
                  )}

                  {showBomDetail && needs.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Kebutuhan Bahan Baku:
                      </p>
                      <ul className="space-y-1">
                        {needs.map((n) => (
                          <li
                            key={n.ingredientId}
                            className="flex items-center justify-between text-xs text-slate-700"
                          >
                            <span>{n.ingredientName}</span>
                            <span className="font-mono-num font-semibold text-slate-900">
                              {formatQty(n.quantity)} {n.unit}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {order.kdsStatus !== 'completed' && order.kdsStatus !== 'cancelled' && (
                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
                    {order.kdsStatus === 'pending' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTransition(order.id, 'preparing')}
                        className="flex-1 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Flame className="w-3.5 h-3.5 text-amber-400" />
                        <span>Mulai Masak</span>
                      </button>
                    )}
                    {order.kdsStatus === 'preparing' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTransition(order.id, 'ready')}
                        className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        <span>Siap Saji</span>
                      </button>
                    )}
                    {order.kdsStatus === 'ready' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTransition(order.id, 'completed')}
                        className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Selesaikan</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTransition(order.id, 'cancelled')}
                      aria-label={`Batalkan ${order.orderNumber}`}
                      className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 border border-slate-200 bg-white rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
