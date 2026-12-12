import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import type {
  CartItem,
  FinanceEntry,
  FinanceEntryType,
  Ingredient,
  KdsStatus,
  MenuProduct,
  Order,
  OrderItem,
  OrderType,
  OutletProfile,
  PaymentMethod,
  RecipeIngredient,
  StockMovement,
  StockMovementType,
} from '../types/pos';
import {
  buildIngredientRequirementsFromCart,
  calculateCartTotals,
  calculateProductCogs,
  clampText,
  computeWeightedAverageCost,
  formatOrderNumber,
  getTodayDateIso,
  validateCartStock,
} from '../utils/posEngine';

const LOCAL_STORAGE_KEY = 'karsapos_workspace_v1';
const LOCAL_MODE_KEY = 'karsapos_mode_v1';

interface LocalWorkspaceData {
  outlet: OutletProfile;
  ingredients: Ingredient[];
  products: MenuProduct[];
  orders: Order[];
  stockMovements: StockMovement[];
  financeEntries: FinanceEntry[];
}

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function createDefaultOutlet(ownerId: string): OutletProfile {
  const now = Date.now();
  return {
    id: ownerId,
    ownerId,
    name: 'Outlet Utama',
    address: '',
    phone: '',
    taxRate: 10,
    serviceChargeRate: 0,
    receiptFooter: 'Terima kasih atas kunjungan Anda.',
    orderCounter: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function createEmptyLocalWorkspace(): LocalWorkspaceData {
  return {
    outlet: createDefaultOutlet('local-owner'),
    ingredients: [],
    products: [],
    orders: [],
    stockMovements: [],
    financeEntries: [],
  };
}

function loadLocalWorkspace(): LocalWorkspaceData {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createEmptyLocalWorkspace();
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceData>;
    return {
      outlet: parsed.outlet || createDefaultOutlet('local-owner'),
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      financeEntries: Array.isArray(parsed.financeEntries) ? parsed.financeEntries : [],
    };
  } catch {
    return createEmptyLocalWorkspace();
  }
}

function tsToMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export type WorkspaceMode = 'none' | 'cloud' | 'local';

export function usePosStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        localStorage.setItem(LOCAL_MODE_KEY, 'local');
        return 'local';
      }
      if (localStorage.getItem(LOCAL_MODE_KEY) === 'local') {
        return 'local';
      }
    } catch {
      // ignore
    }
    return 'none';
  });

  const [localData, setLocalData] = useState<LocalWorkspaceData>(() => loadLocalWorkspace());
  const [cloudOutlet, setCloudOutlet] = useState<OutletProfile | null>(null);
  const [cloudIngredients, setCloudIngredients] = useState<Ingredient[]>([]);
  const [cloudProducts, setCloudProducts] = useState<MenuProduct[]>([]);
  const [cloudOrders, setCloudOrders] = useState<Order[]>([]);
  const [cloudMovements, setCloudMovements] = useState<StockMovement[]>([]);
  const [cloudFinance, setCloudFinance] = useState<FinanceEntry[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setMode('cloud');
        try {
          localStorage.removeItem(LOCAL_MODE_KEY);
        } catch {
          // ignore
        }
      }
    });
    return unsub;
  }, []);

  // Persist local workspace whenever changed in local mode
  useEffect(() => {
    if (mode === 'local') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localData));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [localData, mode]);

  // Bootstrap and subscribe to Cloud Firestore when authenticated
  useEffect(() => {
    if (!authReady || mode !== 'cloud' || !user) return;
    const uid = user.uid;
    let active = true;
    setLoadingCloud(true);

    const outletRef = doc(db, 'outlets', uid);

    async function ensureOutletDoc() {
      let snap;
      try {
        snap = await getDoc(outletRef);
      } catch (err) {
        if (active) {
          try {
            handleFirestoreError(err, OperationType.GET, `outlets/${uid}`);
          } catch (wrapped) {
            setAsyncError(wrapped as Error);
          }
        }
        return;
      }

      if (!snap.exists() && active) {
        try {
          await setDoc(outletRef, {
            ownerId: uid,
            name: 'Outlet Utama',
            address: '',
            phone: '',
            taxRate: 10,
            serviceChargeRate: 0,
            receiptFooter: 'Terima kasih atas kunjungan Anda.',
            orderCounter: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (active) {
            try {
              handleFirestoreError(err, OperationType.CREATE, `outlets/${uid}`);
            } catch (wrapped) {
              setAsyncError(wrapped as Error);
            }
          }
        }
      }
    }

    void ensureOutletDoc();

    const unsubOutlet = onSnapshot(
      outletRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setCloudOutlet({
            id: snap.id,
            ownerId: d.ownerId,
            name: d.name,
            address: d.address || '',
            phone: d.phone || '',
            taxRate: Number(d.taxRate ?? 10),
            serviceChargeRate: Number(d.serviceChargeRate ?? 0),
            receiptFooter: d.receiptFooter || '',
            orderCounter: Number(d.orderCounter ?? 0),
            createdAt: tsToMillis(d.createdAt),
            updatedAt: tsToMillis(d.updatedAt),
          });
          setLoadingCloud(false);
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `outlets/${uid}`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    const ingQ = query(
      collection(db, `outlets/${uid}/ingredients`),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubIng = onSnapshot(
      ingQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: x.ownerId,
            sku: x.sku,
            name: x.name,
            category: x.category,
            unit: x.unit,
            stock: Number(x.stock ?? 0),
            minStock: Number(x.minStock ?? 0),
            costPerUnit: Number(x.costPerUnit ?? 0),
            createdAt: tsToMillis(x.createdAt),
            updatedAt: tsToMillis(x.updatedAt),
          };
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCloudIngredients(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `outlets/${uid}/ingredients`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    const prodQ = query(
      collection(db, `outlets/${uid}/products`),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubProd = onSnapshot(
      prodQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: x.ownerId,
            sku: x.sku,
            name: x.name,
            category: x.category,
            price: Number(x.price ?? 0),
            prepMinutes: Number(x.prepMinutes ?? 5),
            isActive: Boolean(x.isActive),
            recipe: Array.isArray(x.recipe) ? x.recipe : [],
            createdAt: tsToMillis(x.createdAt),
            updatedAt: tsToMillis(x.updatedAt),
          };
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCloudProducts(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `outlets/${uid}/products`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    const ordQ = query(
      collection(db, `outlets/${uid}/orders`),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubOrd = onSnapshot(
      ordQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: x.ownerId,
            orderNumber: x.orderNumber,
            orderType: x.orderType,
            tableOrCustomer: x.tableOrCustomer,
            cashierName: x.cashierName,
            notes: x.notes || '',
            items: Array.isArray(x.items) ? x.items : [],
            subtotal: Number(x.subtotal ?? 0),
            discount: Number(x.discount ?? 0),
            taxAmount: Number(x.taxAmount ?? 0),
            serviceChargeAmount: Number(x.serviceChargeAmount ?? 0),
            total: Number(x.total ?? 0),
            totalCogs: Number(x.totalCogs ?? 0),
            paymentMethod: x.paymentMethod,
            amountPaid: Number(x.amountPaid ?? 0),
            changeAmount: Number(x.changeAmount ?? 0),
            kdsStatus: x.kdsStatus,
            createdAt: tsToMillis(x.createdAt),
            updatedAt: tsToMillis(x.updatedAt),
          };
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setCloudOrders(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `outlets/${uid}/orders`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    const movQ = query(
      collection(db, `outlets/${uid}/stockMovements`),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubMov = onSnapshot(
      movQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: x.ownerId,
            ingredientId: x.ingredientId,
            ingredientName: x.ingredientName,
            unit: x.unit,
            type: x.type,
            quantityDelta: Number(x.quantityDelta ?? 0),
            balanceAfter: Number(x.balanceAfter ?? 0),
            unitCost: Number(x.unitCost ?? 0),
            totalCost: Number(x.totalCost ?? 0),
            referenceId: x.referenceId || '',
            note: x.note || '',
            createdAt: tsToMillis(x.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setCloudMovements(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `outlets/${uid}/stockMovements`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    const finQ = query(
      collection(db, `outlets/${uid}/financeEntries`),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubFin = onSnapshot(
      finQ,
      (snap) => {
        const list = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: x.ownerId,
            type: x.type,
            category: x.category,
            description: x.description,
            amount: Number(x.amount ?? 0),
            cogsAmount: Number(x.cogsAmount ?? 0),
            paymentMethod: x.paymentMethod,
            referenceId: x.referenceId || '',
            entryDate: x.entryDate,
            createdAt: tsToMillis(x.createdAt),
          };
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setCloudFinance(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `outlets/${uid}/financeEntries`);
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    return () => {
      active = false;
      unsubOutlet();
      unsubIng();
      unsubProd();
      unsubOrd();
      unsubMov();
      unsubFin();
    };
  }, [authReady, mode, user]);

  const outlet = useMemo(
    () => (mode === 'cloud' ? cloudOutlet || createDefaultOutlet(user?.uid || 'cloud') : localData.outlet),
    [mode, cloudOutlet, user?.uid, localData.outlet]
  );
  const ingredients = mode === 'cloud' ? cloudIngredients : localData.ingredients;
  const products = mode === 'cloud' ? cloudProducts : localData.products;
  const orders = mode === 'cloud' ? cloudOrders : localData.orders;
  const stockMovements = mode === 'cloud' ? cloudMovements : localData.stockMovements;
  const financeEntries = mode === 'cloud' ? cloudFinance : localData.financeEntries;

  const ingredientsById = useMemo(() => {
    const map: Record<string, Ingredient> = {};
    for (const ing of ingredients) map[ing.id] = ing;
    return map;
  }, [ingredients]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setMode('cloud');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      setAuthError(msg);
    }
  }, []);

  const enterLocalMode = useCallback(() => {
    setAuthError(null);
    setMode('local');
    try {
      localStorage.setItem(LOCAL_MODE_KEY, 'local');
    } catch {
      // ignore
    }
  }, []);

  const logout = useCallback(async () => {
    if (mode === 'cloud') {
      await signOut(auth);
    }
    setMode('none');
    try {
      localStorage.removeItem(LOCAL_MODE_KEY);
    } catch {
      // ignore
    }
  }, [mode]);

  // --- Mutations ---
  const saveOutletProfile = useCallback(
    async (input: {
      name: string;
      address: string;
      phone: string;
      taxRate: number;
      serviceChargeRate: number;
      receiptFooter: string;
    }) => {
      const payload = {
        name: clampText(input.name, 100) || 'Outlet Utama',
        address: clampText(input.address, 250),
        phone: clampText(input.phone, 32),
        taxRate: Math.max(0, Math.min(100, Number(input.taxRate) || 0)),
        serviceChargeRate: Math.max(0, Math.min(100, Number(input.serviceChargeRate) || 0)),
        receiptFooter: clampText(input.receiptFooter, 200),
      };

      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          outlet: { ...prev.outlet, ...payload, updatedAt: Date.now() },
        }));
        return;
      }

      if (!user) return;
      const path = `outlets/${user.uid}`;
      try {
        await updateDoc(doc(db, path), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [mode, user]
  );

  const saveIngredient = useCallback(
    async (input: {
      id?: string;
      sku: string;
      name: string;
      category: string;
      unit: string;
      stock: number;
      minStock: number;
      costPerUnit: number;
    }) => {
      const now = Date.now();
      const isEdit = Boolean(input.id);
      const id = input.id || createId('ing');
      const sku = clampText(input.sku, 40) || `BHN-${String(ingredients.length + 1).padStart(3, '0')}`;
      const name = clampText(input.name, 100);
      const category = clampText(input.category, 60) || 'Umum';
      const unit = clampText(input.unit, 24) || 'pcs';
      const stock = Math.max(0, Number(input.stock) || 0);
      const minStock = Math.max(0, Number(input.minStock) || 0);
      const costPerUnit = Math.max(0, Number(input.costPerUnit) || 0);

      if (!name) throw new Error('Nama bahan baku wajib diisi.');

      if (mode === 'local') {
        setLocalData((prev) => {
          if (isEdit) {
            return {
              ...prev,
              ingredients: prev.ingredients.map((item) =>
                item.id === id
                  ? { ...item, sku, name, category, unit, minStock, costPerUnit, updatedAt: now }
                  : item
              ),
            };
          }
          const newIng: Ingredient = {
            id,
            ownerId: prev.outlet.ownerId,
            sku,
            name,
            category,
            unit,
            stock,
            minStock,
            costPerUnit,
            createdAt: now,
            updatedAt: now,
          };
          const movs = [...prev.stockMovements];
          if (stock > 0) {
            movs.unshift({
              id: createId('mov'),
              ownerId: prev.outlet.ownerId,
              ingredientId: id,
              ingredientName: name,
              unit,
              type: 'adjustment_in',
              quantityDelta: stock,
              balanceAfter: stock,
              unitCost: costPerUnit,
              totalCost: Math.round(stock * costPerUnit),
              referenceId: id,
              note: 'Stok awal bahan baku',
              createdAt: now,
            });
          }
          return {
            ...prev,
            ingredients: [...prev.ingredients, newIng].sort((a, b) => a.name.localeCompare(b.name)),
            stockMovements: movs,
          };
        });
        return;
      }

      if (!user) return;
      const uid = user.uid;
      if (isEdit) {
        const path = `outlets/${uid}/ingredients/${id}`;
        try {
          await updateDoc(doc(db, path), {
            sku,
            name,
            category,
            unit,
            minStock,
            costPerUnit,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        const batch = writeBatch(db);
        const ingPath = `outlets/${uid}/ingredients/${id}`;
        batch.set(doc(db, ingPath), {
          ownerId: uid,
          sku,
          name,
          category,
          unit,
          stock,
          minStock,
          costPerUnit,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (stock > 0) {
          const movId = createId('mov');
          batch.set(doc(db, `outlets/${uid}/stockMovements/${movId}`), {
            ownerId: uid,
            ingredientId: id,
            ingredientName: name,
            unit,
            type: 'adjustment_in',
            quantityDelta: stock,
            balanceAfter: stock,
            unitCost: costPerUnit,
            totalCost: Math.round(stock * costPerUnit),
            referenceId: id,
            note: 'Stok awal bahan baku',
            createdAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, ingPath);
        }
      }
    },
    [ingredients.length, mode, user]
  );

  const deleteIngredient = useCallback(
    async (ingredientId: string) => {
      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          ingredients: prev.ingredients.filter((i) => i.id !== ingredientId),
        }));
        return;
      }
      if (!user) return;
      const path = `outlets/${user.uid}/ingredients/${ingredientId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [mode, user]
  );

  const restockIngredient = useCallback(
    async (input: {
      ingredient: Ingredient;
      addedQty: number;
      purchaseUnitCost: number;
      note: string;
      recordFinanceExpense: boolean;
      paymentMethod: string;
    }) => {
      const qty = Math.max(0, Number(input.addedQty) || 0);
      if (qty <= 0) throw new Error('Jumlah pembelian stok harus lebih dari 0.');
      const unitCost = Math.max(0, Number(input.purchaseUnitCost) || 0);
      const totalPurchaseCost = Math.round(qty * unitCost);
      const newStock = Math.round((input.ingredient.stock + qty) * 100) / 100;
      const newWac = computeWeightedAverageCost(
        input.ingredient.stock,
        input.ingredient.costPerUnit,
        qty,
        unitCost
      );
      const note = clampText(input.note || 'Pembelian stok bahan', 250);
      const now = Date.now();
      const movId = createId('mov');
      const finId = createId('fin');

      if (mode === 'local') {
        setLocalData((prev) => {
          const mov: StockMovement = {
            id: movId,
            ownerId: prev.outlet.ownerId,
            ingredientId: input.ingredient.id,
            ingredientName: input.ingredient.name,
            unit: input.ingredient.unit,
            type: 'restock',
            quantityDelta: qty,
            balanceAfter: newStock,
            unitCost,
            totalCost: totalPurchaseCost,
            referenceId: input.ingredient.id,
            note,
            createdAt: now,
          };
          const finEntries = [...prev.financeEntries];
          if (input.recordFinanceExpense && totalPurchaseCost > 0) {
            finEntries.unshift({
              id: finId,
              ownerId: prev.outlet.ownerId,
              type: 'expense',
              category: 'Pembelian Stok',
              description: clampText(`Restock ${input.ingredient.name} (${qty} ${input.ingredient.unit})`, 200),
              amount: totalPurchaseCost,
              cogsAmount: 0,
              paymentMethod: clampText(input.paymentMethod || 'tunai', 32),
              referenceId: movId,
              entryDate: getTodayDateIso(),
              createdAt: now,
            });
          }
          return {
            ...prev,
            ingredients: prev.ingredients.map((i) =>
              i.id === input.ingredient.id
                ? { ...i, stock: newStock, costPerUnit: newWac, updatedAt: now }
                : i
            ),
            stockMovements: [mov, ...prev.stockMovements],
            financeEntries: finEntries,
          };
        });
        return;
      }

      if (!user) return;
      const uid = user.uid;
      const batch = writeBatch(db);
      const ingRef = doc(db, `outlets/${uid}/ingredients/${input.ingredient.id}`);
      batch.update(ingRef, {
        stock: newStock,
        costPerUnit: newWac,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `outlets/${uid}/stockMovements/${movId}`), {
        ownerId: uid,
        ingredientId: input.ingredient.id,
        ingredientName: input.ingredient.name,
        unit: input.ingredient.unit,
        type: 'restock',
        quantityDelta: qty,
        balanceAfter: newStock,
        unitCost,
        totalCost: totalPurchaseCost,
        referenceId: input.ingredient.id,
        note,
        createdAt: serverTimestamp(),
      });
      if (input.recordFinanceExpense && totalPurchaseCost > 0) {
        batch.set(doc(db, `outlets/${uid}/financeEntries/${finId}`), {
          ownerId: uid,
          type: 'expense',
          category: 'Pembelian Stok',
          description: clampText(`Restock ${input.ingredient.name} (${qty} ${input.ingredient.unit})`, 200),
          amount: totalPurchaseCost,
          cogsAmount: 0,
          paymentMethod: clampText(input.paymentMethod || 'tunai', 32),
          referenceId: movId,
          entryDate: getTodayDateIso(),
          createdAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `outlets/${uid}/ingredients/${input.ingredient.id}`);
      }
    },
    [mode, user]
  );

  const adjustIngredientStock = useCallback(
    async (input: {
      ingredient: Ingredient;
      type: Extract<StockMovementType, 'adjustment_in' | 'adjustment_out' | 'waste'>;
      quantity: number;
      note: string;
    }) => {
      const qty = Math.max(0, Number(input.quantity) || 0);
      if (qty <= 0) throw new Error('Jumlah penyesuaian harus lebih dari 0.');
      const delta = input.type === 'adjustment_in' ? qty : -qty;
      const newStock = Math.max(0, Math.round((input.ingredient.stock + delta) * 100) / 100);
      const actualDelta = Math.round((newStock - input.ingredient.stock) * 100) / 100;
      const note = clampText(input.note || 'Penyesuaian opname stok', 250);
      const movId = createId('mov');
      const now = Date.now();

      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          ingredients: prev.ingredients.map((i) =>
            i.id === input.ingredient.id ? { ...i, stock: newStock, updatedAt: now } : i
          ),
          stockMovements: [
            {
              id: movId,
              ownerId: prev.outlet.ownerId,
              ingredientId: input.ingredient.id,
              ingredientName: input.ingredient.name,
              unit: input.ingredient.unit,
              type: input.type,
              quantityDelta: actualDelta,
              balanceAfter: newStock,
              unitCost: input.ingredient.costPerUnit,
              totalCost: Math.round(Math.abs(actualDelta) * input.ingredient.costPerUnit),
              referenceId: input.ingredient.id,
              note,
              createdAt: now,
            },
            ...prev.stockMovements,
          ],
        }));
        return;
      }

      if (!user) return;
      const uid = user.uid;
      const batch = writeBatch(db);
      batch.update(doc(db, `outlets/${uid}/ingredients/${input.ingredient.id}`), {
        stock: newStock,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `outlets/${uid}/stockMovements/${movId}`), {
        ownerId: uid,
        ingredientId: input.ingredient.id,
        ingredientName: input.ingredient.name,
        unit: input.ingredient.unit,
        type: input.type,
        quantityDelta: actualDelta,
        balanceAfter: newStock,
        unitCost: input.ingredient.costPerUnit,
        totalCost: Math.round(Math.abs(actualDelta) * input.ingredient.costPerUnit),
        referenceId: input.ingredient.id,
        note,
        createdAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `outlets/${uid}/ingredients/${input.ingredient.id}`);
      }
    },
    [mode, user]
  );

  const saveProduct = useCallback(
    async (input: {
      id?: string;
      sku: string;
      name: string;
      category: string;
      price: number;
      prepMinutes: number;
      isActive: boolean;
      recipe: RecipeIngredient[];
    }) => {
      const now = Date.now();
      const isEdit = Boolean(input.id);
      const id = input.id || createId('prd');
      const sku = clampText(input.sku, 40) || `MNU-${String(products.length + 1).padStart(3, '0')}`;
      const name = clampText(input.name, 100);
      const category = clampText(input.category, 60) || 'Makanan';
      const price = Math.max(0, Math.round(Number(input.price) || 0));
      const prepMinutes = Math.max(1, Math.min(240, Math.round(Number(input.prepMinutes) || 5)));
      const recipe = input.recipe.slice(0, 25).map((r) => ({
        ingredientId: r.ingredientId,
        ingredientName: clampText(r.ingredientName, 100),
        unit: clampText(r.unit, 24),
        quantity: Math.max(0, Number(r.quantity) || 0),
      }));

      if (!name) throw new Error('Nama menu wajib diisi.');

      if (mode === 'local') {
        setLocalData((prev) => {
          if (isEdit) {
            return {
              ...prev,
              products: prev.products.map((p) =>
                p.id === id
                  ? { ...p, sku, name, category, price, prepMinutes, isActive: input.isActive, recipe, updatedAt: now }
                  : p
              ),
            };
          }
          const newProd: MenuProduct = {
            id,
            ownerId: prev.outlet.ownerId,
            sku,
            name,
            category,
            price,
            prepMinutes,
            isActive: input.isActive,
            recipe,
            createdAt: now,
            updatedAt: now,
          };
          return {
            ...prev,
            products: [...prev.products, newProd].sort((a, b) => a.name.localeCompare(b.name)),
          };
        });
        return;
      }

      if (!user) return;
      const uid = user.uid;
      const path = `outlets/${uid}/products/${id}`;
      try {
        if (isEdit) {
          await updateDoc(doc(db, path), {
            sku,
            name,
            category,
            price,
            prepMinutes,
            isActive: input.isActive,
            recipe,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, path), {
            ownerId: uid,
            sku,
            name,
            category,
            price,
            prepMinutes,
            isActive: input.isActive,
            recipe,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [mode, products.length, user]
  );

  const toggleProductActive = useCallback(
    async (product: MenuProduct) => {
      const next = !product.isActive;
      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === product.id ? { ...p, isActive: next, updatedAt: Date.now() } : p
          ),
        }));
        return;
      }
      if (!user) return;
      const path = `outlets/${user.uid}/products/${product.id}`;
      try {
        await updateDoc(doc(db, path), { isActive: next, updatedAt: serverTimestamp() });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [mode, user]
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          products: prev.products.filter((p) => p.id !== productId),
        }));
        return;
      }
      if (!user) return;
      const path = `outlets/${user.uid}/products/${productId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [mode, user]
  );

  const checkoutOrder = useCallback(
    async (input: {
      cartItems: CartItem[];
      orderType: OrderType;
      tableOrCustomer: string;
      cashierName: string;
      notes: string;
      discount: number;
      paymentMethod: PaymentMethod;
      amountPaid: number;
    }): Promise<Order> => {
      if (input.cartItems.length === 0) {
        throw new Error('Keranjang pesanan masih kosong.');
      }
      const stockCheck = validateCartStock(input.cartItems, ingredientsById);
      if (!stockCheck.ok) {
        const first = stockCheck.shortages[0];
        throw new Error(
          `Stok bahan "${first.ingredientName}" tidak mencukupi (butuh ${first.required} ${first.unit}, tersedia ${first.available} ${first.unit}).`
        );
      }

      const totals = calculateCartTotals(
        input.cartItems,
        input.discount,
        outlet.taxRate,
        outlet.serviceChargeRate,
        ingredientsById
      );

      if (input.paymentMethod === 'tunai' && input.amountPaid < totals.total) {
        throw new Error('Jumlah bayar tunai kurang dari total tagihan.');
      }

      const nextCounter = outlet.orderCounter + 1;
      const orderNumber = formatOrderNumber(nextCounter);
      const orderId = createId('ord');
      const now = Date.now();
      const amountPaid = input.paymentMethod === 'tunai' ? Math.round(input.amountPaid) : totals.total;
      const changeAmount = Math.max(0, amountPaid - totals.total);

      const orderItems: OrderItem[] = input.cartItems.slice(0, 50).map((c) => ({
        productId: c.product.id,
        productName: clampText(c.product.name, 100),
        unitPrice: c.product.price,
        unitCogs: calculateProductCogs(c.product.recipe, ingredientsById),
        quantity: c.quantity,
        prepMinutes: c.product.prepMinutes,
        note: clampText(c.note, 150),
        recipe: c.product.recipe,
      }));

      const newOrder: Order = {
        id: orderId,
        ownerId: outlet.ownerId,
        orderNumber,
        orderType: input.orderType,
        tableOrCustomer: clampText(input.tableOrCustomer || 'Tamu Umum', 80),
        cashierName: clampText(input.cashierName || 'Kasir', 80),
        notes: clampText(input.notes, 250),
        items: orderItems,
        subtotal: totals.subtotal,
        discount: totals.discount,
        taxAmount: totals.taxAmount,
        serviceChargeAmount: totals.serviceChargeAmount,
        total: totals.total,
        totalCogs: totals.totalCogs,
        paymentMethod: input.paymentMethod,
        amountPaid,
        changeAmount,
        kdsStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      const aggregatedNeeds = buildIngredientRequirementsFromCart(input.cartItems);

      if (mode === 'local') {
        setLocalData((prev) => {
          const updatedIngredients = prev.ingredients.map((ing) => {
            const need = aggregatedNeeds.find((n) => n.ingredientId === ing.id);
            if (!need) return ing;
            const nextStock = Math.max(0, Math.round((ing.stock - need.quantity) * 100) / 100);
            return { ...ing, stock: nextStock, updatedAt: now };
          });

          const newMovements: StockMovement[] = aggregatedNeeds.map((need) => {
            const ing = prev.ingredients.find((i) => i.id === need.ingredientId);
            const prevStock = ing ? ing.stock : 0;
            const nextStock = Math.max(0, Math.round((prevStock - need.quantity) * 100) / 100);
            const unitCost = ing ? ing.costPerUnit : 0;
            return {
              id: createId('mov'),
              ownerId: prev.outlet.ownerId,
              ingredientId: need.ingredientId,
              ingredientName: need.ingredientName,
              unit: need.unit,
              type: 'sale_deduction',
              quantityDelta: -Math.round(need.quantity * 100) / 100,
              balanceAfter: nextStock,
              unitCost,
              totalCost: Math.round(need.quantity * unitCost),
              referenceId: orderNumber,
              note: `Pemakaian POS ${orderNumber}`,
              createdAt: now,
            };
          });

          const newFinance: FinanceEntry = {
            id: createId('fin'),
            ownerId: prev.outlet.ownerId,
            type: 'income',
            category: 'Penjualan POS',
            description: clampText(`${orderNumber} · ${newOrder.tableOrCustomer}`, 200),
            amount: totals.total,
            cogsAmount: totals.totalCogs,
            paymentMethod: input.paymentMethod,
            referenceId: orderId,
            entryDate: getTodayDateIso(),
            createdAt: now,
          };

          return {
            ...prev,
            outlet: { ...prev.outlet, orderCounter: nextCounter, updatedAt: now },
            ingredients: updatedIngredients,
            orders: [newOrder, ...prev.orders],
            stockMovements: [...newMovements, ...prev.stockMovements],
            financeEntries: [newFinance, ...prev.financeEntries],
          };
        });
        return newOrder;
      }

      if (!user) throw new Error('Pengguna belum masuk.');
      const uid = user.uid;
      const batch = writeBatch(db);

      batch.update(doc(db, `outlets/${uid}`), {
        orderCounter: nextCounter,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, `outlets/${uid}/orders/${orderId}`), {
        ownerId: uid,
        orderNumber: newOrder.orderNumber,
        orderType: newOrder.orderType,
        tableOrCustomer: newOrder.tableOrCustomer,
        cashierName: newOrder.cashierName,
        notes: newOrder.notes,
        items: newOrder.items,
        subtotal: newOrder.subtotal,
        discount: newOrder.discount,
        taxAmount: newOrder.taxAmount,
        serviceChargeAmount: newOrder.serviceChargeAmount,
        total: newOrder.total,
        totalCogs: newOrder.totalCogs,
        paymentMethod: newOrder.paymentMethod,
        amountPaid: newOrder.amountPaid,
        changeAmount: newOrder.changeAmount,
        kdsStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const need of aggregatedNeeds) {
        const ing = ingredientsById[need.ingredientId];
        if (!ing) continue;
        const nextStock = Math.max(0, Math.round((ing.stock - need.quantity) * 100) / 100);
        batch.update(doc(db, `outlets/${uid}/ingredients/${ing.id}`), {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
        const movId = createId('mov');
        batch.set(doc(db, `outlets/${uid}/stockMovements/${movId}`), {
          ownerId: uid,
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          type: 'sale_deduction',
          quantityDelta: -Math.round(need.quantity * 100) / 100,
          balanceAfter: nextStock,
          unitCost: ing.costPerUnit,
          totalCost: Math.round(need.quantity * ing.costPerUnit),
          referenceId: orderNumber,
          note: `Pemakaian POS ${orderNumber}`,
          createdAt: serverTimestamp(),
        });
      }

      const finId = createId('fin');
      batch.set(doc(db, `outlets/${uid}/financeEntries/${finId}`), {
        ownerId: uid,
        type: 'income',
        category: 'Penjualan POS',
        description: clampText(`${orderNumber} · ${newOrder.tableOrCustomer}`, 200),
        amount: totals.total,
        cogsAmount: totals.totalCogs,
        paymentMethod: input.paymentMethod,
        referenceId: orderId,
        entryDate: getTodayDateIso(),
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `outlets/${uid}/orders/${orderId}`);
      }
      return newOrder;
    },
    [ingredientsById, mode, outlet.orderCounter, outlet.ownerId, outlet.serviceChargeRate, outlet.taxRate, user]
  );

  const updateOrderKdsStatus = useCallback(
    async (orderId: string, nextStatus: KdsStatus) => {
      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, kdsStatus: nextStatus, updatedAt: Date.now() } : o
          ),
        }));
        return;
      }
      if (!user) return;
      const path = `outlets/${user.uid}/orders/${orderId}`;
      try {
        await updateDoc(doc(db, path), {
          kdsStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [mode, user]
  );

  const addFinanceEntry = useCallback(
    async (input: {
      type: FinanceEntryType;
      category: string;
      description: string;
      amount: number;
      paymentMethod: string;
      entryDate: string;
    }) => {
      const amount = Math.max(0, Math.round(Number(input.amount) || 0));
      if (amount <= 0) throw new Error('Nominal transaksi harus lebih dari Rp 0.');
      const description = clampText(input.description, 200);
      if (!description) throw new Error('Keterangan transaksi wajib diisi.');
      const category = clampText(input.category, 60) || 'Operasional';
      const entryDate = input.entryDate || getTodayDateIso();
      const id = createId('fin');
      const now = Date.now();

      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          financeEntries: [
            {
              id,
              ownerId: prev.outlet.ownerId,
              type: input.type,
              category,
              description,
              amount,
              cogsAmount: 0,
              paymentMethod: clampText(input.paymentMethod || 'tunai', 32),
              referenceId: '',
              entryDate,
              createdAt: now,
            },
            ...prev.financeEntries,
          ],
        }));
        return;
      }

      if (!user) return;
      const uid = user.uid;
      const path = `outlets/${uid}/financeEntries/${id}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          type: input.type,
          category,
          description,
          amount,
          cogsAmount: 0,
          paymentMethod: clampText(input.paymentMethod || 'tunai', 32),
          referenceId: '',
          entryDate,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [mode, user]
  );

  const deleteFinanceEntry = useCallback(
    async (entryId: string) => {
      if (mode === 'local') {
        setLocalData((prev) => ({
          ...prev,
          financeEntries: prev.financeEntries.filter((f) => f.id !== entryId),
        }));
        return;
      }
      if (!user) return;
      const path = `outlets/${user.uid}/financeEntries/${entryId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [mode, user]
  );

  const resetWorkspaceData = useCallback(async () => {
    if (mode === 'local') {
      const fresh = createEmptyLocalWorkspace();
      setLocalData(fresh);
      return;
    }
    if (!user) return;
    const uid = user.uid;
    const batch = writeBatch(db);
    for (const ing of ingredients) batch.delete(doc(db, `outlets/${uid}/ingredients/${ing.id}`));
    for (const prod of products) batch.delete(doc(db, `outlets/${uid}/products/${prod.id}`));
    for (const ord of orders) batch.delete(doc(db, `outlets/${uid}/orders/${ord.id}`));
    for (const mov of stockMovements) batch.delete(doc(db, `outlets/${uid}/stockMovements/${mov.id}`));
    for (const fin of financeEntries) batch.delete(doc(db, `outlets/${uid}/financeEntries/${fin.id}`));
    batch.update(doc(db, `outlets/${uid}`), {
      orderCounter: 0,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `outlets/${uid}`);
    }
  }, [financeEntries, ingredients, mode, orders, products, stockMovements, user]);

  return {
    authReady,
    user,
    mode,
    loadingCloud,
    authError,
    outlet,
    ingredients,
    ingredientsById,
    products,
    orders,
    stockMovements,
    financeEntries,
    signInWithGoogle,
    enterLocalMode,
    logout,
    saveOutletProfile,
    saveIngredient,
    deleteIngredient,
    restockIngredient,
    adjustIngredientStock,
    saveProduct,
    toggleProductActive,
    deleteProduct,
    checkoutOrder,
    updateOrderKdsStatus,
    addFinanceEntry,
    deleteFinanceEntry,
    resetWorkspaceData,
  };
}
