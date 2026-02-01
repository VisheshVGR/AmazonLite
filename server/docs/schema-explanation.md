Schema overview — AmazonLite (explanations)

Summary

- The schema models a simple inventory / orders system with role-based access and auditing.
- Seeds: create roles, permissions, categories and sample products. **Note:** seeds do **not** create any users (including admin). Create users via the app or manually, and promote with SQL:

```sql
-- promote a user to admin by user id or email
UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'admin') WHERE id = <user_id>;
-- or by email
UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'admin') WHERE email = 'user@example.com';
```

- Tables: roles, permissions, role_permissions, users, addresses, categories, products, product_images, orders, order_items, payments, sessions, audit_logs.
- Triggers: create audit entries when products update, orders insert, users delete.

Table-by-table explanation

1) roles
- id (INT, PK, auto): unique role id (admin, manager, user).
- name (VARCHAR, unique): role name.
- description (VARCHAR): human-readable description.
- created_at (TIMESTAMP): when role was created.

Purpose: centralize role names to enable Role-Based Access Control (RBAC) in the app.

2) permissions
- id, name, description.

Purpose: optional fine-grained permissions (e.g., 'manage_products'). Use role_permissions to attach them to roles.

3) role_permissions
- role_id, permission_id (composite PK, FKs)

Purpose: many-to-many link table tying roles to permissions.

4) users
- id (INT, PK): user id.
- username, email (unique): login and contact.
- password_hash: bcrypt hash — never store plaintext passwords.
- role_id: FK to `roles(id)` (e.g., admin/manager/user).
- created_at, last_login_at: tracking fields.

Purpose: stores user accounts and their assigned role.

5) addresses
- id, user_id FK; line1/line2, city, state, postal_code, country; created_at.

Purpose: store multiple addresses per user for shipping/billing, normalized for re-use across orders.

6) categories
- id, name (unique), slug (unique)

Purpose: categorize products for search/grouping; `slug` for SEO-friendly URLs.

7) products
- id, sku (unique), name, description, price (DECIMAL), qty (INT), category_id (FK), created_at, updated_at

Purpose: products sold on the platform. Fields allow stock management and price tracking.

Notes: SKU (stock-keeping unit) is a unique code for the product used in warehouses and inventory.

8) product_images
- id, product_id FK, url, alt

Purpose: store multiple images per product via URLs.

9) orders
- id, user_id FK (customer), status (created/paid/shipped/cancelled), total (DECIMAL), shipping_address_id, billing_address_id, created_at

Purpose: store order metadata.

10) order_items
- id, order_id FK, product_id FK, qty, price

Purpose: line items for an order capturing the product price at the time of order.

11) payments
- id, order_id FK, provider (e.g., stripe), amount, status (pending/succeeded/failed), provider_reference, created_at

Purpose: store payment attempts and results tied to orders.

12) sessions
- id (CHAR(36) - UUID suggested), user_id FK, token_hash (hashed refresh token), user_agent, ip, expires_at, created_at

Purpose: store refresh tokens / sessions for logout and token revocation.

13) audit_logs
- id, table_name, row_id, action (insert/update/delete), old_data (JSON), new_data (JSON), performed_by (user id), performed_at

Purpose: store history of changes to important tables for compliance and debugging.

Triggers

- trg_products_after_update (AFTER UPDATE ON products)
  - Inserts an `update` audit entry capturing the `qty` and `price` before and after the update.
  - Useful to track stock/price changes.

- trg_orders_after_insert (AFTER INSERT ON orders)
  - Inserts an `insert` audit entry capturing order `status` & `total` when an order is created.
  - Also consider saving `customer_snapshot` on order creation so you retain buyer info even if user is later anonymized.

- trg_users_after_delete (AFTER DELETE ON users)
  - Inserts a `delete` audit entry to record removal of a user (username & email captured).
  - Note: Trigger sets `performed_by` to NULL because it cannot reliably know who initiated the delete; prefer app-level anonymize/delete to set `performed_by` and other context.

Audit log coverage & improvements

- Current audit coverage (by triggers):
  - Products: `UPDATE` (old/new `qty` and `price`).
  - Orders: `INSERT` (status & total).
  - Users: `DELETE` (username & email).

