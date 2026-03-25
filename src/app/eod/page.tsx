'use client';

import { useState, useEffect } from 'react';
import { useJobs } from '@/lib/job-context';
import { todayStr, calcHoursClient, calcWeeklyOT, getWeekDates, formatDate } from '@/lib/hooks';
import { TIME_SLOTS } from '@/lib/types';
import type { LineupEntryWithCrew } from '@/lib/types';
import { Moon, Download, ChevronDown, Mic } from 'lucide-react';
import VoiceButton from '@/components/VoiceButton';

export default function EndOfDayPage() {
  const { activeJob } = useJobs();
  const [date, setDate] = useState(todayStr());
  const [entries, setEntries] = useState<LineupEntryWithCrew[]>([]);
  const [bulkClockOut, setBulkClockOut] = useState('17:00');
  const [view, setView] = useState<'clockout' | 'weekly'>('clockout');
  const [workNotes, setWorkNotes] = useState('');

  const weekDates = getWeekDates(date);
  const [weekEntries, setWeekEntries] = useState<LineupEntryWithCrew[]>([]);

  const fetchEntries = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/lineup?job_id=${activeJob.id}&date=${date}`);
    setEntries(await res.json());
  };

  const fetchWeekly = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/labor?job_id=${activeJob.id}&date_from=${weekDates[0]}&date_to=${weekDates[6]}`);
    setWeekEntries(await res.json());
  };

  useEffect(() => {
    fetchEntries();
    if (view === 'weekly') fetchWeekly();
  }, [activeJob?.id, date, view]);

  const doBulkClockOut = async () => {
    if (!activeJob) return;
    if (!confirm(`Clock out all crew at ${bulkClockOut}?`)) return;
    await fetch('/api/lineup/bulk-clockout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date, clock_out: bulkClockOut }),
    });
    fetchEntries();
  };

  const updateEntry = async (id: string, field: string, value: string | number) => {
    await fetch('/api/lineup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, [field]: value }),
    });
    fetchEntries();
  };

  const generateTimesheet = async (crewMemberId: string, crewName: string) => {
    const { jsPDF } = await import('jspdf');
    const res = await fetch(`/api/labor?crew_member_id=${crewMemberId}&date_from=${weekDates[0]}&date_to=${weekDates[6]}`);
    const timesheetEntries: (LineupEntryWithCrew & { client_name: string; project_id: string; code_title: string })[] = await res.json();

    const doc = new jsPDF('portrait', 'pt', 'letter');
    const pw = doc.internal.pageSize.getWidth();
    const margin = 40;

    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('INDIVIDUAL TIMESHEET', pw / 2, margin, { align: 'center' });

    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text(`Name: ${crewName}`, margin, margin + 30);
    doc.text(`Week: ${formatDate(weekDates[0])} - ${formatDate(weekDates[6])}`, margin, margin + 44);

    const tableY = margin + 70;
    const headers = ['Date', 'Job', 'In', 'Out', 'Lunch', 'Hours'];
    const colW = [80, 100, 50, 50, 50, 50];

    doc.setFillColor(28, 37, 48);
    doc.rect(margin, tableY - 12, pw - margin * 2, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');

    let x = margin;
    headers.forEach((h, i) => { doc.text(h, x + 3, tableY); x += colW[i]; });

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);

    let totalAll = 0;

    timesheetEntries.forEach((entry, idx) => {
      const y = tableY + 20 + idx * 20;
      const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
      totalAll += hrs.total;

      if (idx % 2 === 0) {
        doc.setFillColor(245, 245, 245);
        doc.rect(margin, y - 10, pw - margin * 2, 20, 'F');
      }

      let x = margin;
      const row = [
        formatDate(entry.date),
        entry.project_id || '',
        entry.clock_in || '',
        entry.clock_out || '',
        `${entry.lunch_minutes}m`,
        hrs.total.toFixed(1),
      ];
      row.forEach((val, i) => { doc.text(val, x + 3, y); x += colW[i]; });
    });

    // Weekly OT calculation
    const { regular: weekReg, overtime: weekOT } = calcWeeklyOT(totalAll);

    const totY = tableY + 20 + timesheetEntries.length * 20 + 10;
    doc.setFont('helvetica', 'bold');
    doc.text('TOTALS', margin + 3, totY);
    let tx = margin + colW[0] + colW[1] + colW[2] + colW[3] + colW[4];
    doc.text(`${totalAll.toFixed(1)}h`, tx + 3, totY);

    const otY = totY + 16;
    doc.setFontSize(9);
    doc.text(`Regular: ${weekReg.toFixed(1)}h | OT: ${weekOT.toFixed(1)}h`, margin + 3, otY);

    doc.save(`timesheet-${crewName.replace(/\s+/g, '-')}-${weekDates[0]}.pdf`);
  };

  if (!activeJob) return <p className="text-muted text-center py-12">Select or create a job first.</p>;

  const checkedIn = entries.filter(e => e.checked_in);
  const needClockOut = checkedIn.filter(e => !e.clock_out);

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Moon className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">End of Day</h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl overflow-hidden border border-border" role="tablist">
            <button
              role="tab"
              aria-selected={view === 'clockout'}
              onClick={() => setView('clockout')}
              className={`px-3 py-2 text-sm min-h-[48px] transition-colors duration-150 ${view === 'clockout' ? 'bg-primary text-white' : 'bg-surface-alt text-muted hover:text-text'}`}
            >
              Clock Out
            </button>
            <button
              role="tab"
              aria-selected={view === 'weekly'}
              onClick={() => setView('weekly')}
              className={`px-3 py-2 text-sm min-h-[48px] transition-colors duration-150 ${view === 'weekly' ? 'bg-primary text-white' : 'bg-surface-alt text-muted hover:text-text'}`}
            >
              Timesheets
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

      {view === 'clockout' ? (
        <div className="space-y-4">
          {/* Bulk clock out */}
          <section className="bg-surface border border-border rounded-xl p-4" aria-label="Bulk clock out">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h3 className="font-semibold">Bulk Clock Out</h3>
                <p className="text-muted text-sm">{needClockOut.length} crew need clock-out</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <select
                    value={bulkClockOut}
                    onChange={e => setBulkClockOut(e.target.value)}
                    aria-label="Clock out time"
                    className="appearance-none bg-surface-alt border border-border rounded-xl px-3 pr-8 py-2 text-text text-sm"
                  >
                    {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                </div>
                <button
                  onClick={doBulkClockOut}
                  className="bg-primary text-white px-4 py-2 rounded-xl font-medium text-sm hover:bg-primary-hover active:scale-95 transition-all duration-150 min-h-[48px]"
                >
                  Clock Out All
                </button>
              </div>
            </div>
          </section>

          {/* Voice note for work summary */}
          <section className="bg-surface border border-border rounded-xl p-4" aria-label="Work notes">
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="eod-notes" className="text-sm font-medium text-muted">Work Summary / Notes</label>
              <VoiceButton
                onTranscript={text => setWorkNotes(prev => prev ? prev + ' ' + text : text)}
                className="w-8 h-8 rounded-full bg-financial/20 flex items-center justify-center hover:bg-financial/30 transition-colors"
              />
            </div>
            <textarea
              id="eod-notes"
              value={workNotes}
              onChange={e => setWorkNotes(e.target.value)}
              placeholder="Dictate or type today's work summary..."
              className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none resize-none h-24"
            />
          </section>

          {/* Individual entries */}
          {checkedIn.length === 0 ? (
            <p className="text-muted text-center py-8">No checked-in crew for this date.</p>
          ) : (
            <div className="space-y-2" role="list" aria-label="Crew entries">
              {checkedIn.map(entry => {
                const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
                return (
                  <div key={entry.id} role="listitem" className="bg-surface border border-border rounded-xl p-4 flex items-center justify-between">
                    <div>
                      <span className="font-medium">{entry.crew_name}</span>
                      <span className="text-muted text-xs ml-2">{entry.crew_labor_code}</span>
                      <div className="text-xs text-muted mt-1">
                        In: {entry.clock_in || '\u2014'} | Out: {entry.clock_out || '\u2014'} | {hrs.total.toFixed(1)}h
                      </div>
                    </div>
                    {!entry.clock_out && (
                      <div className="relative">
                        <select
                          value=""
                          onChange={e => updateEntry(entry.id, 'clock_out', e.target.value)}
                          aria-label={`Clock out ${entry.crew_name}`}
                          className="appearance-none bg-surface-alt border border-border rounded px-2 pr-7 py-2 text-sm text-text min-h-[48px]"
                        >
                          <option value="">Clock Out</option>
                          {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted pointer-events-none" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Weekly timesheets view */
        <section className="space-y-2" aria-label="Weekly timesheets">
          <p className="text-muted text-sm">Generate per-person timesheet PDFs for the week of {formatDate(weekDates[0])}.</p>
          {(() => {
            const crewIds = new Set<string>();
            const crewMap: Record<string, string> = {};
            for (const e of weekEntries) {
              crewIds.add(e.crew_member_id);
              crewMap[e.crew_member_id] = e.crew_name;
            }
            const crewList = Array.from(crewIds);
            return crewList.length === 0 ? (
              <p className="text-muted text-center py-8">No labor data this week.</p>
            ) : (
              crewList.map(cmId => (
                <div key={cmId} className="bg-surface border border-border rounded-xl p-4 flex items-center justify-between">
                  <span className="font-medium">{crewMap[cmId]}</span>
                  <button
                    onClick={() => generateTimesheet(cmId, crewMap[cmId])}
                    className="inline-flex items-center gap-1.5 bg-accent text-white px-4 py-2 rounded-xl text-sm hover:bg-accent/80 active:scale-95 transition-all duration-150 min-h-[48px]"
                  >
                    <Download className="w-4 h-4" />
                    Timesheet
                  </button>
                </div>
              ))
            );
          })()}
        </section>
      )}
    </div>
  );
}
