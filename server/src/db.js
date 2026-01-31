const mysql = require("mysql2/promise");
const { DB_HOST = '127.0.0.1', DB_USER = 'root', DB_PASS = '', DB_NAME = 'amazonlite', DB_PORT = 3306 } = process.env;

const pool = mysql.createPool({
  host: DB_HOST,
  user: DB_USER,
  password: DB_PASS,
  database: DB_NAME,
  port: Number(DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 10,
});

async function testConnection() {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT 1+1 AS result');
    return rows[0];
  } finally {
    conn.release();
  }
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, testConnection, closePool };
