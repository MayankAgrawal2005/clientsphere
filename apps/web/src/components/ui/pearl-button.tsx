/* From Uiverse.io by marcelodolza - https://uiverse.io/marcelodolza/pretty-goose-7 MIT License, Copyright (c) marcelodolza (Marcelo Dolza) */
'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import styles from './pearl-button.module.css';

export interface PearlButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'violet' | 'emerald' | 'charcoal' | 'indigo';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
  showSparkle?: boolean;
}

export function PearlButton({
  children,
  variant = 'violet',
  size = 'md',
  loading = false,
  fullWidth = false,
  showSparkle = true,
  disabled,
  className = '',
  type = 'button',
  ...rest
}: PearlButtonProps) {
  const variantClass =
    variant === 'emerald'
      ? styles.variantEmerald
      : variant === 'charcoal'
        ? styles.variantCharcoal
        : variant === 'indigo'
          ? styles.variantIndigo
          : styles.variantViolet;

  const sizeClass = size === 'sm' ? styles.sizeSm : size === 'lg' ? styles.sizeLg : styles.sizeMd;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={`${styles.pearlBtn} ${variantClass} ${sizeClass} ${fullWidth ? styles.fullWidth : ''} ${className}`}
      {...rest}
    >
      <div className={styles.wrap}>
        <span className={styles.content}>
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : showSparkle ? (
            <>
              <span className={styles.sparkleIdle} aria-hidden="true">✧</span>
              <span className={styles.sparkleHover} aria-hidden="true">✦</span>
            </>
          ) : null}
          <span className={styles.labelInner}>{children}</span>
        </span>
      </div>
    </button>
  );
}
