Server module structure

This folder follows a modular startup approach:

- `src/db.js` - exports `pool`, `testConnection()` and `closePool()` helpers for working with the MySQL pool.
- `src/app.js` - builds and exports the Express `app` (place to add routes and middlewares).
- `src/start.js` - starts the server: tests DB connection, listens on `process.env.PORT` and handles graceful shutdown.
- `src/index.js` - minimal entrypoint that loads `.env` and calls `start()`.

Run locally:

1. Copy `.env.example` → `.env` and fill values.

Create DB (if it doesn't exist):

- Using local MySQL CLI (recommended):

  ```bash
  mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS amazonlite CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
  ```

- Or create a dedicated DB user and grant privileges (recommended for apps):

  ```bash
  mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS amazonlite CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'amazon'@'127.0.0.1' IDENTIFIED BY 'strongpassword'; GRANT ALL PRIVILEGES ON amazonlite.* TO 'amazon'@'127.0.0.1'; FLUSH PRIVILEGES;"
  ```

(For Docker: set `MYSQL_DATABASE` in `docker-compose.yml` and `docker compose up -d` will create it.)

2. `cd server`
3. `npm run migrate` and `npm run seed` (optional)
4. `npm run dev` (starts server with nodemon)

Notes:- The migrations include a STORED generated column `orders.customer_email` (extracted from `customer_snapshot`) and conditional indexes to optimize searches by customer email and common lookup columns (sku, user email, orders.user_id). These DDL operations are performed only if missing to support idempotent runs.
- Rollbacks (`exports.down`) were improved to explicitly remove any conditionally-created indexes, generated columns, and the `fk_roles_deleted_by` constraint to ensure clean rollbacks.- Keep `app.js` free of long-running initialization tasks; use `start.js` for processes that need to run once on startup (DB checks, scheduled jobs, etc.).
