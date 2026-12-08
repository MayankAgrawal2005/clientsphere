'use client';

import React from 'react';
import styles from './neumorphic-loader.module.css';

const SPOKES = 12;

export function NeumorphicLoader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className={styles.loaderWrapper} role="status" aria-live="polite">
      <div className={styles.ring} aria-hidden="true">
        {Array.from({ length: SPOKES }).map((_, i) => (
          <div
            key={i}
            className={styles.spoke}
            style={{ transform: `rotate(${(360 / SPOKES) * i}deg)` }}
          >
            <div className={styles.pill}>
              <span
                className={styles.orb}
                style={{ animationDelay: `${(i * 0.1).toFixed(1)}s` }}
              />
            </div>
          </div>
        ))}
      </div>
      {label && <p className="text-xs font-medium text-[var(--cs-text-muted)]">{label}</p>}
    </div>
  );
}
