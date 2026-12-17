import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam, reviewBody } from '../lib/validation.js';

const router = Router();

router.get('/products/:id', validate(idParam, 'params'), async (req, res) => {
  const [reviews] = await pool.execute(
    `SELECT r.id, r.product_id, r.rating, r.comment, r.created_at, u.full_name AS reviewer_name
     FROM reviews r JOIN users u ON u.id = r.buyer_id
     WHERE r.product_id = ? ORDER BY r.created_at DESC`,
    [req.params.id]
  );
  return success(res, { reviews });
});

router.post('/', authenticate, authorize('buyer'), validate(reviewBody), async (req, res) => {
  const [eligible] = await pool.execute(
    `SELECT o.id AS order_id, p.farmer_id
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     JOIN products p ON p.id = oi.product_id
     WHERE o.buyer_id = ? AND o.status = 'completed' AND oi.product_id = ?
     LIMIT 1`,
    [req.user.id, req.body.productId]
  );
  if (!eligible.length) throw new HttpError(403, 'A review requires a completed order containing this product');
  const [result] = await pool.execute(
    'INSERT INTO reviews (order_id, product_id, buyer_id, farmer_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)',
    [
      eligible[0].order_id,
      req.body.productId,
      req.user.id,
      eligible[0].farmer_id,
      req.body.rating,
      req.body.comment ?? null
    ]
  );
  return success(res, { review: { id: result.insertId, ...req.body } }, 201);
});

router.delete('/:id', authenticate, validate(idParam, 'params'), async (req, res) => {
  const [result] = await pool.execute('DELETE FROM reviews WHERE id = ? AND buyer_id = ?', [req.params.id, req.user.id]);
  if (!result.affectedRows) throw new HttpError(404, 'Review not found');
  return res.status(204).end();
});

export default router;
