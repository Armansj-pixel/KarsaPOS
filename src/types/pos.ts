export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type PaymentMethod = 'tunai' | 'qris' | 'debit' | 'transfer';
export type KdsStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type StockMovementType =
  | 'restock'
  | 'sale_deduction'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'waste';
export type FinanceEntryType = 'income' | 'expense';

export type ActiveTab = 'pos' | 'kds' | 'menu' | 'inventory' | 'finance' | 'settings';

export interface OutletProfile {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  phone: string;
  taxRate: number;
  serviceChargeRate: number;
  receiptFooter: string;
  orderCounter: number;
  createdAt: number;
  updatedAt: number;
}

export interface Ingredient {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stock: number;
  minStock: number;
  costPerUnit: number;
  createdAt: number;
  updatedAt: number;
}

export interface RecipeIngredient {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  quantity: number;
}

export interface MenuProduct {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  prepMinutes: number;
  isActive: boolean;
  recipe: RecipeIngredient[];
  createdAt: number;
  updatedAt: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  unitPrice: number;
  unitCogs: number;
  quantity: number;
  prepMinutes?: number;
  note: string;
  recipe: RecipeIngredient[];
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  orderType: OrderType;
  tableOrCustomer: string;
  cashierName: string;
  notes: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  serviceChargeAmount: number;
  total: number;
  totalCogs: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  changeAmount: number;
  kdsStatus: KdsStatus;
  createdAt: number;
  updatedAt: number;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  type: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  unitCost: number;
  totalCost: number;
  referenceId: string;
  note: string;
  createdAt: number;
}

export interface FinanceEntry {
  id: string;
  ownerId: string;
  type: FinanceEntryType;
  category: string;
  description: string;
  amount: number;
  cogsAmount: number;
  paymentMethod: string;
  referenceId: string;
  entryDate: string;
  createdAt: number;
}

export interface CartItem {
  product: MenuProduct;
  quantity: number;
  note: string;
}
