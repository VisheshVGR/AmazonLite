/**
 * Migration: create full schema for AmazonLite
 * - This migration is written to be robust across MySQL versions.
 * - Statements are executed sequentially and include existence checks where appropriate.
 * - Circular FKs are resolved by adding them after referenced tables exist.
 *
 * Notes:
 * - Hosted MySQL-like services (e.g., PlanetScale / Vitess) may not support some DDL such as
 *   triggers, generated STORED columns, or dropping/adding foreign keys in the same way as
 *   standalone MySQL. If you plan to deploy to one of those platforms, test and adjust DDL
 *   accordingly (or move triggers/audit logic into application code).
 */

// Helper checks for existence of DB objects (indexes, columns, constraints)
async function indexExists(knex, table, indexName) {
  const [rows] = await knex.raw(`SELECT COUNT(*) AS cnt FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?`, [table, indexName]);
  return rows[0].cnt > 0;
}

async function columnExists(knex, table, columnName) {
  const [rows] = await knex.raw(`SELECT COUNT(*) AS cnt FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`, [table, columnName]);
  return rows[0].cnt > 0;
}

async function constraintExists(knex, table, constraintName) {
  const [rows] = await knex.raw(`SELECT COUNT(*) AS cnt FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = ?`, [table, constraintName]);
  return rows[0].cnt > 0;
}

// Reusable helpers (module scope): these are used by both `up` and `down` to add/remove
// indexes, generated columns, and constraints. Keeping them at module-level prevents
// accidental duplication and ensures `down` can use the exact inverse operations.
async function createIndexIfMissing(knex, table, indexName, createSql, purpose = '') {
  if (!(await indexExists(knex, table, indexName))) {
    await knex.raw(createSql);
  }
}

async function addGeneratedColumnIfMissing(knex, table, columnName, addSql, purpose = '') {
  if (!(await columnExists(knex, table, columnName))) {
    await knex.raw(addSql);
  }
}

async function addConstraintIfMissing(knex, table, constraintName, alterSql, purpose = '') {
  if (!(await constraintExists(knex, table, constraintName))) {
    await knex.raw(alterSql);
  }
}

async function dropIndexIfExists(knex, table, indexName) {
  if (await indexExists(knex, table, indexName)) {
    await knex.raw(`DROP INDEX ${indexName} ON ${table}`);
  }
}

async function dropColumnIfExists(knex, table, columnName) {
  if (await columnExists(knex, table, columnName)) {
    await knex.raw(`ALTER TABLE ${table} DROP COLUMN ${columnName}`);
  }
}

