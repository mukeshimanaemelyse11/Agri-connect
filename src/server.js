import { app } from './app.js';
import { config } from './config/env.js';
import { pool } from './db/pool.js';

const server = app.listen(config.PORT, () => {
  console.log(`AgriConnect API listening on port ${config.PORT}`);
});

async function shutdown(signal) {
  console.log(`${signal} received; closing server`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
