import { env } from '../config/env';
import { logger } from '../lib/logger';

export async function callPythonIntelligence<T>(
  path: string,
  body: unknown,
  requestId?: string
): Promise<T | null> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    env.PYTHON_REQUEST_TIMEOUT_SECONDS * 1000
  );

  try {
    const resp = await fetch(`${env.PYTHON_SERVICE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-service-token': env.INTERNAL_SERVICE_TOKEN,
        ...(requestId ? { 'x-request-id': requestId } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!resp.ok) {
      logger.warn({ path, status: resp.status }, 'Python intelligence service returned non-OK');
      return null;
    }

    return (await resp.json()) as T;
  } catch (err) {
    logger.warn({ err, path }, 'Python intelligence service unreachable; using fallback');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
