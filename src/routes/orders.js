import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam, orderBody, orderStatusBody } from '../lib/validation.js';

const router = Router();
router.use(authenticate);

router.post('/', authorize('buyer'), validate(orderBody), async (req, res) => {
  const requested = req.body.items;
  const ids = requested.map((item) => item.productId);
  const quantities = new Map(requested.map((item) => [item.productId, item.quantity]));
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [products] = await connection.query(
      `SELECT p.id, p.farmer_id, p.name, p.price, p.quantity
       FROM products p JOIN users u ON u.id = p.farmer_id
       WHERE p.id IN (${ids.map(() => '?').join(',')})
         AND p.is_active = 1 AND u.status = 'active'
       ORDER BY p.id
       FOR UPDATE`,
      ids
    );
    if (products.length !== ids.length) throw new HttpError(422, 'One or more products are unavailable');
    const farmerId = products[0].farmer_id;
    if (products.some((product) => product.farmer_id !== farmerId)) {
      throw new HttpError(422, 'An order can contain products from only one farmer');
    }

    let totalCents = 0;
    for (const product of products) {
      const quantity = quantities.get(product.id);
      if (product.quantity < quantity) {
        throw new HttpError(409, `Insufficient stock for product "${product.name}"`);
      }
      const lineTotalCents = Math.round(Number(product.price) * 100) * quantity;
      if (!Number.isSafeInteger(lineTotalCents) || totalCents > 999999999999 - lineTotalCents) {
        throw new HttpError(422, 'Order total exceeds the supported maximum');
      }
      totalCents += lineTotalCents;
    }

    const [orderResult] = await connection.execute(
      'INSERT INTO orders (buyer_id, farmer_id, total_amount, status) VALUES (?, ?, ?, ?)',
      [req.user.id, farmerId, (totalCents / 100).toFixed(2), 'pending']
    );
    for (const product of products) {
      const quantity = quantities.get(product.id);
      await connection.execute(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [orderResult.insertId, product.id, quantity, product.price]
      );
      await connection.execute(
        'UPDATE products SET quantity = quantity - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [quantity, product.id]
      );
    }
    await connection.commit();
    return success(res, {
      order: {
        id: orderResult.insertId,
        buyerId: req.user.id,
        farmerId,
        totalAmount: (totalCents / 100).toFixed(2),
        status: 'pending'
      }
    }, 201);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.get('/', async (req, res) => {
  const ownerColumn = req.user.role === 'farmer' ? 'o.farmer_id' : 'o.buyer_id';
  const [orders] = await pool.execute(
    `SELECT o.id, o.buyer_id, o.farmer_id, o.total_amount, o.status, o.created_at, o.updated_at,
            buyer.full_name AS buyer_name, farmer.full_name AS farmer_name,
            COUNT(oi.id) AS item_count
     FROM orders o
     JOIN users buyer ON buyer.id = o.buyer_id
     JOIN users farmer ON farmer.id = o.farmer_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE ${ownerColumn} = ?
     GROUP BY o.id
     ORDER BY o.created_at DESC`,
    [req.user.id]
  );
  return success(res, { orders });
});

router.get('/:id', validate(idParam, 'params'), async (req, res) => {
  const [orders] = await pool.execute(
    `SELECT o.id, o.buyer_id, o.farmer_id, o.total_amount, o.status, o.created_at, o.updated_at
     FROM orders o
     WHERE o.id = ? AND (o.buyer_id = ? OR o.farmer_id = ?)`,
    [req.params.id, req.user.id, req.user.id]
  );
  if (!orders.length) throw new HttpError(404, 'Order not found');
  const [items] = await pool.execute(
    `SELECT oi.id, oi.product_id, p.name AS product_name, oi.quantity, oi.unit_price
     FROM order_items oi JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ? ORDER BY oi.id`,
    [req.params.id]
  );
  return success(res, { order: { ...orders[0], items } });
});

router.patch('/:id/cancel', authorize('buyer'), validate(idParam, 'params'), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      'SELECT id, status FROM orders WHERE id = ? AND buyer_id = ? FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!orders.length) throw new HttpError(404, 'Order not found');
    if (orders[0].status !== 'pending') throw new HttpError(409, 'Only pending orders can be cancelled');
    await connection.execute(
      `UPDATE products p JOIN order_items oi ON oi.product_id = p.id
       SET p.quantity = p.quantity + oi.quantity, p.updated_at = CURRENT_TIMESTAMP
       WHERE oi.order_id = ?`,
      [req.params.id]
    );
    await connection.execute('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', req.params.id]);
    await connection.commit();
    return success(res, { order: { id: Number(req.params.id), status: 'cancelled' } });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.patch('/:id/status', authorize('farmer'), validate(idParam, 'params'), validate(orderStatusBody), async (req, res) => {
  const { status } = req.body;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      'SELECT id, status FROM orders WHERE id = ? AND farmer_id = ? FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!orders.length) throw new HttpError(404, 'Order not found');
    const current = orders[0].status;
    const permitted = (current === 'pending' && ['accepted', 'rejected'].includes(status))
      || (current === 'accepted' && status === 'processing')
      || (current === 'processing' && status === 'completed');
    if (!permitted) throw new HttpError(409, `Cannot change order status from ${current} to ${status}`);

    if (status === 'rejected') {
      await connection.execute(
        `UPDATE products p JOIN order_items oi ON oi.product_id = p.id
         SET p.quantity = p.quantity + oi.quantity, p.updated_at = CURRENT_TIMESTAMP
         WHERE oi.order_id = ?`,
        [req.params.id]
      );
    }
    await connection.execute('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
    await connection.commit();
    return success(res, { order: { id: Number(req.params.id), status } });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

export default router;
