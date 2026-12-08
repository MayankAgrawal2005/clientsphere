import fs from 'fs';
import path from 'path';

const FORBIDDEN_PATTERNS = [
  /rzp_live_[A-Za-z0-9]+/g,
  /xkeysib-[A-Za-z0-9-]+/g,
  /sk-[A-Za-z0-9]{20,}/g,
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
];

const IGNORE_DIRS = new Set(['node_modules', '.git', '.next', 'dist', '__pycache__']);
let findings = 0;

const IGNORE_FILES = new Set(['.env', '.env.local']);

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (
      entry.isFile() &&
      !IGNORE_FILES.has(entry.name) &&
      !entry.name.endsWith('.crt') &&
      !entry.name.endsWith('.pem') &&
      !entry.name.endsWith('.key') &&
      !entry.name.endsWith('.png') &&
      !entry.name.endsWith('.jpg')
    ) {
      const content = fs.readFileSync(full, 'utf8');
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (pattern.test(content)) {
          console.error(`SECRET_SCAN_ALERT: Pattern ${pattern} matched in ${full}`);
          findings++;
        }
      }
    }
  }
}

scanDir(process.cwd());
if (findings > 0) {
  process.exit(1);
}
console.log('Secret scan passed: 0 forbidden secrets detected in tracked files.');
