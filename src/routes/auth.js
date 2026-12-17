import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { pool } from '../db/pool.js';
import { config } from '../config/env.js';
import { HttpError, success } from '../lib/http.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginBody, registerBody } from '../lib/validation.js';

const router = Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many authentication attempts; try again later' } }
});

function issueToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRES_IN
  });
}

router.post('/register', authLimiter, validate(registerBody), async (req, res) => {
  const { fullName, email, phone, password, role, farmName } = req.body;
  if (role === 'farmer' && !farmName) throw new HttpError(422, 'farmName is required for farmer accounts');

  const passwordHash = await bcrypt.hash(password, 12);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      'INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [fullName, email, phone ?? null, passwordHash, role]
    );
    if (role === 'farmer') {
      await connection.execute(
        'INSERT INTO farmer_profiles (user_id, farm_name) VALUES (?, ?)',
        [result.insertId, farmName]
      );
    }
    await connection.commit();
    const user = { id: result.insertId, full_name: fullName, email, phone: phone ?? null, role };
    return success(res, { user, token: issueToken(user) }, 201);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.post('/login', authLimiter, validate(loginBody), async (req, res) => {
  const [users] = await pool.execute(
    'SELECT id, full_name, email, phone, password_hash, role, status FROM users WHERE email = ? LIMIT 1',
    [req.body.email]
  );
  const user = users[0];
  if (!user || !(await bcrypt.compare(req.body.password, user.password_hash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  if (user.status !== 'active') throw new HttpError(403, 'Account is suspended');
  delete user.password_hash;
  return success(res, { user, token: issueToken(user) });
});

router.get('/me', authenticate, (req, res) => success(res, { user: req.user }));

export default router;
