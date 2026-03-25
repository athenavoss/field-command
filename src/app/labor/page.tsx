'use client';

import { useState, useEffect } from 'react';
import { useJobs } from '@/lib/job-context';
import { todayStr, calcHoursClient, calcWeeklyOT, getWeekDates, formatDate } from '@/lib/hooks';
import { TIME_SLOTS } from '@/lib/types';
import type { LineupEntryWithCrew } from '@/lib/types';
import { Clock, ChevronDown, LogOut, Users, DollarSign, AlertTriangle } from 'lucide-react';

export default function LaborPage() {
  const { activeJob } = useJobs();
  const [date, setDate] = useState(todayStr());
  const [entries, setEntries] = useState<(LineupEntryWithCrew & { code_title: string })[]>([]);
  const [view, setView] = useState<'daily' | 'weekly'>('daily');

  const weekDates = getWeekDates(date);

  const fetchDaily = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/labor?job_id=${activeJob.id}&date=${date}`);
    setEntries(await res.json());
  };

  const [weekEntries, setWeekEntries] = useState<(LineupEntryWithCrew & { code_title: string })[]>([]);

  const fetchWeekly = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/labor?job_id=${activeJob.id}&date_from=${weekDates[0]}&date_to=${weekDates[6]}`);
    setWeekEntries(await res.json());
  };

  useEffect(() => {
    if (view === 'daily') fetchDaily();
    else fetchWeekly();
  }, [activeJob?.id, date, view]);

  const updateEntry = async (id: string, field: string, value: string | number) => {
    await fetch('/api/lineup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, [field]: value }),
    });
    if (view === 'daily') fetchDaily();
    else fetchWeekly();
  };

  const bulkClockOut = async () => {
    if (!activeJob) return;
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes() < 30 ? '00' : '30';
    const clockOut = `${h.toString().padStart(2, '0')}:${m}`;
    await fetch('/api/lineup/bulk-clockout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date, clock_out: clockOut }),
    });
    if (view === 'daily') fetchDaily();
    else fetchWeekly();
  };

  if (!activeJob) return <p className="text-muted text-center py-12">Select or create a job first.</p>;

  const weeklyByCrew: Record<string, { name: string; code: string; rate: number; entries: Record<string, (LineupEntryWithCrew & { code_title: string })> }> = {};
  for (const e of weekEntries) {
    if (!weeklyByCrew[e.crew_member_id]) {
      weeklyByCrew[e.crew_member_id] = {
        name: e.crew_name,
        code: e.crew_labor_code,
        rate: e.crew_rate ?? e.code_default_rate ?? 0,
        entries: {},
      };
    }
    weeklyByCrew[e.crew_member_id].entries[e.date] = e;
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">Labor Tracking</h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl overflow-hidden border border-border" role="tablist">
            <button
              role="tab"
              aria-selected={view === 'daily'}
              onClick={() => setView('daily')}
              className={`px-3 py-2 text-sm min-h-[48px] transition-colors duration-150 ${view === 'daily' ? 'bg-primary text-white' : 'bg-surface-alt text-muted hover:text-text'}`}
            >
              Daily
            </button>
            <button
              role="tab"
              aria-selected={view === 'weekly'}
              onClick={() => setView('weekly')}
              className={`px-3 py-2 text-sm min-h-[48px] transition-colors duration-150 ${view === 'weekly' ? 'bg-primary text-white' : 'bg-surface-alt text-muted hover:text-text'}`}
            >
              Weekly
            </button>
          </div>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            aria-label="Select date"
            className="bg-surface-alt border border-border rounded-xl px-3 py-2 text-text text-sm focus:border-primary focus:outline-none"
          />
        </div>
      </header>

      {/* Pinned summary bar */}
      {view === 'daily' && entries.length > 0 && (() => {
        let sumHrs = 0, sumBurn = 0;
        for (const e of entries) {
          const hrs = calcHoursClient(e.clock_in, e.clock_out, e.lunch_minutes);
          const rate = e.crew_rate ?? e.code_default_rate ?? 0;
          sumHrs += hrs.total;
          sumBurn += hrs.total * rate;
        }
        return (
          <div className="bg-surface border border-border rounded-xl p-3 flex items-center justify-between shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
            <div className="flex items-center gap-4 text-sm">
              <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-primary" /><span className="text-muted">Crew:</span> <span className="font-semibold">{entries.length}</span></span>
              <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-accent" /><span className="text-muted">Hours:</span> <span className="font-semibold">{sumHrs.toFixed(1)}</span></span>
              <span className="flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5 text-financial" /><span className="text-muted">Burn:</span> <span className={`font-semibold ${sumBurn > 0 ? 'text-financial' : 'text-[#64748B]'}`}>${sumBurn.toFixed(0)}</span></span>
            </div>
            <button
              onClick={bulkClockOut}
              aria-label="Bulk clock out all crew"
              className="inline-flex items-center gap-1.5 bg-surface-alt text-text border border-border px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-[#2A3544] active:scale-95 transition-all duration-200"
            >
              <LogOut className="w-3.5 h-3.5" />
              Clock Out All
            </button>
          </div>
        );
      })()}

      {view === 'daily' ? (
        <DailyView entries={entries} updateEntry={updateEntry} />
      ) : (
        <WeeklyView weekDates={weekDates} byCrew={weeklyByCrew} updateEntry={updateEntry} />
      )}
    </div>
  );
}