- Suggested additions for full coverage (optional):
  - Products: add `AFTER INSERT` and `AFTER DELETE` triggers to log product creation/deletion.
  - Orders: add `AFTER UPDATE` trigger to record status changes (e.g., created->paid->shipped).
  - Payments: consider `AFTER INSERT`/`AFTER UPDATE` to log payment attempts/results.

Soft-delete strategy & `deleted_` conventions

- We prefer **soft-delete / anonymization** instead of physical deletes for important entities like `users` and `products`.
  - `users` and `products` now have `is_deleted BOOLEAN`, `deleted_at TIMESTAMP`, and `deleted_by INT` columns.
  - `roles` and `categories` also have `is_deleted` / `deleted_at` to avoid accidental data loss.

- Conventions for anonymizing user data (example):
  - Set `is_deleted = TRUE`, `deleted_at = NOW()`, `deleted_by = <actor id>`.
  - Replace sensitive fields: `email = NULL`, `username = CONCAT('deleted_', id)` or `username = CONCAT('deleted_', UUID())`.
  - Keep orders and other historical records intact; orders now include `customer_snapshot` JSON to retain buyer info.

Foreign key ON DELETE behavior (current setup)

- `role_permissions` → role: **ON DELETE CASCADE** (deleting a role removes its permission links).
- `users.role_id` → roles: **ON DELETE RESTRICT** (prevent removing a role while users still reference it).
- `orders.user_id` → users: **ON DELETE SET NULL** (keeps orders if a user is deleted/anonymized).
- `addresses.user_id`, `sessions.user_id`, `product_images.product_id`, `order_items.order_id`, `payments.order_id` → **ON DELETE CASCADE** where appropriate (these are child resources that can be removed with parent deletion).
- Audit logs `performed_by` → users: **ON DELETE SET NULL** (keep audit record even if user is removed).

Notes & operational guidance

- When deleting/anonymizing a user, prefer an app-level anonymize endpoint that runs in a transaction, sets `is_deleted`, nulls PII, writes an audit entry with `performed_by`, and optionally sets `deleted_by`.
- Use `customer_snapshot` on order creation to capture buyer name/email at purchase time; this preserves historical accuracy even if the user is later anonymized.
- Triggers operate in the same DB transaction as the triggering statement; ensure your app handles errors and rollbacks accordingly.

Indexes & Constraints

- Unique constraints: usernames, emails, skus, category slugs.
- Foreign keys enforce referential integrity: if a referenced row is removed, ON DELETE rules decide behavior (CASCADE, SET NULL, RESTRICT).
- Indexes: added on frequently-queried columns (sku, user email, orders.user_id) for performance.
- Generated columns & JSON: the migration adds a **STORED generated column** `customer_email` on `orders`, extracted from `customer_snapshot` JSON, and an index `idx_orders_customer_email` to support efficient lookups by customer email (e.g., searching past orders by buyer's email).

Migration improvements

- The migration now includes modular helper functions to safely add indexes, generated columns and constraints only when missing. The `exports.down` rollback was improved to drop these items explicitly (indexes, generated columns, and the `fk_roles_deleted_by` foreign key) to ensure clean and idempotent rollbacks.

Transactions & Atomicity

- Use DB transactions when creating an order and decrementing stock: ensure `UPDATE products` and `INSERT INTO orders/ order_items` are committed together or rolled back on error.

DCL note

- App-level RBAC is implemented using `roles` assigned to `users`. For DB-level user accounts / GRANTs (DCL), you can create separate DB users for reporting with only SELECT privileges if you want to practice `CREATE USER` and `GRANT` statements.

Rendering the diagram locally

- The diagram is in `docs/schema.mmd` (Mermaid format). To produce a JPG/PNG locally:
  - Option A (quick): Open https://mermaid.live/ and paste the contents of `docs/schema.mmd`, then export PNG/JPG via the UI.
  - Option B (CLI): install `@mermaid-js/mermaid-cli` and run:
    ```bash
    npm i -D @mermaid-js/mermaid-cli
    npx mmdc -i docs/schema.mmd -o docs/schema.jpg
    ```
  - Option C (VS Code): use the 'Markdown Preview Mermaid Support' or 'Mermaid Preview' extension to view and export the diagram.

If you want, I can try to install `@mermaid-js/mermaid-cli` here and render `docs/schema.jpg` for you. Otherwise, open `docs/schema.mmd` in mermaid.live for an instant visual.
