Server module structure

This folder follows a modular startup approach:

- `src/db.js` - exports `pool`, `testConnection()` and `closePool()` helpers for working with the MySQL pool.
- `src/app.js` - builds and exports the Express `app` (place to add routes and middlewares).
- `src/start.js` - starts the server: tests DB connection, listens on `process.env.PORT` and handles graceful shutdown.
- `src/index.js` - minimal entrypoint that loads `.env` and calls `start()`.

Run locally:

1. Copy `.env.example` → `.env` and fill values.
2. `cd server`
3. `npm run migrate` and `npm run seed` (optional)
4. `npm run dev` (starts server with nodemon)

Notes:
- Keep `app.js` free of long-running initialization tasks; use `start.js` for processes that need to run once on startup (DB checks, scheduled jobs, etc.).
