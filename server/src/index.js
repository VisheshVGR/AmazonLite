// Entrypoint - keep minimal. For modular startup use `src/start.js`.
require('dotenv').config();
const { start } = require('./start');

start();
