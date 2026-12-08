import crypto from 'crypto';

const keys = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'COOKIE_SECRET',
  'CSRF_SECRET',
  'INTERNAL_SERVICE_TOKEN',
  'TELEPHONY_WEBHOOK_SECRET',
  'INTEGRATION_KEY_SECRET',
];

console.log('# Copy these generated development secrets into your local .env:');
for (const k of keys) {
  console.log(`${k}=${crypto.randomBytes(32).toString('hex')}`);
}
