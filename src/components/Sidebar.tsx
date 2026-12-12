import {
  ChefHat,
  ClipboardList,
  Package,
  Settings,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import type { ActiveTab } from '../types/pos';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeKdsCount: number;
  lowStockCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  activeKdsCount,
  lowStockCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof ShoppingBag;
    count?: number;
    alert?: boolean;
  }> = [
    { id: 'pos', label: 'Kasir (POS)', icon: ShoppingBag },
    {
      id: 'kds',
      label: 'Kitchen Display',
      icon: ChefHat,
      count: activeKdsCount > 0 ? activeKdsCount : undefined,
    },
    { id: 'menu', label: 'Menu & Resep BOM', icon: ClipboardList },
    {
      id: 'inventory',
      label: 'Stok & Bahan',
      icon: Package,
      count: lowStockCount > 0 ? lowStockCount : undefined,
      alert: lowStockCount > 0,
    },
    { id: 'finance', label: 'Keuangan', icon: Wallet },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  const handleNav = (id: ActiveTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-emerald-600 flex items-center justify-center font-display font-bold text-sm text-white">
              K
            </div>
            <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
              KarsaPOS
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Navigasi Utama" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono-num text-xs font-semibold px-1.5 py-0.5 rounded ${
                      isActive
                        ? 'bg-slate-800 text-white'
                        : item.alert
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
          KarsaPOS Enterprise
        </div>
      </aside>
    </>
  );
}
