import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

export function buildBoundedDatabaseUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set('connection_limit', '5');
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', '20');
    }
    if (!url.searchParams.has('sslmode')) {
      const certCandidates = [
        process.env.SUPABASE_CA_CERT_PATH || '',
        path.resolve(process.cwd(), 'apps/api/certs/prod-ca-2021.crt'),
        path.resolve(__dirname, '../../certs/prod-ca-2021.crt'),
      ].filter(Boolean);
      const certPath = certCandidates.find((p) => fs.existsSync(p));
      if (certPath) {
        url.searchParams.set('sslmode', 'verify-full');
        url.searchParams.set('sslrootcert', certPath);
      } else {
        url.searchParams.set('sslmode', 'require');
      }
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

const boundedUrl = buildBoundedDatabaseUrl(process.env.DATABASE_URL);

export const prisma =
  global.__prisma ||
  new PrismaClient({
    ...(boundedUrl ? { datasources: { db: { url: boundedUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  global.__prisma = prisma;
}
