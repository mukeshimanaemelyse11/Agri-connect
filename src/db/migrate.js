import { readFile } from 'node:fs/promises';
import { pool } from './pool.js';

try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean);
  for (const statement of statements) await pool.query(statement);
  console.log(`Database schema is ready (${statements.length} statements).`);
} catch (error) {
  console.error('Database migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
