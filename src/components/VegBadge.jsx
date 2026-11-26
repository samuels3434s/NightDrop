import React from 'react';

export function VegBadge({ type = 'veg', showLabel = false }) {
  const config =
    type === 'non-veg'
      ? {
          border: 'border-rose-600',
          dot: 'bg-rose-600',
          label: 'Non-Veg',
        }
      : type === 'egg'
      ? {
          border: 'border-amber-600',
          dot: 'bg-amber-500',
          label: 'Egg',
        }
      : {
          border: 'border-emerald-600',
          dot: 'bg-emerald-600',
          label: 'Veg',
        };

  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      <span
        className={`w-3.5 h-3.5 rounded-[3px] border ${config.border} bg-white flex items-center justify-center`}
        title={config.label}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      </span>
      {showLabel && (
        <span className="text-xs text-nd-text-muted font-medium">
          {config.label}
        </span>
      )}
    </span>
  );
}
