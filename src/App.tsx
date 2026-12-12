import { useMemo, useState } from 'react';
import type { ActiveTab, Order } from './types/pos';
import { usePosStore } from './lib/store';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PosView } from './components/PosView';
import { KdsView } from './components/KdsView';
import { MenuBomView } from './components/MenuBomView';
import { InventoryView } from './components/InventoryView';
import { FinanceView } from './components/FinanceView';
import { SettingsView } from './components/SettingsView';
import { ReceiptModal } from './components/ReceiptModal';

function PosWorkspace() {
  const store = usePosStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const activeKdsCount = useMemo(
    () =>
      store.orders.filter(
        (o) =>
          o.kdsStatus === 'pending' ||
          o.kdsStatus === 'preparing' ||
          o.kdsStatus === 'ready'
      ).length,
    [store.orders]
  );

  const lowStockCount = useMemo(
    () => store.ingredients.filter((i) => i.stock <= i.minStock).length,
    [store.ingredients]
  );

  if (!store.authReady && store.mode !== 'local') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">
          Menyiapkan sistem KarsaPOS...
        </div>
      </div>
    );
  }

  if (store.mode === 'none') {
    return (
      <AuthGate
        authError={store.authError}
        onGoogleSignIn={store.signInWithGoogle}
        onEnterLocalMode={store.enterLocalMode}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeKdsCount={activeKdsCount}
        lowStockCount={lowStockCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <TopBar
          outletName={store.outlet.name}
          activeTab={activeTab}
          mode={store.mode}
          userEmail={store.user?.email}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onLogout={store.logout}
        />

        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          {store.mode === 'cloud' && store.loadingCloud ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Menyinkronkan data outlet dari Firebase Firestore...
            </div>
          ) : (
            <>
              {activeTab === 'pos' && (
                <PosView
                  outlet={store.outlet}
                  products={store.products}
                  ingredientsById={store.ingredientsById}
                  onCheckout={store.checkoutOrder}
                  onOrderCompleted={(ord) => setReceiptOrder(ord)}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'kds' && (
                <KdsView
                  orders={store.orders}
                  onUpdateStatus={store.updateOrderKdsStatus}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'menu' && (
                <MenuBomView
                  products={store.products}
                  ingredients={store.ingredients}
                  ingredientsById={store.ingredientsById}
                  onSaveProduct={store.saveProduct}
                  onToggleActive={store.toggleProductActive}
                  onDeleteProduct={store.deleteProduct}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView
                  ingredients={store.ingredients}
                  stockMovements={store.stockMovements}
                  onSaveIngredient={store.saveIngredient}
                  onDeleteIngredient={store.deleteIngredient}
                  onRestockIngredient={store.restockIngredient}
                  onAdjustStock={store.adjustIngredientStock}
                />
              )}

              {activeTab === 'finance' && (
                <FinanceView
                  entries={store.financeEntries}
                  onAddEntry={store.addFinanceEntry}
                  onDeleteEntry={store.deleteFinanceEntry}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  outlet={store.outlet}
                  mode={store.mode}
                  onSaveOutlet={store.saveOutletProfile}
                  onResetWorkspace={store.resetWorkspaceData}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ReceiptModal
        order={receiptOrder}
        outlet={store.outlet}
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PosWorkspace />
    </ErrorBoundary>
  );
}
