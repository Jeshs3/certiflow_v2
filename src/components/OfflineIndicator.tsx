import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  variant?: 'header' | 'floating';
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ variant = 'floating' }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  if (variant === 'header') {
    return (
      <div
        role="status"
        className="mt-1 inline-flex items-center gap-1.5 rounded-sm bg-amber-500 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white border border-amber-300/70 shadow-xs w-fit"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
        <span>Offline Mode</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="no-print fixed top-4 right-4 z-[10000] flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg border border-amber-700"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>Offline Mode</span>
    </div>
  );
};
