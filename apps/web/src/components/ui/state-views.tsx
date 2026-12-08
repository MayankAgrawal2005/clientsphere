'use client';

import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { NeumorphicLoader } from './neumorphic-loader';

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="cs-card rounded-2xl p-12 flex items-center justify-center">
      <NeumorphicLoader label={label} />
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: React.ElementType;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="cs-card rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="cs-inset flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--cs-text-muted)]">
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-sm font-bold">{title}</div>
      {description && <p className="max-w-md text-xs text-[var(--cs-text-muted)]">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message = 'Unable to load records right now. Please try again.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="cs-card rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-3">
      <div className="cs-inset flex h-11 w-11 items-center justify-center rounded-2xl text-rose-500">
        <AlertCircle className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="cs-btn-secondary text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Try Again
        </button>
      )}
    </div>
  );
}
