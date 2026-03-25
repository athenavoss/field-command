'use client';

import { useJobs } from '@/lib/job-context';
import { useFetch, todayStr } from '@/lib/hooks';
import type { LineupEntryWithCrew } from '@/lib/types';
import { Bell, ChevronDown } from 'lucide-react';

export default function TopBar() {
  const { jobs, activeJob, setActiveJobId } = useJobs();
  const today = todayStr();
  const { data: entries } = useFetch<LineupEntryWithCrew[]>(
    activeJob ? `/api/lineup?job_id=${activeJob.id}&date=${today}` : null,
    [activeJob?.id, today]
  );

  const dayCount = activeJob
    ? Math.max(1, Math.ceil((Date.now() - new Date(activeJob.created_at).getTime()) / 86400000))
    : 0;

  const needsClockOut = entries?.filter(e => e.checked_in && !e.clock_out).length || 0;

  return (
    <header className="sticky top-0 z-50 bg-surface/80 backdrop-blur-xl border-b border-border px-4 py-3 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <h1 className="text-primary font-bold text-lg tracking-tight">FIELD CMD</h1>
        {jobs.length > 1 && (
          <div className="relative">
            <select
              value={activeJob?.id || ''}
              onChange={e => setActiveJobId(e.target.value)}
              aria-label="Select active job"
              className="appearance-none bg-surface-alt text-text text-sm rounded-lg pl-3 pr-8 py-2 border border-border focus:border-primary focus:outline-none max-w-[160px]"
            >
              {jobs.map(j => (
                <option key={j.id} value={j.id}>
                  {j.client_name}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        {activeJob && (
          <span className="text-muted text-xs font-medium">Day {dayCount}</span>
        )}
        <button
          className="relative w-8 h-8 rounded-full bg-surface-alt flex items-center justify-center hover:bg-border transition-colors duration-200"
          aria-label={`Notifications${needsClockOut > 0 ? `, ${needsClockOut} crew need clock-out` : ''}`}
        >
          <Bell className="w-4 h-4 text-muted" />
          {needsClockOut > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-error rounded-full text-[10px] text-white flex items-center justify-center font-bold">
              {needsClockOut}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