function DailyView({ entries, updateEntry }: { entries: (LineupEntryWithCrew & { code_title: string })[]; updateEntry: (id: string, field: string, value: string | number) => Promise<void> }) {
  let totalHrs = 0;
  let totalBurn = 0;

  return (
    <div className="space-y-2" role="list" aria-label="Daily labor entries">
      {entries.map(entry => {
        const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
        const rate = entry.crew_rate ?? entry.code_default_rate ?? 0;
        const lineCost = hrs.total * rate;
        totalHrs += hrs.total;
        totalBurn += lineCost;

        return (
          <div key={entry.id} role="listitem" className="bg-surface border border-border rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="font-medium">{entry.crew_name}</span>
                <span className="ml-2 text-xs bg-surface-alt px-2 py-0.5 rounded text-muted">{entry.crew_labor_code}</span>
              </div>
              <div className="text-right">
                <span className="text-sm font-semibold">{hrs.total.toFixed(1)}h</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <div className="flex items-center gap-1">
                <span className="text-muted text-xs">In:</span>
                <div className="relative">
                  <select
                    value={entry.clock_in || ''}
                    onChange={e => updateEntry(entry.id, 'clock_in', e.target.value)}
                    aria-label={`Clock in for ${entry.crew_name}`}
                    className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text"
                  >
                    <option value="">--:--</option>
                    {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-muted text-xs">Out:</span>
                <div className="relative">
                  <select
                    value={entry.clock_out || ''}
                    onChange={e => updateEntry(entry.id, 'clock_out', e.target.value)}
                    aria-label={`Clock out for ${entry.crew_name}`}
                    className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text"
                  >
                    <option value="">--:--</option>
                    {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-muted text-xs">Lunch:</span>
                <div className="relative">
                  <select
                    value={entry.lunch_minutes}
                    onChange={e => updateEntry(entry.id, 'lunch_minutes', parseInt(e.target.value))}
                    aria-label={`Lunch for ${entry.crew_name}`}
                    className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text"
                  >
                    <option value="0">0 min</option>
                    <option value="30">30 min</option>
                    <option value="60">60 min</option>
                  </select>
                  <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                </div>
              </div>
              <div className="ml-auto text-xs">
                <span className="text-muted">${rate}/hr</span>
                <span className={`ml-2 font-medium ${lineCost > 0 ? 'text-financial' : 'text-[#64748B]'}`}>${lineCost.toFixed(2)}</span>
              </div>
            </div>
          </div>
        );
      })}

      {entries.length > 0 && (
        <div className="bg-surface-alt border border-border rounded-xl p-4 flex justify-between text-sm font-semibold">
          <span>Totals</span>
          <div className="flex gap-4">
            <span>{totalHrs.toFixed(1)}h</span>
            <span className="text-financial">${totalBurn.toFixed(0)}</span>
          </div>
        </div>
      )}

      {entries.length === 0 && (
        <p className="text-muted text-center py-8">No checked-in crew for this date.</p>
      )}
    </div>
  );
}

function WeeklyView({ weekDates, byCrew, updateEntry }: {
  weekDates: string[];
  byCrew: Record<string, { name: string; code: string; rate: number; entries: Record<string, LineupEntryWithCrew> }>;
  updateEntry: (id: string, field: string, value: string | number) => Promise<void>;
}) {
  const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const [editingCell, setEditingCell] = useState<string | null>(null);

  // Compute daily totals
  const dailyTotals: Record<string, number> = {};
  for (const d of weekDates) {
    dailyTotals[d] = 0;
  }

  let grandTotalReg = 0;
  let grandTotalOT = 0;
  let grandTotalBurn = 0;

  // Pre-compute weekly totals per crew for OT
  const crewWeeklyData: Record<string, { weekTotal: number; reg: number; ot: number }> = {};
  for (const [cmId, data] of Object.entries(byCrew)) {
    let weekTotal = 0;
    for (const d of weekDates) {
      const entry = data.entries[d];
      if (entry) {
        const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
        weekTotal += hrs.total;
        dailyTotals[d] += hrs.total;
      }
    }
    const { regular, overtime } = calcWeeklyOT(weekTotal);
    crewWeeklyData[cmId] = { weekTotal, reg: regular, ot: overtime };
    grandTotalReg += regular;
    grandTotalOT += overtime;
    grandTotalBurn += (regular * data.rate) + (overtime * data.rate * 1.5);
  }

  return (
    <div className="space-y-3">
      {/* Weekly OT summary */}
      {grandTotalOT > 0 && (
        <div className="bg-financial/10 border border-financial/30 rounded-xl p-3 flex items-center gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 text-financial shrink-0" />
          <span className="text-financial font-medium">
            {grandTotalOT.toFixed(1)}h overtime this week
          </span>
          <span className="text-muted ml-auto">
            OT burn: <span className="text-financial font-semibold">${(grandTotalOT * Object.values(byCrew).reduce((s, d) => s + d.rate, 0) / Math.max(Object.keys(byCrew).length, 1) * 1.5).toFixed(0)}</span>
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm" role="grid" aria-label="Weekly labor grid">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left py-2 px-2 text-muted font-medium" scope="col">Crew</th>
              {weekDates.map((d, i) => (
                <th key={d} className="text-center py-2 px-1 text-muted font-medium text-xs" scope="col">
                  {dayLabels[i]}<br />{formatDate(d).slice(0, 5)}
                </th>
              ))}
              <th className="text-center py-2 px-2 text-muted font-medium" scope="col">Reg</th>
              <th className="text-center py-2 px-2 text-financial font-medium" scope="col">OT</th>
              <th className="text-center py-2 px-2 text-financial font-medium" scope="col">Cost</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(byCrew).map(([cmId, data]) => {
              const { reg, ot } = crewWeeklyData[cmId];
              const cost = (reg * data.rate) + (ot * data.rate * 1.5);
              return (
                <tr key={cmId} className="border-b border-border/50 hover:bg-surface-alt/50 transition-colors duration-100">
                  <td className="py-2 px-2">
                    <span className="font-medium">{data.name}</span>
                    <span className="text-muted text-xs ml-1">({data.code})</span>
                  </td>
                  {weekDates.map(d => {
                    const entry = data.entries[d];
                    if (!entry) return <td key={d} className="text-center py-2 px-1 text-muted text-xs">&mdash;</td>;
                    const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
                    const cellKey = `${cmId}-${d}`;
                    const isEditing = editingCell === cellKey;

                    return (
                      <td key={d} className="text-center py-1 px-1 text-xs">
                        {isEditing ? (
                          <div className="flex flex-col gap-1 min-w-[80px]">
                            <select
                              value={entry.clock_in || ''}
                              onChange={e => { updateEntry(entry.id, 'clock_in', e.target.value); }}
                              className="bg-surface-alt border border-primary rounded px-1 py-0.5 text-[11px] text-text"
                              aria-label="Clock in"
                            >
                              <option value="">In</option>
                              {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <select
                              value={entry.clock_out || ''}
                              onChange={e => { updateEntry(entry.id, 'clock_out', e.target.value); }}
                              className="bg-surface-alt border border-primary rounded px-1 py-0.5 text-[11px] text-text"
                              aria-label="Clock out"
                            >
                              <option value="">Out</option>
                              {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <button
                              onClick={() => setEditingCell(null)}
                              className="text-primary text-[10px] hover:underline"
                            >
                              Done
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setEditingCell(cellKey)}
                            className="hover:bg-surface-alt rounded px-1 py-0.5 transition-colors duration-100 min-w-[40px]"
                            aria-label={`Edit ${data.name} hours for ${dayLabels[weekDates.indexOf(d)]}`}
                          >
                            <span>{hrs.total.toFixed(1)}</span>
                          </button>
                        )}
                      </td>
                    );
                  })}
                  <td className="text-center py-2 px-2 font-medium">{reg.toFixed(1)}</td>
                  <td className="text-center py-2 px-2 font-medium text-financial">
                    {ot > 0 ? ot.toFixed(1) : '—'}
                  </td>
                  <td className="text-center py-2 px-2 font-medium text-financial text-xs">
                    ${cost.toFixed(0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {Object.keys(byCrew).length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-border font-semibold">
                <td className="py-2 px-2 text-muted">Totals</td>
                {weekDates.map(d => (
                  <td key={d} className="text-center py-2 px-1 text-xs">
                    {dailyTotals[d].toFixed(1)}
                  </td>
                ))}
                <td className="text-center py-2 px-2">{grandTotalReg.toFixed(1)}</td>
                <td className="text-center py-2 px-2 text-financial">{grandTotalOT.toFixed(1)}</td>
                <td className="text-center py-2 px-2 text-financial">${grandTotalBurn.toFixed(0)}</td>
              </tr>
            </tfoot>
          )}
        </table>
        {Object.keys(byCrew).length === 0 && (
          <p className="text-muted text-center py-8">No labor data for this week.</p>
        )}
      </div>
    </div>
  );
}
