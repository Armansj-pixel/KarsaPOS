import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, QrCode } from 'lucide-react';
import type { OutletProfile } from '../types/pos';
import type { WorkspaceMode } from '../lib/store';
import type { BorderPayMode } from '../utils/borderpay';

interface SettingsViewProps {
  outlet: OutletProfile;
  mode: WorkspaceMode;
  onSaveOutlet: (input: {
    name: string;
    address: string;
    phone: string;
    taxRate: number;
    serviceChargeRate: number;
    receiptFooter: string;
  }) => Promise<void>;
  onResetWorkspace: () => Promise<void>;
}

export function SettingsView({
  outlet,
  mode,
  onSaveOutlet,
  onResetWorkspace,
}: SettingsViewProps) {
  const [name, setName] = useState(outlet.name);
  const [address, setAddress] = useState(outlet.address);
  const [phone, setPhone] = useState(outlet.phone);
  const [taxRate, setTaxRate] = useState(String(outlet.taxRate));
  const [serviceChargeRate, setServiceChargeRate] = useState(
    String(outlet.serviceChargeRate)
  );
  const [receiptFooter, setReceiptFooter] = useState(outlet.receiptFooter);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [qrisStatus, setQrisStatus] = useState<{ configured: boolean; mode: BorderPayMode } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/qris/webhook`
      : '/api/qris/webhook';

  useEffect(() => {
    setName(outlet.name);
    setAddress(outlet.address);
    setPhone(outlet.phone);
    setTaxRate(String(outlet.taxRate));
    setServiceChargeRate(String(outlet.serviceChargeRate));
    setReceiptFooter(outlet.receiptFooter);
  }, [outlet]);

  useEffect(() => {
    fetch('/api/qris/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured: boolean; mode: BorderPayMode } | null) => {
        if (data) setQrisStatus(data);
      })
      .catch(() => {
        setQrisStatus({ configured: false, mode: 'unconfigured' });
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveOutlet({
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        taxRate: Number(taxRate) || 0,
        serviceChargeRate: Number(serviceChargeRate) || 0,
        receiptFooter: receiptFooter.trim(),
      });
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await onResetWorkspace();
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Profil Outlet &amp; Tarif Pajak
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Informasi ini ditampilkan pada struk pembayaran dan digunakan dalam perhitungan otomatis kasir.
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Usaha / Outlet
              </label>
              <input
                id="set-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Telepon / WhatsApp
              </label>
              <input
                id="set-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-address" className="block text-xs font-semibold text-slate-700 mb-1">
              Alamat Outlet
            </label>
            <input
              id="set-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap untuk tercetak di struk"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-tax" className="block text-xs font-semibold text-slate-700 mb-1">
                Tarif Pajak PB1 / PPN (%)
              </label>
              <input
                id="set-tax"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label htmlFor="set-svc" className="block text-xs font-semibold text-slate-700 mb-1">
                Biaya Layanan / Service Charge (%)
              </label>
              <input
                id="set-svc"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={serviceChargeRate}
                onChange={(e) => setServiceChargeRate(e.target.value)}
                className="font-mono-num w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-footer" className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan Kaki Struk
            </label>
            <input
              id="set-footer"
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          {savedNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Pengaturan outlet berhasil disimpan.</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500">
            Mode penyimpanan: {mode === 'cloud' ? 'Firebase Cloud Sync' : 'Workspace Lokal'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <QrCode className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Integrasi QRIS BorderPay</h3>
              <p className="text-xs text-slate-500 mt-1">
                Kunci API disimpan aman di server melalui variabel lingkungan{' '}
                <code className="font-mono-num text-slate-700">BORDERPAY_API_KEY</code> pada panel Secrets atau Environment Variables.
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-semibold shrink-0 ${
              qrisStatus?.configured ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {qrisStatus === null
              ? 'Memeriksa...'
              : qrisStatus.mode === 'sandbox'
              ? 'Terhubung (Sandbox)'
              : qrisStatus.mode === 'live'
              ? 'Terhubung (Live)'
              : 'Belum Dikonfigurasi'}
          </span>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-700">Endpoint Webhook BorderPay</p>
            <p className="font-mono-num text-xs text-slate-600 truncate">{webhookUrl}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(webhookUrl).then(() => {
                setCopiedWebhook(true);
                window.setTimeout(() => setCopiedWebhook(false), 2000);
              });
            }}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedWebhook ? 'Tersalin' : 'Salin URL Webhook'}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Bersihkan Data Operasional</h3>
            <p className="text-xs text-slate-500 mt-1">
              Menghapus seluruh bahan baku, menu resep, tiket KDS, kartu stok, dan buku keuangan untuk memulai pembukuan dari nol.
            </p>
          </div>
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-4 py-2 bg-white border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Reset Seluruh Data Outlet
          </button>
        ) : (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 space-y-3">
            <p className="text-xs font-semibold text-red-800">
              Tindakan ini tidak dapat dibatalkan. Yakin ingin menghapus semua data operasional?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleReset()}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {resetting ? 'Menghapus...' : 'Ya, Hapus Semua'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
