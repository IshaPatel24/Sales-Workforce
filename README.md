# Smart Sales & Workforce Management MVP

A high-performance technical assessment MVP built as a TypeScript monorepo using Turborepo. It features a Next.js admin portal, a React Native (Expo) field team application with offline persistence, and an Express backend API checking robust role-based access controls (RBAC) and resource ownership on every transaction.

---

## 1. System Architecture

```
                       ┌────────────────────────┐
                       │   Next.js Web Admin    │
                       │     Dashboard App      │
                       └───────────┬────────────┘
                                   │ HTTPS/JSON
                                   ▼
┌─────────────────┐  HTTPS  ┌────────────────────────┐  Mongoose  ┌──────────────┐
│  React Native   ├────────►│    Express Node API    ├───────────►│   MongoDB    │
│  Field App (RN) │  Sync   │   (RBAC Middleware)    │            │  (Database)  │
└────────┬────────┘         └───────────┬────────────┘            └──────────────┘
         │                              │
         ▼ Local                        ▼ fs
  ┌──────────────┐              ┌──────────────┐
  │ Expo SQLite  │              │ Uploads/     │
  └──────────────┘              │ (PDF / JPEGs)│
                                └──────────────┘
```

### Module Structure
- `/packages/shared`: Shared types, User roles, and Zod verification schemas.
- `/apps/api`: Express Node API utilizing Mongoose schemas.
- `/apps/web`: Next.js 14 App Router administration dashboard.
- `/apps/mobile`: React Native (Expo) field representative app.

---

## 2. Core Functional Specifications

### A. API-Level RBAC & Resource Ownership
Role boundaries are strictly audited on the server via reusable middleware in `apps/api/src/middleware/auth.ts`:
- **Role Permissions**:
  - `SALESPERSON` can see/create only their own SalesLedger entries and expense claims.
  - `PURCHASER` can see/create only their own PurchaseLedger entries and expense claims.
  - `SUPERVISOR` can inspect and approve expense claims for field reps reporting directly to them (`supervisorId === supervisor.id`).
  - `TOP_MANAGEMENT` has read access to all ledgers and analytics. Can execute secondary tier expense approvals.
  - `ADMIN` has full root configuration rights, can modify thresholds, run payroll settlements, and bypass ownership checks.

- **Implementation Pattern**:
  We utilize `requireOwnershipOrRoles(allowedRoles, ownerField, modelFetcher)` to wrap routes, looking up resource documents and auditing if `resource.ownerId === req.user.id` or if the requester reports to them, returning a `403 Forbidden` on breach.

### B. TA/DA Expense pipeline
1. **Master Threshold**: Set globally in the Config collection (`EXPENSE_AUTO_APPROVE_THRESHOLD`).
2. **Auto-Approval**: Expense claims with amount $\le$ threshold are marked as `APPROVED` with a system audit remark.
3. **Approval Chain**: Claims exceeding the threshold trigger a multi-level chain:
   - **Step 1**: Requires `SUPERVISOR` approval (verified reporting manager).
   - **Step 2**: Requires `TOP_MANAGEMENT` approval.
4. **Mock Pushes**: Triggered via `NotificationService` stub interface. Mock push logs are saved to a collection and displayed inside the Notification Hub of the web portal.

### C. Payroll Engine
- Aggregates synced attendance logs (check-ins/outs with GPS positions).
- Computes pro-rated salary for active days: $\text{daily rate} = \text{base salary} / 30$.
- Adds approved TA/DA expense claims falling within the billing period.
- Generates a permanent `Payout` record containing mathematical proration audits.

### D. Offline Sync & LWW Conflict Resolution
- **Queue System**: Mutations made offline are queued inside an SQLite table `mutations_queue` on the device.
- **Replay & Sync**: Once connection restores, the queue is played sequentially to `/api/sync`.
- **Conflict Resolution**: Last-Write-Wins (LWW) utilizing a `version` field. If the server detects a database record has a version greater than or equal to the incoming queue version, the write is rejected. The client clears the queue block and updates its local SQLite cache to mirror the server's record.

### E. Proforma Invoice PDF Generation
When a transaction is approved in the sales ledger, the backend generates a styled PDF invoice locally inside the `uploads/` folder using `pdf-lib` and attaches the relative path.

---

## 3. Deployment & Setup Instructions

### Prerequisites
- **Node.js**: `v20+` or `v26`
- **pnpm**: `v11.10.0` or similar
- **MongoDB**: Active instance on `mongodb://localhost:27017`

### Setup Steps
1. **Install dependencies**:
   ```sh
   pnpm install
   ```

2. **Configure environment variables**:
   In `apps/api/`, create a `.env` file (copied from `.env.example`):
   ```
   PORT=5001
   MONGO_URI=mongodb://localhost:27017/smart_sales_workforce
   JWT_SECRET=super_secret_jwt_key_change_me_in_production
   ```

3. **Seed the database**:
   Run the seeding script to populate the collections with 5 roles, configuration limits, attendance records, and transaction logs:
   ```sh
   pnpm --filter @repo/api run seed
   ```

4. **Run Integration Tests**:
   Verify payroll proration logic programmatically:
   ```sh
   pnpm --filter @repo/api test
   ```

5. **Start Dev Servers**:
   Start Next.js (port 3000) and Express API (port 5001) in parallel:
   ```sh
   pnpm dev
   ```
   - Open Next.js portal: [http://localhost:3000](http://localhost:3000)
   - Open API health check: [http://localhost:5001/health](http://localhost:5001/health)

---

## 4. What We Would Do Differently With More Time

1. **Robust Conflict Resolution (CRDTs)**:
   - For accounting ledger entries, Last-Write-Wins can result in lost updates if two representatives modify records offline. We would implement CRDTs (Conflict-free Replicated Data Types) or Operational Transformation (OT) to merge ledger balance delta updates.
2. **S3 / Cloud File Storage Swap**:
   - Swap local multer storage with AWS S3 using signed upload URLs, compressing JPEG receipts directly in the browser/mobile canvas using `expo-image-manipulator` to reduce transfer sizes.
3. **Advanced Mobile SQLite Sync**:
   - Upgrade from raw SQLite triggers to WatermelonDB or RxDB, enabling fully reactive UI bindings that automatically update in response to changes in local SQLite cache.
