import type {
  CartItem,
  FinanceEntry,
  Ingredient,
  MenuProduct,
  OrderItem,
  RecipeIngredient,
} from '../types/pos';

export interface StockShortage {
  ingredientId: string;
  ingredientName: string;
  required: number;
  available: number;
  unit: string;
}

export interface CartTotals {
  subtotal: number;
  discount: number;
  netSubtotal: number;
  serviceChargeAmount: number;
  taxAmount: number;
  total: number;
  totalCogs: number;
  grossProfit: number;
}

export interface AggregatedIngredientNeed {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  quantity: number;
}

export interface FinanceSummary {
  totalIncome: number;
  totalCogs: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  incomeCount: number;
  expenseCount: number;
  byPaymentMethod: Record<string, number>;
}

export function formatRupiah(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const isNegative = safe < 0;
  const formatted = Math.abs(safe).toLocaleString('id-ID');
  return `${isNegative ? '-' : ''}Rp ${formatted}`;
}

export function formatQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function clampText(text: string, maxLen: number): string {
  return text.trim().slice(0, maxLen);
}

export function calculateProductCogs(
  recipe: RecipeIngredient[],
  ingredientsById: Record<string, Ingredient>
): number {
  let cogs = 0;
  for (const item of recipe) {
    const ing = ingredientsById[item.ingredientId];
    if (ing && item.quantity > 0) {
      cogs += ing.costPerUnit * item.quantity;
    }
  }
  return Math.round(cogs);
}

export function calculateProductMargin(
  price: number,
  cogs: number
): { grossProfit: number; marginPercent: number } {
  const grossProfit = price - cogs;
  const marginPercent = price > 0 ? Math.round((grossProfit / price) * 1000) / 10 : 0;
  return { grossProfit, marginPercent };
}

export function calculateMaxProduciblePortions(
  product: MenuProduct,
  ingredientsById: Record<string, Ingredient>
): number {
  if (!product.isActive) return 0;
  if (!product.recipe || product.recipe.length === 0) return Number.POSITIVE_INFINITY;

  let minPortions = Number.POSITIVE_INFINITY;
  for (const req of product.recipe) {
    if (req.quantity <= 0) continue;
    const ing = ingredientsById[req.ingredientId];
    if (!ing) return 0;
    const possible = Math.floor(ing.stock / req.quantity);
    if (possible < minPortions) {
      minPortions = possible;
    }
  }
  return minPortions;
}

export function buildIngredientRequirementsFromCart(
  cartItems: CartItem[]
): AggregatedIngredientNeed[] {
  const map: Record<string, AggregatedIngredientNeed> = {};
  for (const cartItem of cartItems) {
    for (const req of cartItem.product.recipe) {
      const needed = req.quantity * cartItem.quantity;
      if (needed <= 0) continue;
      if (!map[req.ingredientId]) {
        map[req.ingredientId] = {
          ingredientId: req.ingredientId,
          ingredientName: req.ingredientName,
          unit: req.unit,
          quantity: 0,
        };
      }
      map[req.ingredientId].quantity += needed;
    }
  }
  return Object.values(map);
}

export function buildIngredientRequirementsForOrder(
  items: OrderItem[]
): AggregatedIngredientNeed[] {
  const map: Record<string, AggregatedIngredientNeed> = {};
  for (const item of items) {
    for (const req of item.recipe) {
      const needed = req.quantity * item.quantity;
      if (needed <= 0) continue;
      if (!map[req.ingredientId]) {
        map[req.ingredientId] = {
          ingredientId: req.ingredientId,
          ingredientName: req.ingredientName,
          unit: req.unit,
          quantity: 0,
        };
      }
      map[req.ingredientId].quantity += needed;
    }
  }
  return Object.values(map);
}

