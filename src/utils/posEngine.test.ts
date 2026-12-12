import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIngredientRequirementsForOrder,
  calculateCartTotals,
  calculateFinanceSummary,
  calculateMaxProduciblePortions,
  calculateProductCogs,
  calculateProductMargin,
  computeWeightedAverageCost,
  formatOrderNumber,
  validateCartStock,
} from './posEngine';
import type { CartItem, FinanceEntry, Ingredient, MenuProduct, OrderItem } from '../types/pos';

const coffee: Ingredient = {
  id: 'ing-coffee',
  ownerId: 'u1',
  sku: 'BHN-001',
  name: 'Biji Kopi Arabika',
  category: 'Kopi',
  unit: 'gram',
  stock: 1000,
  minStock: 100,
  costPerUnit: 250,
  createdAt: 1,
  updatedAt: 1,
};

const milk: Ingredient = {
  id: 'ing-milk',
  ownerId: 'u1',
  sku: 'BHN-002',
  name: 'Susu UHT',
  category: 'Dairy',
  unit: 'ml',
  stock: 2000,
  minStock: 200,
  costPerUnit: 20,
  createdAt: 1,
  updatedAt: 1,
};

const ingredientsMap: Record<string, Ingredient> = {
  [coffee.id]: coffee,
  [milk.id]: milk,
};

const icedLatte: MenuProduct = {
  id: 'prod-latte',
  ownerId: 'u1',
  sku: 'MNU-001',
  name: 'Es Kopi Susu',
  category: 'Minuman',
  price: 25000,
  prepMinutes: 4,
  isActive: true,
  recipe: [
    { ingredientId: coffee.id, ingredientName: coffee.name, unit: 'gram', quantity: 20 },
    { ingredientId: milk.id, ingredientName: milk.name, unit: 'ml', quantity: 150 },
  ],
  createdAt: 1,
  updatedAt: 1,
};

test('calculates product COGS and margin from BOM recipe accurately', () => {
  const cogs = calculateProductCogs(icedLatte.recipe, ingredientsMap);
  assert.equal(cogs, 20 * 250 + 150 * 20); // 5000 + 3000 = 8000
  const { grossProfit, marginPercent } = calculateProductMargin(icedLatte.price, cogs);
  assert.equal(grossProfit, 17000);
  assert.equal(marginPercent, 68);
});

test('computes max producible portions from limiting ingredient', () => {
  // coffee: 1000 / 20 = 50, milk: 2000 / 150 = 13
  assert.equal(calculateMaxProduciblePortions(icedLatte, ingredientsMap), 13);
});

test('validates cart stock and flags insufficient ingredients', () => {
  const okCart: CartItem[] = [{ product: icedLatte, quantity: 10, note: '' }];
  assert.equal(validateCartStock(okCart, ingredientsMap).ok, true);

  const overCart: CartItem[] = [{ product: icedLatte, quantity: 15, note: '' }];
  const res = validateCartStock(overCart, ingredientsMap);
  assert.equal(res.ok, false);
  assert.equal(res.shortages.length, 1);
  assert.equal(res.shortages[0].ingredientId, milk.id);
  assert.equal(res.shortages[0].required, 2250);
  assert.equal(res.shortages[0].available, 2000);
});

test('calculates cart totals with discount, service charge, tax, and COGS', () => {
  const cart: CartItem[] = [{ product: icedLatte, quantity: 2, note: '' }];
  const totals = calculateCartTotals(cart, 5000, 10, 5, ingredientsMap);
  // subtotal = 50000, discount = 5000, net = 45000
  // service (5%) = 2250, taxBase = 47250, tax (10%) = 4725
  // total = 45000 + 2250 + 4725 = 51975
  // cogs = 2 * 8000 = 16000, grossProfit = 45000 - 16000 = 29000
  assert.equal(totals.subtotal, 50000);
  assert.equal(totals.netSubtotal, 45000);
  assert.equal(totals.serviceChargeAmount, 2250);
  assert.equal(totals.taxAmount, 4725);
  assert.equal(totals.total, 51975);
  assert.equal(totals.totalCogs, 16000);
  assert.equal(totals.grossProfit, 29000);
});

test('aggregates ingredient requirements for KDS order display and stock deduction', () => {
  const items: OrderItem[] = [
    {
      productId: icedLatte.id,
      productName: icedLatte.name,
      unitPrice: 25000,
      unitCogs: 8000,
      quantity: 3,
      note: 'Less ice',
      recipe: icedLatte.recipe,
    },
  ];
  const needs = buildIngredientRequirementsForOrder(items);
  assert.equal(needs.length, 2);
  assert.deepEqual(needs.find((n) => n.ingredientId === coffee.id)?.quantity, 60);
  assert.deepEqual(needs.find((n) => n.ingredientId === milk.id)?.quantity, 450);
});

test('computes weighted average cost on restock and finance P&L summary', () => {
  const wac = computeWeightedAverageCost(100, 200, 100, 300);
  assert.equal(wac, 250);

  const entries: FinanceEntry[] = [
    {
      id: 'f1',
      ownerId: 'u1',
      type: 'income',
      category: 'Penjualan POS',
      description: 'ORD-0001',
      amount: 50000,
      cogsAmount: 16000,
      paymentMethod: 'tunai',
      referenceId: 'ord-1',
      entryDate: '2026-12-11',
      createdAt: 1,
    },
    {
      id: 'f2',
      ownerId: 'u1',
      type: 'expense',
      category: 'Listrik & Internet',
      description: 'Tagihan',
      amount: 10000,
      cogsAmount: 0,
      paymentMethod: 'transfer',
      referenceId: '',
      entryDate: '2026-12-11',
      createdAt: 2,
    },
  ];
  const summary = calculateFinanceSummary(entries);
  assert.equal(summary.totalIncome, 50000);
  assert.equal(summary.totalCogs, 16000);
  assert.equal(summary.grossProfit, 34000);
  assert.equal(summary.totalExpenses, 10000);
  assert.equal(summary.netProfit, 24000);
  assert.equal(formatOrderNumber(4), 'ORD-0004');
});
