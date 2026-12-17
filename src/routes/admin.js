import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, paginationMeta, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam, paginationQuery, userStatusBody } from '../lib/validation.js';

const router = Router();
router.use(authenticate, authorize('admin'));

router.get('/users', validate(paginationQuery, 'query'), async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const [counts] = await pool.execute('SELECT COUNT(*) AS total FROM users');
  const [users] = await pool.execute(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.status, u.created_at,
            fp.farm_name, fp.district AS farm_district, fp.is_verified AS farmer_verified
     FROM users u LEFT JOIN farmer_profiles fp ON fp.user_id = u.id
     ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
    [limit, (page - 1) * limit]
  );
  return success(res, { users }, 200, paginationMeta(page, limit, Number(counts[0].total)));
});

router.patch('/users/:id/status', validate(idParam, 'params'), validate(userStatusBody), async (req, res) => {
  if (Number(req.params.id) === req.user.id) throw new HttpError(409, 'Administrators cannot suspend their own account');
  const [result] = await pool.execute('UPDATE users SET status = ? WHERE id = ?', [req.body.status, req.params.id]);
  if (!result.affectedRows) throw new HttpError(404, 'User not found');
  return success(res, { user: { id: Number(req.params.id), status: req.body.status } });
});

router.patch('/farmers/:id/verification', validate(idParam, 'params'), async (req, res) => {
  const verified = req.body?.verified;
  if (typeof verified !== 'boolean') throw new HttpError(422, 'verified must be a boolean');
  const [result] = await pool.execute(
    'UPDATE farmer_profiles SET is_verified = ? WHERE user_id = ?',
    [verified, req.params.id]
  );
  if (!result.affectedRows) throw new HttpError(404, 'Farmer profile not found');
  return success(res, { farmerId: Number(req.params.id), verified });
});

router.get('/orders', async (req, res) => {
  const [orders] = await pool.execute(
    `SELECT o.id, o.buyer_id, buyer.full_name AS buyer_name, o.farmer_id,
            farmer.full_name AS farmer_name, o.total_amount, o.status, o.created_at
     FROM orders o JOIN users buyer ON buyer.id = o.buyer_id
     JOIN users farmer ON farmer.id = o.farmer_id
     ORDER BY o.created_at DESC LIMIT 200`
  );
  return success(res, { orders });
});

router.get('/stats', async (req, res) => {
  const [[userCounts]] = await pool.execute(
    `SELECT COUNT(*) AS total_users,
            SUM(role = 'farmer') AS farmers,
            SUM(role = 'buyer') AS buyers,
            SUM(role = 'admin') AS administrators,
            SUM(status = 'suspended') AS suspended_users
     FROM users`
  );
  const [[productCounts]] = await pool.execute(
    `SELECT COUNT(*) AS total_products,
            COALESCE(SUM(is_active = 1), 0) AS active_products,
            COALESCE(SUM(quantity = 0 AND is_active = 1), 0) AS out_of_stock_products
     FROM products`
  );
  const [[orderCounts]] = await pool.execute(
    `SELECT COUNT(*) AS total_orders,
            COALESCE(SUM(status = 'pending'), 0) AS pending_orders,
            COALESCE(SUM(status = 'completed'), 0) AS completed_orders
     FROM orders`
  );
  return success(res, { users: userCounts, products: productCounts, orders: orderCounts });
});

export default router;
