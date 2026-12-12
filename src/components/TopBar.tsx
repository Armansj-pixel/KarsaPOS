import { LogOut, Menu } from 'lucide-react';
import type { ActiveTab } from '../types/pos';
import type { WorkspaceMode } from '../lib/store';

interface TopBarProps {
  outletName: string;
  activeTab: ActiveTab;
  mode: WorkspaceMode;
  userEmail?: string | null;
  onOpenMobileNav: () => void;
  onLogout: () => Promise<void>;
}

const TAB_LABELS: Record<ActiveTab, string> = {
  pos: 'Kasir (POS)',
  kds: 'Kitchen Display (KDS)',
  menu: 'Menu & Resep BOM',
  inventory: 'Manajemen Stok & Bahan',
  finance: 'Keuangan & Buku Besar',
  settings: 'Pengaturan Outlet',
};

export function TopBar({
  outletName,
  activeTab,
  mode,
  userEmail,
  onOpenMobileNav,
  onLogout,
}: TopBarProps) {
  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Buka menu navigasi"
          className="p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-semibold text-slate-900 truncate max-w-[160px] sm:max-w-xs">
            {outletName}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <h1 className="font-medium text-slate-600 truncate">
            {TAB_LABELS[activeTab]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
          {mode === 'cloud' ? `Cloud Sync · ${userEmail || 'Terhubung'}` : 'Workspace Lokal'}
        </span>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </header>
  );
}
