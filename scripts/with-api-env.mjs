import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const apiEnvPath = path.resolve(process.cwd(), 'apps/api/.env');
if (fs.existsSync(apiEnvPath)) {
  dotenv.config({ path: apiEnvPath });
}

const [, , cmd, ...args] = process.argv;
if (!cmd) {
  console.error('Usage: node scripts/with-api-env.mjs <command> [...args]');
  process.exit(1);
}

const result = spawnSync(cmd, args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: process.env,
});

process.exit(result.status ?? 1);
