import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam, paymentBody, paymentStatusBody } from '../lib/validation.js';

const router = Router();

router.post('/orders/:id', authenticate, authorize('buyer'), validate(idParam, 'params'), validate(paymentBody), async (req, res) => {
  const [orders] = await pool.execute(
    "SELECT id FROM orders WHERE id = ? AND buyer_id = ? AND status IN ('accepted', 'processing')",
    [req.params.id, req.user.id]
  );
  if (!orders.length) throw new HttpError(404, 'Eligible order not found');
  const [result] = await pool.execute(
    'INSERT INTO payments (order_id, method, reference, status) VALUES (?, ?, ?, ?)',
    [req.params.id, req.body.method, req.body.reference ?? null, 'pending']
  );
  return success(res, { payment: { id: result.insertId, orderId: Number(req.params.id), ...req.body, status: 'pending' } }, 201);
});

router.get('/mine', authenticate, async (req, res) => {
  const ownerColumn = req.user.role === 'farmer' ? 'o.farmer_id' : 'o.buyer_id';
  const [payments] = await pool.execute(
    `SELECT p.id, p.order_id, p.method, p.reference, p.status, p.created_at, p.updated_at
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE ${ownerColumn} = ? ORDER BY p.created_at DESC`,
    [req.user.id]
  );
  return success(res, { payments });
});

router.get('/', authenticate, authorize('admin'), async (req, res) => {
  const [payments] = await pool.execute(
    `SELECT p.id, p.order_id, p.method, p.reference, p.status, p.created_at, p.updated_at
     FROM payments p ORDER BY p.created_at DESC`
  );
  return success(res, { payments });
});

router.patch('/:id/status', authenticate, authorize('admin'), validate(idParam, 'params'), validate(paymentStatusBody), async (req, res) => {
  const [payments] = await pool.execute('SELECT status FROM payments WHERE id = ?', [req.params.id]);
  if (!payments.length) throw new HttpError(404, 'Payment not found');
  const current = payments[0].status;
  const next = req.body.status;
  const allowed = (current === 'pending' && ['paid', 'failed'].includes(next))
    || (current === 'paid' && next === 'refunded');
  if (!allowed) throw new HttpError(409, `Cannot change payment status from ${current} to ${next}`);
  await pool.execute('UPDATE payments SET status = ? WHERE id = ?', [next, req.params.id]);
  return success(res, { payment: { id: Number(req.params.id), status: next } });
});

export default router;
