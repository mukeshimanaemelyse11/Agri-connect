import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { categoryBody, idParam } from '../lib/validation.js';

const router = Router();
router.get('/', async (req, res) => {
  const [categories] = await pool.execute(
    'SELECT id, name, description, created_at FROM categories WHERE is_active = 1 ORDER BY name'
  );
  return success(res, { categories });
});

router.post('/', authenticate, authorize('admin'), validate(categoryBody), async (req, res) => {
  const [result] = await pool.execute(
    'INSERT INTO categories (name, description) VALUES (?, ?)',
    [req.body.name, req.body.description ?? null]
  );
  const [rows] = await pool.execute('SELECT id, name, description, created_at FROM categories WHERE id = ?', [result.insertId]);
  return success(res, { category: rows[0] }, 201);
});

router.patch('/:id', authenticate, authorize('admin'), validate(idParam, 'params'), validate(categoryBody.partial()), async (req, res) => {
  if (!Object.keys(req.body).length) throw new HttpError(422, 'At least one field is required');
  const columns = [];
  const values = [];
  for (const [field, column] of [['name', 'name'], ['description', 'description']]) {
    if (req.body[field] !== undefined) {
      columns.push(`${column} = ?`);
      values.push(req.body[field]);
    }
  }
  values.push(req.params.id);
  const [result] = await pool.execute(`UPDATE categories SET ${columns.join(', ')} WHERE id = ?`, values);
  if (!result.affectedRows) throw new HttpError(404, 'Category not found');
  const [rows] = await pool.execute('SELECT id, name, description, is_active FROM categories WHERE id = ?', [req.params.id]);
  return success(res, { category: rows[0] });
});

router.delete('/:id', authenticate, authorize('admin'), validate(idParam, 'params'), async (req, res) => {
  const [result] = await pool.execute('UPDATE categories SET is_active = 0 WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) throw new HttpError(404, 'Category not found');
  return res.status(204).end();
});

export default router;
