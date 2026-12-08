'use client';

import React from 'react';
import styles from './neumorphic-loader.module.css';

const SPOKES = 12;

export function NeumorphicLoader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className={styles.loaderWrapper} role="status" aria-live="polite" data-testid="neumorphic-loader">
      <div className={styles.well}>
        <div className={styles.ring} aria-hidden="true" data-testid="neumorphic-loader-ring">
          {Array.from({ length: SPOKES }).map((_, i) => {
            const trailOpacity = i === 0 ? 1 : Math.max(0.08, Number((1 - i * 0.082).toFixed(2)));
            const dotScale = i === 0 ? 1.25 : Math.max(0.65, Number((1 - i * 0.03).toFixed(2)));
            return (
              <div
                key={i}
                className={styles.spoke}
                style={{ transform: `rotate(${(360 / SPOKES) * i}deg)` }}
              >
                <span
                  className={i === 0 ? `${styles.dot} ${styles.leadDot}` : styles.dot}
                  style={{
                    opacity: trailOpacity,
                    transform: `scale(${dotScale})`,
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      {label && <p className="text-xs font-medium text-[var(--cs-text-muted)]">{label}</p>}
    </div>
  );
}
