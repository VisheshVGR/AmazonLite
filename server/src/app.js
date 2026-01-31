const express = require('express');

// Create express app here (no routes/middlewares yet — modular place for them)
const app = express();

// Minimal setup: JSON body parsing
app.use(express.json());

// Optional health route for quick checks
app.get('/health', (req, res) => res.json({ status: 'ok' }));

module.exports = app;
