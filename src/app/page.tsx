'use client';

import { useJobs } from '@/lib/job-context';
import { useFetch, todayStr, calcHoursClient } from '@/lib/hooks';
import type { LineupEntryWithCrew } from '@/lib/types';
import Link from 'next/link';
import {
  ClipboardList, Clock, FileText, Moon, Receipt, Briefcase,
  Play, LogOut, FileDown, Users, DollarSign, Zap, ChevronRight,
} from 'lucide-react';

const cardConfig = [
  { href: '/lineup', label: 'Daily Lineup', desc: 'Morning roll call & check-in', icon: ClipboardList, iconColor: 'text-primary' },
  { href: '/labor', label: 'Labor Tracking', desc: 'Track hours & rates', icon: Clock, iconColor: 'text-financial' },
  { href: '/crew-sheets', label: 'Crew Sheets', desc: 'Generate PDF crew sheets', icon: FileText, iconColor: 'text-accent' },
  { href: '/eod', label: 'End of Day', desc: 'Clock out & review', icon: Moon, iconColor: 'text-accent' },
  { href: '/invoices', label: 'Invoicing', desc: 'Generate invoices', icon: Receipt, iconColor: 'text-financial' },
  { href: '/jobs', label: 'Job Setup', desc: 'Manage jobs & crew', icon: Briefcase, iconColor: 'text-muted' },
];

