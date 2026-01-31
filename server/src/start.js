const app = require('./app');
const { testConnection, closePool } = require('./db');

const PORT = process.env.PORT || 4000;

async function start() {
  try {
    const ok = await testConnection();
    console.log('DB connection OK:', ok);
  } catch (err) {
    console.error('DB connection failed:', err.message || err);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
  });

  const shutdown = async () => {
    console.log('Shutting down...');
    server.close(async () => {
      try {
        await closePool();
        console.log('DB pool closed.');
      } catch (e) {
        console.error('Error closing DB pool:', e.message || e);
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

module.exports = { start };
