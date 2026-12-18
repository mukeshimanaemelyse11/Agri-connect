import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env.js';
import { openapi } from './docs/openapi.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import categoryRoutes from './routes/categories.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import paymentRoutes from './routes/payments.js';
import reviewRoutes from './routes/reviews.js';
import adminRoutes from './routes/admin.js';
import { pool } from './db/pool.js';

export const app = express();
app.disable('x-powered-by');
const standardSecurityHeaders = helmet();
const swaggerSecurityHeaders = helmet({ contentSecurityPolicy: false });
app.use((req, res, next) => {
  const isSwaggerUi = req.path === '/api-docs' || req.path.startsWith('/api-docs/');
  return (isSwaggerUi ? swaggerSecurityHeaders : standardSecurityHeaders)(req, res, next);
});
app.use(cors({ origin: config.CORS_ORIGIN === '*' ? '*' : config.CORS_ORIGIN.split(',').map((origin) => origin.trim()) }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.resolve(config.UPLOAD_DIR), { dotfiles: 'deny', index: false, maxAge: '1d' }));

app.get(['/', '/api/v1'], (req, res) => res.status(200).json({
  success: true,
  data: { name: 'AgriConnect Rwanda API', version: '1.0.0', docs: '/api-docs', health: '/api/v1/health/ready' }
}));
app.get('/api/v1/health/live', (req, res) => res.status(200).json({ success: true, data: { status: 'ok' } }));
app.get('/api/v1/health/ready', async (req, res) => {
  await pool.execute('SELECT 1');
  res.status(200).json({ success: true, data: { status: 'ready' } });
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.get('/api-docs.json', (req, res) => res.json(openapi));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
