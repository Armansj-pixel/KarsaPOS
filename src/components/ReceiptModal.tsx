import { Printer, X } from 'lucide-react';
import type { Order, OutletProfile } from '../types/pos';
import { formatRupiah } from '../utils/posEngine';

interface ReceiptModalProps {
  order: Order | null;
  outlet: OutletProfile;
  onClose: () => void;
}

const ORDER_TYPE_LABEL = {
  dine_in: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
} as const;

const PAYMENT_LABEL = {
  tunai: 'Tunai',
  qris: 'QRIS',
  debit: 'Kartu Debit',
  transfer: 'Transfer Bank',
} as const;

export function ReceiptModal({ order, outlet, onClose }: ReceiptModalProps) {
  if (!order) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 id="receipt-title" className="text-sm font-bold text-slate-900">
            Struk Pembayaran · {order.orderNumber}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="printable-receipt" className="p-5 space-y-4 text-xs text-slate-700">
          <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-300">
            <p className="font-display font-bold text-base text-slate-900">{outlet.name}</p>
            {outlet.address && <p className="text-slate-500">{outlet.address}</p>}
            {outlet.phone && <p className="text-slate-500 font-mono-num">{outlet.phone}</p>}
          </div>

          <div className="space-y-1 pb-3 border-b border-dashed border-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-500">No. Order</span>
              <span className="font-mono-num font-semibold text-slate-900">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Waktu</span>
              <span className="font-mono-num">
                {new Date(order.createdAt).toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tipe / Meja</span>
              <span className="font-medium text-slate-900">
                {ORDER_TYPE_LABEL[order.orderType]} · {order.tableOrCustomer}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kasir</span>
              <span>{order.cashierName}</span>
            </div>
          </div>

          <div className="space-y-2 pb-3 border-b border-dashed border-slate-300">
            {order.items.map((item, idx) => (
              <div key={`${item.productId}-${idx}`} className="space-y-0.5">
                <div className="flex justify-between font-medium text-slate-900">
                  <span>
                    {item.quantity}x {item.productName}
                  </span>
                  <span className="font-mono-num">
                    {formatRupiah(item.unitPrice * item.quantity)}
                  </span>
                </div>
                {item.note && (
                  <p className="text-[11px] text-slate-500 pl-3">Catatan: {item.note}</p>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span className="font-mono-num">{formatRupiah(order.subtotal)}</span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Diskon</span>
                <span className="font-mono-num">-{formatRupiah(order.discount)}</span>
              </div>
            )}
            {order.serviceChargeAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Biaya Layanan</span>
                <span className="font-mono-num">{formatRupiah(order.serviceChargeAmount)}</span>
              </div>
            )}
            {order.taxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Pajak</span>
                <span className="font-mono-num">{formatRupiah(order.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm text-slate-900">
              <span>Total</span>
              <span className="font-mono-num">{formatRupiah(order.total)}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-slate-500">Bayar ({PAYMENT_LABEL[order.paymentMethod]})</span>
              <span className="font-mono-num">{formatRupiah(order.amountPaid)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kembali</span>
              <span className="font-mono-num font-semibold text-slate-900">
                {formatRupiah(order.changeAmount)}
              </span>
            </div>
          </div>

          {outlet.receiptFooter && (
            <p className="text-center text-[11px] text-slate-500 pt-3 border-t border-dashed border-slate-300">
              {outlet.receiptFooter}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 py-2 px-3 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Struk</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 px-3 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 cursor-pointer"
          >
            Pesanan Baru
          </button>
        </div>
      </div>
    </div>
  );
}
