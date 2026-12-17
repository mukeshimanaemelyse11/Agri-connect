import { Router } from 'express';
import { pool } from '../db/pool.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { farmerProfileBody, profileBody } from '../lib/validation.js';

const router = Router();
router.use(authenticate);

router.get('/me', (req, res) => success(res, { user: req.user }));

router.patch('/me', validate(profileBody), async (req, res) => {
  const fields = req.body;
  const columns = [];
  const values = [];
  if (fields.fullName !== undefined) {
    columns.push('full_name = ?');
    values.push(fields.fullName);
  }
  if (fields.phone !== undefined) {
    columns.push('phone = ?');
    values.push(fields.phone);
  }
  values.push(req.user.id);
  await pool.execute(`UPDATE users SET ${columns.join(', ')} WHERE id = ?`, values);
  const [users] = await pool.execute(
    'SELECT id, full_name, email, phone, role, status FROM users WHERE id = ?',
    [req.user.id]
  );
  return success(res, { user: users[0] });
});

router.get('/me/farmer-profile', async (req, res) => {
  const [profiles] = await pool.execute(
    `SELECT user_id, farm_name, district, sector, address, bio, is_verified, created_at, updated_at
     FROM farmer_profiles WHERE user_id = ?`,
    [req.user.id]
  );
  return success(res, { profile: profiles[0] ?? null });
});

router.put('/me/farmer-profile', validate(farmerProfileBody), async (req, res) => {
  const [result] = await pool.execute(
    `UPDATE farmer_profiles
     SET farm_name = ?, district = ?, sector = ?, address = ?, bio = ?
     WHERE user_id = ?`,
    [
      req.body.farmName,
      req.body.district,
      req.body.sector ?? null,
      req.body.address ?? null,
      req.body.bio ?? null,
      req.user.id
    ]
  );
  if (!result.affectedRows) {
    throw new HttpError(403, 'Only farmer accounts have a farmer profile');
  }
  const [profiles] = await pool.execute(
    `SELECT user_id, farm_name, district, sector, address, bio, is_verified, created_at, updated_at
     FROM farmer_profiles WHERE user_id = ?`,
    [req.user.id]
  );
  return success(res, { profile: profiles[0] });
});

export default router;
