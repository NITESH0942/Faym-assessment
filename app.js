const express = require('express');
const errorHandler = require('./src/middleware/errorHandler');

const app = express();

// Middleware
app.use(express.json());

// Routes
app.use('/api/sales', require('./src/routes/sales'));
app.use('/api/jobs', require('./src/routes/jobs'));
app.use('/api/users', require('./src/routes/users'));
app.use('/api/admin', require('./src/routes/admin'));

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`
    }
  });
});

// Global error handler (must be last)
app.use(errorHandler);

module.exports = app;
