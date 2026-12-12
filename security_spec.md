# Security Specification — KarsaPOS Firestore Rules

## 1. Data Invariants
1. **Outlet Isolation**: Every outlet document (`/outlets/{outletId}`) and all subcollections (`ingredients`, `products`, `orders`, `stockMovements`, `financeEntries`) belong strictly to `outletId == request.auth.uid` and `ownerId == request.auth.uid`.
2. **Email Verification Mandate**: Unverified users (`email_verified != true`) cannot read or write any outlet data.
3. **Immutable Audit Trail**: `stockMovements` records are append-only by the outlet owner (`allow update: if false`). `createdAt` and `ownerId` are immutable across all collections.
4. **Terminal State Locking (Orders / KDS)**: Once an `Order` reaches `kdsStatus == 'completed'` or `'cancelled'`, no further status or item updates are permitted.
5. **Strict Schema & Bounds**: All strings have explicit `size()` limits, numbers are range-checked, and arrays (`recipe`, `items`) are bounded (`<= 25` and `<= 50`) and type-checked.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read/Write**: User B (`uid_B`) attempts to read or create `/outlets/uid_A/ingredients/ing1`.
2. **Unverified Email Spoof**: User with `email_verified: false` attempts to create an outlet or read orders.
3. **Shadow Field Injection**: Owner sends `isAdmin: true` or `shadowFlag: 1` inside an `Ingredient` or `Order` payload.
4. **Owner Spoofing**: User A creates an `Ingredient` in `/outlets/uid_A/ingredients/ing1` with `ownerId: "uid_B"`.
5. **Path ID Poisoning**: User creates a document with ID exceeding 128 chars or containing invalid symbols (`ing/../other`).
6. **Client Timestamp Tampering**: User submits `createdAt` as a past date string instead of `request.time` (`serverTimestamp()`).
7. **Immortal Field Mutation**: User updates `createdAt` or `ownerId` on an existing `MenuProduct`.
8. **Terminal State Bypass**: User updates an `Order` whose `kdsStatus` is already `'completed'` back to `'pending'`.
9. **Blanket List Query Scraping**: User queries `/outlets/uid_B/orders` without matching `ownerId == request.auth.uid`.
10. **Negative Price / Invalid Enum**: User creates a `MenuProduct` with `price: -5000` or `Order` with `paymentMethod: "crypto"`.
11. **Unbounded Array / Payload Exhaustion**: User submits `recipe` array with 30 items (> 25 limit) or `name` with 500 characters (> 100 limit).
12. **Audit Log Tampering**: User attempts to `update` an existing `stockMovements` record to alter `quantityDelta`.
