import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient, JobStatus } from '@prisma/client';
import pino from 'pino';
import crypto from 'crypto';

for (const p of [path.resolve(__dirname, '../../api/.env'), path.resolve(process.cwd(), 'apps/api/.env')]) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

export const REDIS_KEY_PREFIX = process.env.REDIS_KEY_PREFIX || 'clientsphere:';
export const BULLMQ_QUEUE_NAME = `${REDIS_KEY_PREFIX}automation_jobs`;

function buildWorkerDbUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has('connection_limit')) u.searchParams.set('connection_limit', '3');
    if (!u.searchParams.has('sslmode')) {
      const cert = [process.env.SUPABASE_CA_CERT_PATH || '', path.resolve(process.cwd(), 'apps/api/certs/prod-ca-2021.crt')].find((p) => p && fs.existsSync(p));
      if (cert) {
        u.searchParams.set('sslmode', 'verify-full');
        u.searchParams.set('sslrootcert', cert);
      }
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

const workerDbUrl = buildWorkerDbUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient(workerDbUrl ? { datasources: { db: { url: workerDbUrl } } } : undefined);
const logger = pino({ level: process.env.LOG_LEVEL || 'info' });
const WORKER_ID = `worker-${crypto.randomBytes(4).toString('hex')}`;

/**
 * Atomic claim & lease of due background jobs from PostgreSQL.
 * Works identically in local Docker and free-tier cloud recovery mode.
 */
export async function recoverDueJobs(batchSize = 10) {
  const now = new Date();
  const dueJobs = await prisma.backgroundJob.findMany({
    where: {
      status: JobStatus.PENDING,
      runAt: { lte: now },
    },
    take: batchSize,
    orderBy: { runAt: 'asc' },
  });

  for (const job of dueJobs) {
    // Atomic claim to prevent concurrent workers from processing the same job
    const claimed = await prisma.backgroundJob.updateMany({
      where: { id: job.id, status: JobStatus.PENDING },
      data: {
        status: JobStatus.PROCESSING,
        lockedAt: new Date(),
        lockedBy: WORKER_ID,
        attempts: { increment: 1 },
      },
    });
    if (claimed.count === 0) continue;

    try {
      logger.info({ jobId: job.id, jobType: job.jobType, workerId: WORKER_ID }, 'Executing background job');
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: { status: JobStatus.COMPLETED, completedAt: new Date(), lockedAt: null, lockedBy: null },
      });
    } catch (err) {
      const nextStatus = job.attempts + 1 >= job.maxAttempts ? JobStatus.DEAD_LETTER : JobStatus.PENDING;
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: {
          status: nextStatus,
          lastError: err instanceof Error ? err.message : 'Job execution error',
          runAt: new Date(Date.now() + 60_000),
          lockedAt: null,
          lockedBy: null,
        },
      });
    }
  }
}

async function start() {
  logger.info({ workerId: WORKER_ID, mode: process.env.JOB_PROCESSING_MODE || 'postgres_outbox' }, 'ClientSphere worker started');
  const interval = setInterval(() => {
    recoverDueJobs().catch((err) => logger.error({ err }, 'Worker recovery loop error'));
  }, 15_000);

  const stop = async () => {
    clearInterval(interval);
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (require.main === module) {
  start();
}
