import { ChefHat, Database, Lock, Receipt, Wallet } from 'lucide-react';

interface AuthGateProps {
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onEnterLocalMode: () => void;
}

export function AuthGate({ authError, onGoogleSignIn, onEnterLocalMode }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between bg-slate-900 text-white">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center font-display font-bold text-white">
                K
              </div>
              <span className="font-display font-bold text-xl tracking-tight">KarsaPOS</span>
            </div>
            <div className="space-y-3">
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight leading-tight text-balance">
                Sistem Kasir, Dapur KDS, Stok &amp; Keuangan Terpadu
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                Dirancang siap pakai tanpa data dummy. Kelola pesanan kasir, pantau produksi dapur secara real-time, potong stok bahan baku otomatis via resep, dan catat pembukuan laba rugi dalam satu alur kerja.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-8 mt-8 border-t border-slate-800 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <Receipt className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Kasir &amp; Struk Cepat</p>
                <p className="text-slate-400 mt-0.5">Dine-in, takeaway, pajak &amp; multi-pembayaran</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ChefHat className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Kitchen Display (KDS)</p>
                <p className="text-slate-400 mt-0.5">Antrean dapur dengan rincian takaran bahan</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Database className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Resep BOM &amp; Kartu Stok</p>
                <p className="text-slate-400 mt-0.5">Hitung HPP otomatis &amp; lacak mutasi barang</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Wallet className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Buku Besar Keuangan</p>
                <p className="text-slate-400 mt-0.5">Laba kotor, biaya operasional &amp; ekspor CSV</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 p-8 lg:p-10 flex flex-col justify-center space-y-6">
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-slate-900">Buka Outlet Anda</h2>
            <p className="text-sm text-slate-500">
              Pilih metode penyimpanan data untuk mulai mengoperasikan kasir dan inventori.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              <Lock className="w-4 h-4" />
              <span>Masuk dengan Google (Cloud Sync)</span>
            </button>

            <button
              type="button"
              onClick={onEnterLocalMode}
              className="w-full py-3 px-4 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Mulai Workspace Lokal (Perangkat Ini)
            </button>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Cloud Sync menyimpan data ke Firebase Firestore secara real-time lintas perangkat. Workspace Lokal menyimpan data di browser perangkat ini tanpa akun.
          </p>
        </div>
      </div>
    </div>
  );
}