export default function HomePage() {
  const { activeJob } = useJobs();
  const today = todayStr();
  const { data: entries } = useFetch<LineupEntryWithCrew[]>(
    activeJob ? `/api/lineup?job_id=${activeJob.id}&date=${today}` : null,
    [activeJob?.id, today]
  );

  const checkedIn = entries?.filter(e => e.checked_in).length || 0;
  const totalCrew = entries?.length || 0;

  let totalHours = 0;
  let dailyBurn = 0;
  if (entries) {
    for (const e of entries) {
      if (e.checked_in && e.clock_in) {
        const hrs = calcHoursClient(e.clock_in, e.clock_out, e.lunch_minutes);
        const rate = e.crew_rate ?? e.code_default_rate ?? 0;
        totalHours += hrs.total;
        dailyBurn += (hrs.regular * rate) + (hrs.overtime * rate * 1.5);
      }
    }
  }

  const bulkClockOut = async () => {
    if (!activeJob) return;
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes() < 30 ? '00' : '30';
    const clockOut = `${h.toString().padStart(2, '0')}:${m}`;
    await fetch('/api/lineup/bulk-clockout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date: today, clock_out: clockOut }),
    });
  };

  const clockInAll = async () => {
    if (!activeJob || !entries) return;
    const unchecked = entries.filter(e => !e.checked_in);
    if (unchecked.length === 0) return;
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes() < 30 ? '00' : '30';
    const clockIn = `${h.toString().padStart(2, '0')}:${m}`;
    for (const e of unchecked) {
      await fetch('/api/lineup', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: e.id, checked_in: 1, clock_in: clockIn }),
      });
    }
  };

  const recentActivity: { text: string; time: string; color: string }[] = [];
  if (entries) {
    for (const e of entries) {
      if (e.checked_in && e.clock_in) {
        recentActivity.push({
          text: `${e.crew_name} clocked in`,
          time: e.clock_in,
          color: 'text-success',
        });
      }
      if (e.checked_in && e.clock_out) {
        recentActivity.push({
          text: `${e.crew_name} clocked out`,
          time: e.clock_out,
          color: 'text-muted',
        });
      }
    }
    recentActivity.sort((a, b) => b.time.localeCompare(a.time));
  }

  const dayCount = activeJob
    ? Math.max(1, Math.ceil((Date.now() - new Date(activeJob.created_at).getTime()) / 86400000))
    : 0;

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <header>
        {activeJob && (
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-primary/10 text-primary px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              Active &mdash; Day {dayCount} &middot; {activeJob.project_type}
            </span>
          </div>
        )}
        <h2 className="text-2xl font-bold">
          {activeJob ? activeJob.client_name : 'Welcome to Field Command'}
        </h2>
        {activeJob && (
          <p className="text-muted text-sm mt-1">
            {activeJob.job_site_address}
          </p>
        )}
        {!activeJob && (
          <p className="text-muted mt-2">
            Get started by <Link href="/jobs" className="text-primary hover:underline">creating a job</Link>.
          </p>
        )}
      </header>

      {/* Today's Status Card */}
      {activeJob && (
        <section aria-label="Today's status" className="bg-[#1E2A38] border border-border rounded-xl p-4 shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
          <h3 className="text-xs font-semibold text-muted tracking-wide mb-4">Today&apos;s status</h3>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col items-center fade-in-up">
              <div className="relative w-14 h-14 mb-2">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle cx="28" cy="28" r="24" fill="none" stroke="#2A3544" strokeWidth="4" />
                  <circle cx="28" cy="28" r="24" fill="none" stroke="#22C55E" strokeWidth="4"
                    strokeDasharray={`${totalCrew > 0 ? (checkedIn / totalCrew) * 150.8 : 0} 150.8`}
                    strokeLinecap="round" className="transition-all duration-500" />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-sm font-bold">{checkedIn}</span>
              </div>
              <Users className="w-3.5 h-3.5 text-primary mb-0.5" />
              <p className="text-xs text-muted">Crew</p>
              {totalCrew > 0 ? (
                <p className="text-xs text-text font-medium">{checkedIn} <span className="text-muted font-normal">of {totalCrew}</span></p>
              ) : (
                <p className="text-xs text-[#64748B] italic">No crew</p>
              )}
            </div>
            <div className="flex flex-col items-center fade-in-up-delay-1">
              <div className="flex flex-col items-center justify-center h-14 mb-2">
                {totalHours > 0 ? (
                  <>
                    <p className="text-2xl font-bold">{totalHours.toFixed(1)}</p>
                    <p className="text-xs text-muted font-normal">hrs</p>
                  </>
                ) : (
                  <p className="text-sm text-[#64748B] italic">No hours logged</p>
                )}
                <div className="w-16 h-1.5 bg-border rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-accent rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (totalHours / (totalCrew * 8 || 1)) * 100)}%` }} />
                </div>
              </div>
              <Clock className="w-3.5 h-3.5 text-accent mb-0.5" />
              <p className="text-xs text-muted">Hours</p>
            </div>
            <div className="flex flex-col items-center fade-in-up-delay-2">
              <div className="flex flex-col items-center justify-center h-14 mb-2">
                {dailyBurn > 0 ? (
                  <>
                    <p className="text-2xl font-bold text-financial">${dailyBurn.toFixed(0)}</p>
                    <p className="text-xs text-muted font-normal">today</p>
                  </>
                ) : (
                  <p className="text-sm text-[#64748B] italic">No activity</p>
                )}
              </div>
              <DollarSign className="w-3.5 h-3.5 text-financial mb-0.5" />
              <p className="text-xs text-muted">Burn</p>
            </div>
          </div>
          {totalHours === 0 && totalCrew === 0 && (
            <p className="text-xs text-[#64748B] text-center mt-3 italic">Start your daily lineup to begin tracking →</p>
          )}
        </section>
      )}

      {/* Quick Actions */}
      {activeJob && (
        <section aria-label="Quick actions">
          <h3 className="text-xs font-semibold text-muted tracking-wide mb-3">Quick actions</h3>
          <div className="grid grid-cols-3 gap-3">
            <button
              onClick={clockInAll}
              aria-label="Start lineup — check in all crew"
              className="flex flex-col items-center justify-center gap-1.5 bg-primary text-white py-3 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all duration-200 hover:brightness-110 shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
            >
              <Play className="w-4 h-4" />
              Start Lineup
            </button>
            <button
              onClick={bulkClockOut}
              aria-label="Bulk clock out all crew"
              className="flex flex-col items-center justify-center gap-1.5 bg-surface-alt text-text border border-border py-3 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all duration-200 hover:bg-[#2A3544] shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
            >
              <LogOut className="w-4 h-4" />
              Clock Out
            </button>
            <Link
              href="/crew-sheets"
              aria-label="Generate crew sheet PDF"
              className="flex flex-col items-center justify-center gap-1.5 bg-accent text-white py-3 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all duration-200 hover:brightness-110 shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
            >
              <FileDown className="w-4 h-4" />
              Crew Sheet
            </Link>
          </div>
        </section>
      )}

      {/* Feature Cards */}
      <section aria-label="Feature navigation">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {cardConfig.map(card => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group bg-surface border border-border rounded-xl p-4 min-h-[100px] flex flex-col justify-between hover:-translate-y-[1px] hover:bg-[#243040] shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-all duration-200 active:scale-[0.98]"
              >
                <div className="flex items-start justify-between">
                  <span className="font-semibold text-sm text-text">{card.label}</span>
                  <Icon className={`w-5 h-5 ${card.iconColor} transition-colors duration-200`} />
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-muted">{card.desc}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-muted/50 group-hover:text-muted transition-colors duration-200" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      {recentActivity.length > 0 && (
        <section aria-label="Recent activity">
          <h3 className="text-xs font-semibold text-muted tracking-wide mb-3">Recent activity</h3>
          <div className="bg-surface border border-border rounded-xl divide-y divide-border">
            {recentActivity.slice(0, 5).map((act, i) => (
              <div key={i} className="px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className={`w-3.5 h-3.5 ${act.color}`} />
                  <span className={`text-sm ${act.color}`}>{act.text}</span>
                </div>
                <span className="text-xs text-muted font-mono">{act.time}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
