import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
import { config } from '../config/env.js';
import { HttpError } from '../lib/http.js';

export async function authenticate(req, res, next) {
  try {
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Bearer token required');

    let payload;
    try {
      payload = jwt.verify(header.slice(7), config.JWT_SECRET);
    } catch {
      throw new HttpError(401, 'Invalid or expired token');
    }

    const [users] = await pool.execute(
      'SELECT id, full_name, email, phone, role, status FROM users WHERE id = ? LIMIT 1',
      [payload.sub]
    );
    if (!users.length || users[0].status !== 'active') {
      throw new HttpError(401, 'Account is unavailable');
    }
    req.user = users[0];
    next();
  } catch (error) {
    next(error);
  }
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You do not have permission to perform this action'));
    }
    next();
  };
}