export function validateCartStock(
  cartItems: CartItem[],
  ingredientsById: Record<string, Ingredient>
): { ok: boolean; shortages: StockShortage[] } {
  const needs = buildIngredientRequirementsFromCart(cartItems);
  const shortages: StockShortage[] = [];

  for (const need of needs) {
    const ing = ingredientsById[need.ingredientId];
    const available = ing ? ing.stock : 0;
    if (available + 1e-9 < need.quantity) {
      shortages.push({
        ingredientId: need.ingredientId,
        ingredientName: ing ? ing.name : need.ingredientName,
        required: Math.round(need.quantity * 100) / 100,
        available: Math.round(available * 100) / 100,
        unit: ing ? ing.unit : need.unit,
      });
    }
  }

  return { ok: shortages.length === 0, shortages };
}

export function calculateCartTotals(
  cartItems: CartItem[],
  rawDiscount: number,
  taxRate: number,
  serviceChargeRate: number,
  ingredientsById: Record<string, Ingredient>
): CartTotals {
  let subtotal = 0;
  let totalCogs = 0;

  for (const item of cartItems) {
    subtotal += item.product.price * item.quantity;
    const unitCogs = calculateProductCogs(item.product.recipe, ingredientsById);
    totalCogs += unitCogs * item.quantity;
  }

  const discount = Math.max(0, Math.min(subtotal, Math.round(rawDiscount || 0)));
  const netSubtotal = Math.max(0, subtotal - discount);
  const serviceChargeAmount = Math.round((netSubtotal * Math.max(0, serviceChargeRate)) / 100);
  const taxBase = netSubtotal + serviceChargeAmount;
  const taxAmount = Math.round((taxBase * Math.max(0, taxRate)) / 100);
  const total = netSubtotal + serviceChargeAmount + taxAmount;
  const grossProfit = netSubtotal - totalCogs;

  return {
    subtotal: Math.round(subtotal),
    discount,
    netSubtotal: Math.round(netSubtotal),
    serviceChargeAmount,
    taxAmount,
    total: Math.round(total),
    totalCogs: Math.round(totalCogs),
    grossProfit: Math.round(grossProfit),
  };
}

export function computeWeightedAverageCost(
  currentStock: number,
  currentUnitCost: number,
  addedQty: number,
  purchaseUnitCost: number
): number {
  const safeCurrentStock = Math.max(0, currentStock);
  const safeAdded = Math.max(0, addedQty);
  const totalQty = safeCurrentStock + safeAdded;
  if (totalQty <= 0) return Math.max(0, purchaseUnitCost);
  const totalValue = safeCurrentStock * Math.max(0, currentUnitCost) + safeAdded * Math.max(0, purchaseUnitCost);
  return Math.round((totalValue / totalQty) * 100) / 100;
}

export function calculateFinanceSummary(entries: FinanceEntry[]): FinanceSummary {
  let totalIncome = 0;
  let totalCogs = 0;
  let totalExpenses = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  const byPaymentMethod: Record<string, number> = {};

  for (const entry of entries) {
    if (entry.type === 'income') {
      totalIncome += entry.amount;
      totalCogs += entry.cogsAmount || 0;
      incomeCount += 1;
      const method = entry.paymentMethod || 'lainnya';
      byPaymentMethod[method] = (byPaymentMethod[method] || 0) + entry.amount;
    } else {
      totalExpenses += entry.amount;
      expenseCount += 1;
    }
  }

  const grossProfit = totalIncome - totalCogs;
  const netProfit = grossProfit - totalExpenses;

  return {
    totalIncome: Math.round(totalIncome),
    totalCogs: Math.round(totalCogs),
    grossProfit: Math.round(grossProfit),
    totalExpenses: Math.round(totalExpenses),
    netProfit: Math.round(netProfit),
    incomeCount,
    expenseCount,
    byPaymentMethod,
  };
}

export function formatOrderNumber(counter: number): string {
  return `ORD-${String(counter).padStart(4, '0')}`;
}

export function getTodayDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