async function dropConstraintIfExists(knex, table, constraintName) {
  if (await constraintExists(knex, table, constraintName)) {
    await knex.raw(`ALTER TABLE ${table} DROP FOREIGN KEY ${constraintName}`);
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  // Create base tables first (roles/permissions) that don't have external FKs
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS roles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(50) NOT NULL UNIQUE,
      description VARCHAR(255),
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      deleted_at TIMESTAMP NULL,
      deleted_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await knex.raw(`
    CREATE TABLE IF NOT EXISTS permissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      description VARCHAR(255)
    );
  `);

  // Join table for role-permissions (fine-grained RBAC)
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INT NOT NULL,
      permission_id INT NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    );
  `);

  // Users reference roles -> create after roles
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role_id INT NOT NULL DEFAULT 3,
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      deleted_at TIMESTAMP NULL,
      deleted_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      last_login_at TIMESTAMP NULL,
      CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_users_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL
    );
  `);

  // Addresses (child of users)
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS addresses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      line1 VARCHAR(255) NOT NULL,
      line2 VARCHAR(255) DEFAULT NULL,
      city VARCHAR(100),
      state VARCHAR(100),
      postal_code VARCHAR(30),
      country VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Categories and products
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS categories (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      slug VARCHAR(150) NOT NULL UNIQUE,
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      deleted_at TIMESTAMP NULL
    );
  `);

  await knex.raw(`
    CREATE TABLE IF NOT EXISTS products (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sku VARCHAR(100) NOT NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      description TEXT,
      price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      qty INT NOT NULL DEFAULT 0,
      category_id INT,
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      deleted_at TIMESTAMP NULL,
      deleted_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
      CONSTRAINT fk_products_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL
    );
  `);

  // Product images
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS product_images (
      id INT AUTO_INCREMENT PRIMARY KEY,
      product_id INT NOT NULL,
      url VARCHAR(500),
      alt VARCHAR(255),
      CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
  `);

  // Orders and items
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT,
      status VARCHAR(50) NOT NULL DEFAULT 'created',
      total DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      shipping_address_id INT,
      billing_address_id INT,
      customer_snapshot JSON NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_orders_shipping_addr FOREIGN KEY (shipping_address_id) REFERENCES addresses(id) ON DELETE SET NULL,
      CONSTRAINT fk_orders_billing_addr FOREIGN KEY (billing_address_id) REFERENCES addresses(id) ON DELETE SET NULL
    );
  `);

  await knex.raw(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      product_id INT NOT NULL,
      qty INT NOT NULL,
      price DECIMAL(10,2) NOT NULL,
      CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
    );
  `);

  await knex.raw(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      provider VARCHAR(100),
      amount DECIMAL(10,2) NOT NULL,
      status VARCHAR(50),
      provider_reference VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
  `);

  // Sessions table (optional for refresh tokens)
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS sessions (
      id CHAR(36) PRIMARY KEY,
      user_id INT NOT NULL,
      token_hash VARCHAR(255) NOT NULL,
      user_agent VARCHAR(255),
      ip VARCHAR(45),
      expires_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Audit logs table
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      table_name VARCHAR(100),
      row_id INT,
      action VARCHAR(20),
      old_data JSON NULL,
      new_data JSON NULL,
      performed_by INT NULL,
      performed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_audit_performed_by FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL
    );
  `);

  // Triggers (insert audit rows on important events)
  await knex.raw(`DROP TRIGGER IF EXISTS trg_products_after_update;`);
  await knex.raw(`
    CREATE TRIGGER trg_products_after_update
      AFTER UPDATE ON products
      FOR EACH ROW
    BEGIN
      INSERT INTO audit_logs (table_name, row_id, action, old_data, new_data, performed_at)
      VALUES ('products', OLD.id, 'update', JSON_OBJECT('qty', OLD.qty, 'price', OLD.price), JSON_OBJECT('qty', NEW.qty, 'price', NEW.price), NOW());
    END;
  `);

  await knex.raw(`DROP TRIGGER IF EXISTS trg_orders_after_insert;`);
  await knex.raw(`
    CREATE TRIGGER trg_orders_after_insert
      AFTER INSERT ON orders
      FOR EACH ROW
    BEGIN
      INSERT INTO audit_logs (table_name, row_id, action, new_data, performed_at)
      VALUES ('orders', NEW.id, 'insert', JSON_OBJECT('status', NEW.status, 'total', NEW.total), NOW());
    END;
  `);

  await knex.raw(`DROP TRIGGER IF EXISTS trg_users_after_delete;`);
  await knex.raw(`
    CREATE TRIGGER trg_users_after_delete
      AFTER DELETE ON users
      FOR EACH ROW
    BEGIN
      INSERT INTO audit_logs (table_name, row_id, action, old_data, performed_at, performed_by)
      VALUES ('users', OLD.id, 'delete', JSON_OBJECT('username', OLD.username, 'email', OLD.email), NOW(), NULL);
    END;
  `);

  // helpers are defined at module scope above; calls below will reuse them rather than redefining.

  // Indexes and generated-columns: each entry explains why it exists (query patterns & performance reasons)

  // idx_products_sku: speeds up lookup by SKU (commonly used for product retrieval); SKU column also has UNIQUE constraint
  await createIndexIfMissing(knex, 'products', 'idx_products_sku', `CREATE INDEX idx_products_sku ON products(sku)`, 'Speeds up product lookup by SKU');

  // idx_orders_user_id: speeds up fetching orders for a given user (common query: SELECT * FROM orders WHERE user_id = ?)
  await createIndexIfMissing(knex, 'orders', 'idx_orders_user_id', `CREATE INDEX idx_orders_user_id ON orders(user_id)`, 'Speeds up fetching orders for a user');

  // idx_users_email: used for authentication and quick lookup by email (Login flow)
  await createIndexIfMissing(knex, 'users', 'idx_users_email', `CREATE INDEX idx_users_email ON users(email)`, 'Speeds up lookup by email for authentication');

  // idx_products_is_deleted: used to filter active products (soft-delete pattern). Queries like WHERE is_deleted = FALSE will benefit.
  await createIndexIfMissing(knex, 'products', 'idx_products_is_deleted', `CREATE INDEX idx_products_is_deleted ON products(is_deleted)`, 'Speeds up filtering by is_deleted for soft-delete patterns');

  // For JSON fields, we use a STORED generated column for indexed access. This avoids complex functions in WHERE clauses.
  // customer_email: extracted from orders.customer_snapshot JSON -> useful when searching orders by customer email
  await addGeneratedColumnIfMissing(knex, 'orders', 'customer_email', `ALTER TABLE orders ADD COLUMN customer_email VARCHAR(255) GENERATED ALWAYS AS (JSON_UNQUOTE(JSON_EXTRACT(customer_snapshot, '$.email'))) STORED`, 'Extracts customer email from JSON snapshot for indexing');
  await createIndexIfMissing(knex, 'orders', 'idx_orders_customer_email', `CREATE INDEX idx_orders_customer_email ON orders(customer_email)`, 'Index to support searching orders by customer email');

  // Add FK for roles.deleted_by now that users table exists (avoid circular dependency on creation)
  await addConstraintIfMissing(knex, 'roles', 'fk_roles_deleted_by', `ALTER TABLE roles ADD CONSTRAINT fk_roles_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;`, 'Record which user deleted a role (nullable)');
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  // Drop triggers first to avoid dependent objects while tables still exist
  await knex.raw(`DROP TRIGGER IF EXISTS trg_users_after_delete;`);
  await knex.raw(`DROP TRIGGER IF EXISTS trg_orders_after_insert;`);
  await knex.raw(`DROP TRIGGER IF EXISTS trg_products_after_update;`);

  // Explicitly remove indexes and generated columns if present using shared helpers.
  // This ensures a clean rollback even if indexes/columns were added conditionally in `up`.
  await dropIndexIfExists(knex, 'orders', 'idx_orders_customer_email');
  await dropColumnIfExists(knex, 'orders', 'customer_email');
  await dropIndexIfExists(knex, 'products', 'idx_products_sku');
  await dropIndexIfExists(knex, 'orders', 'idx_orders_user_id');
  await dropIndexIfExists(knex, 'users', 'idx_users_email');
  await dropIndexIfExists(knex, 'products', 'idx_products_is_deleted');

  // Remove FK on roles.deleted_by to avoid circular dependency on drop
  await dropConstraintIfExists(knex, 'roles', 'fk_roles_deleted_by');

  // Drop tables in reverse dependency order. Using IF EXISTS keeps it idempotent.
  await knex.raw(`DROP TABLE IF EXISTS sessions;`);
  await knex.raw(`DROP TABLE IF EXISTS audit_logs;`);
  await knex.raw(`DROP TABLE IF EXISTS payments;`);
  await knex.raw(`DROP TABLE IF EXISTS order_items;`);
  await knex.raw(`DROP TABLE IF EXISTS orders;`);
  await knex.raw(`DROP TABLE IF EXISTS product_images;`);
  await knex.raw(`DROP TABLE IF EXISTS products;`);
  await knex.raw(`DROP TABLE IF EXISTS categories;`);
  await knex.raw(`DROP TABLE IF EXISTS addresses;`);
  await knex.raw(`DROP TABLE IF EXISTS users;`);
  await knex.raw(`DROP TABLE IF EXISTS role_permissions;`);
  await knex.raw(`DROP TABLE IF EXISTS permissions;`);
  await knex.raw(`DROP TABLE IF EXISTS roles;`);
};
