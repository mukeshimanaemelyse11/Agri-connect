import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { pool } from '../db/pool.js';
import { config } from '../config/env.js';
import { HttpError, paginationMeta, success } from '../lib/http.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { productImageUpload } from '../middleware/upload.js';
import { idParam, productBody, productQuery } from '../lib/validation.js';

const router = Router();
const publicProductSelect = `
  SELECT p.id, p.farmer_id, p.category_id, p.name, p.description, p.price, p.quantity, p.unit,
         p.district, p.image_url, p.is_active, p.created_at, p.updated_at,
         c.name AS category_name, u.full_name AS farmer_name, fp.farm_name, fp.is_verified AS farmer_verified
  FROM products p
  JOIN categories c ON c.id = p.category_id
  JOIN users u ON u.id = p.farmer_id
  LEFT JOIN farmer_profiles fp ON fp.user_id = p.farmer_id`;

router.get('/', validate(productQuery, 'query'), async (req, res) => {
  const { q, categoryId, district, minPrice, maxPrice, sort, page, limit } = req.validatedQuery;
  const clauses = ['p.is_active = 1', 'u.status = ?'];
  const values = ['active'];
  if (q) {
    clauses.push('(p.name LIKE ? OR p.description LIKE ?)');
    values.push(`%${q}%`, `%${q}%`);
  }
  if (categoryId) {
    clauses.push('p.category_id = ?');
    values.push(categoryId);
  }
  if (district) {
    clauses.push('p.district = ?');
    values.push(district);
  }
  if (minPrice !== undefined) {
    clauses.push('p.price >= ?');
    values.push(minPrice);
  }
  if (maxPrice !== undefined) {
    clauses.push('p.price <= ?');
    values.push(maxPrice);
  }
  const where = clauses.join(' AND ');
  const orderBy = sort === 'price_asc' ? 'p.price ASC, p.id DESC'
    : sort === 'price_desc' ? 'p.price DESC, p.id DESC' : 'p.created_at DESC, p.id DESC';
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total FROM products p JOIN users u ON u.id = p.farmer_id WHERE ${where}`,
    values
  );
  const [products] = await pool.execute(
    `${publicProductSelect} WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...values, limit, (page - 1) * limit]
  );
  return success(res, { products }, 200, paginationMeta(page, limit, Number(countRows[0].total)));
});

router.get('/farmer/mine', authenticate, authorize('farmer'), async (req, res) => {
  const [products] = await pool.execute(
    'SELECT id, category_id, name, description, price, quantity, unit, district, image_url, is_active, created_at FROM products WHERE farmer_id = ? ORDER BY created_at DESC',
    [req.user.id]
  );
  return success(res, { products });
});

router.get('/:id', validate(idParam, 'params'), async (req, res) => {
  const [rows] = await pool.execute(
    `${publicProductSelect} WHERE p.id = ? AND p.is_active = 1 AND u.status = 'active' LIMIT 1`,
    [req.params.id]
  );
  if (!rows.length) throw new HttpError(404, 'Product not found');
  return success(res, { product: rows[0] });
});

router.post('/', authenticate, authorize('farmer'), validate(productBody), async (req, res) => {
  const [categories] = await pool.execute(
    'SELECT id FROM categories WHERE id = ? AND is_active = 1',
    [req.body.categoryId]
  );
  if (!categories.length) throw new HttpError(422, 'Category is not available');
  const [result] = await pool.execute(
    `INSERT INTO products
       (farmer_id, category_id, name, description, price, quantity, unit, district)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      req.user.id,
      req.body.categoryId,
      req.body.name,
      req.body.description ?? null,
      req.body.price,
      req.body.quantity,
      req.body.unit,
      req.body.district
    ]
  );
  const [products] = await pool.execute(`${publicProductSelect} WHERE p.id = ?`, [result.insertId]);
  return success(res, { product: products[0] }, 201);
});

router.patch('/:id', authenticate, authorize('farmer'), validate(idParam, 'params'), validate(productBody.partial()), async (req, res) => {
  if (!Object.keys(req.body).length) throw new HttpError(422, 'At least one field is required');
  if (req.body.categoryId !== undefined) {
    const [categories] = await pool.execute('SELECT id FROM categories WHERE id = ? AND is_active = 1', [req.body.categoryId]);
    if (!categories.length) throw new HttpError(422, 'Category is not available');
  }
  const fields = {
    name: 'name',
    categoryId: 'category_id',
    description: 'description',
    price: 'price',
    quantity: 'quantity',
    unit: 'unit',
    district: 'district'
  };
  const assignments = [];
  const values = [];
  for (const [field, column] of Object.entries(fields)) {
    if (req.body[field] !== undefined) {
      assignments.push(`${column} = ?`);
      values.push(req.body[field]);
    }
  }
  assignments.push('updated_at = CURRENT_TIMESTAMP');
  values.push(req.params.id, req.user.id);
  const [result] = await pool.execute(
    `UPDATE products SET ${assignments.join(', ')} WHERE id = ? AND farmer_id = ? AND is_active = 1`,
    values
  );
  if (!result.affectedRows) throw new HttpError(404, 'Product not found or not owned by you');
  const [products] = await pool.execute(`${publicProductSelect} WHERE p.id = ?`, [req.params.id]);
  return success(res, { product: products[0] });
});

router.delete('/:id', authenticate, authorize('farmer'), validate(idParam, 'params'), async (req, res) => {
  const [result] = await pool.execute(
    'UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND farmer_id = ? AND is_active = 1',
    [req.params.id, req.user.id]
  );
  if (!result.affectedRows) throw new HttpError(404, 'Product not found or not owned by you');
  return res.status(204).end();
});

router.post('/:id/image', authenticate, authorize('farmer'), validate(idParam, 'params'), (req, res, next) => {
  productImageUpload(req, res, (error) => error ? next(new HttpError(422, error.message)) : next());
}, async (req, res) => {
  if (!req.file) throw new HttpError(422, 'An image file is required in the image field');
  const detected = await fileTypeFromBuffer(req.file.buffer);
  if (!detected || !['image/jpeg', 'image/png', 'image/webp'].includes(detected.mime)) {
    throw new HttpError(422, 'The uploaded file is not a supported image');
  }
  const [rows] = await pool.execute('SELECT id FROM products WHERE id = ? AND farmer_id = ? AND is_active = 1', [req.params.id, req.user.id]);
  if (!rows.length) throw new HttpError(404, 'Product not found or not owned by you');
  const filename = `${randomUUID()}.${detected.ext}`;
  const directory = path.resolve(config.UPLOAD_DIR);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, filename), req.file.buffer, { flag: 'wx' });
  const imageUrl = `/uploads/${filename}`;
  await pool.execute('UPDATE products SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [imageUrl, req.params.id]);
  return success(res, { imageUrl }, 201);
});

export default router;
