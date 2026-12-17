import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';
import { pool } from './pool.js';

const categories = [
  ['Fruits', 'Fresh local and seasonal fruits'],
  ['Vegetables', 'Fresh vegetables and leafy greens'],
  ['Grains and cereals', 'Maize, beans, rice, and other grains'],
  ['Livestock and animal products', 'Livestock, dairy, and eggs'],
  ['Other', 'Other agricultural products']
];

try {
  if (!config.ADMIN_PASSWORD) {
    throw new Error('Set ADMIN_PASSWORD in the environment before seeding the administrator account');
  }
  for (const [name, description] of categories) {
    await pool.execute(
      'INSERT INTO categories (name, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description)',
      [name, description]
    );
  }
  const passwordHash = await bcrypt.hash(config.ADMIN_PASSWORD, 12);
  await pool.execute(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES (?, ?, ?, 'admin')
     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
    [config.ADMIN_NAME, config.ADMIN_EMAIL, passwordHash]
  );
  console.log(`Seeded default categories and administrator ${config.ADMIN_EMAIL}.`);
} catch (error) {
  console.error('Database seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
