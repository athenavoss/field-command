'use client';

import { useJobs } from '@/lib/job-context';
import { usePathname } from 'next/navigation';

export default function StatusBanner() {
  const { activeJob } = useJobs();
  const pathname = usePathname();

  if (!activeJob || pathname === '/') return null;

  const dayCount = Math.max(1, Math.ceil((Date.now() - new Date(activeJob.created_at).getTime()) / 86400000));

  return (
    <div className="bg-surface/60 backdrop-blur-sm border-b border-border px-4 py-2" role="status" aria-label="Active job context">
      <div className="flex items-center gap-2 text-sm">
        <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
        <span className="text-text font-medium">Active</span>
        <span className="text-muted">&mdash;</span>
        <span className="text-muted">Day {dayCount} &middot; {activeJob.project_type}</span>
      </div>
    </div>
  );
}
