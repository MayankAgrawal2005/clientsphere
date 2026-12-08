'use client';

import { toast } from 'sonner';

export const NOTIFICATION_DURATION_MS = 2000;

const activeTimers = new Map<string | number, ReturnType<typeof setTimeout>>();

function scheduleAutoDismiss(id: string | number, duration = NOTIFICATION_DURATION_MS) {
  const existing = activeTimers.get(id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    toast.dismiss(id);
    activeTimers.delete(id);
  }, duration + 50);
  activeTimers.set(id, timer);
}

function makeId(type: string, message: string, customId?: string | number) {
  return customId ?? `${type}:${message}`;
}

export const notify = {
  success(message: string, id?: string | number) {
    const toastId = makeId('success', message, id);
    toast.success(message, { id: toastId, duration: NOTIFICATION_DURATION_MS });
    scheduleAutoDismiss(toastId);
    return toastId;
  },
  error(message: string, id?: string | number) {
    const toastId = makeId('error', message, id);
    toast.error(message, { id: toastId, duration: NOTIFICATION_DURATION_MS });
    scheduleAutoDismiss(toastId);
    return toastId;
  },
  warning(message: string, id?: string | number) {
    const toastId = makeId('warning', message, id);
    toast.warning(message, { id: toastId, duration: NOTIFICATION_DURATION_MS });
    scheduleAutoDismiss(toastId);
    return toastId;
  },
  info(message: string, id?: string | number) {
    const toastId = makeId('info', message, id);
    toast.info(message, { id: toastId, duration: NOTIFICATION_DURATION_MS });
    scheduleAutoDismiss(toastId);
    return toastId;
  },
  loading(message: string, id?: string | number) {
    const toastId = makeId('loading', message, id);
    return toast.loading(message, { id: toastId, duration: Infinity });
  },
  dismiss(id?: string | number) {
    if (id !== undefined) {
      const existing = activeTimers.get(id);
      if (existing) {
        clearTimeout(existing);
        activeTimers.delete(id);
      }
    }
    toast.dismiss(id);
  },
};
