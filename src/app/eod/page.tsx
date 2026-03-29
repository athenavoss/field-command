'use client';

import { useState, useEffect } from 'react';
import { useJobs } from '@/lib/job-context';
import { todayStr, calcHoursClient, calcWeeklyOT, getWeekDates, formatDate } from '@/lib/hooks';
import { TIME_SLOTS } from '@/lib/types';
import type { LineupEntryWithCrew } from '@/lib/types';
import { Moon, Download, ChevronDown, Plus, Trash2, FileText, Loader2, Printer, Mail } from 'lucide-react';
import VoiceNote from '@/components/VoiceNote';

interface DailyNote {
  id: string;
  job_id: string;
  date: string;
  content: string;
  author: string;
  created_at: string;
}

export default function EndOfDayPage() {
  const { activeJob } = useJobs();
  const [date, setDate] = useState(todayStr());
  const [entries, setEntries] = useState<LineupEntryWithCrew[]>([]);
  const [bulkClockOut, setBulkClockOut] = useState('17:00');
  const [view, setView] = useState<'clockout' | 'weekly' | 'report'>('clockout');
  const [workNotes, setWorkNotes] = useState('');

  // Daily notes state
  const [notes, setNotes] = useState<DailyNote[]>([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  // Report state
  const [report, setReport] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);
  const [reportApproved, setReportApproved] = useState(false);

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

  const fetchNotes = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/notes?job_id=${activeJob.id}&date=${date}`);
    setNotes(await res.json());
  };

  useEffect(() => {
    fetchEntries();
    fetchNotes();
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

  const addNote = async () => {
    if (!activeJob || !newNoteText.trim()) return;
    setAddingNote(true);
    await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date, content: newNoteText.trim() }),
    });
    setNewNoteText('');
    setAddingNote(false);
    fetchNotes();
  };

  const deleteNote = async (id: string) => {
    await fetch(`/api/notes?id=${id}`, { method: 'DELETE' });
    fetchNotes();
  };

  const generateReport = async () => {
    if (!activeJob || notes.length === 0) return;
    setGeneratingReport(true);
    setReportApproved(false);

    const notesText = notes.map(n => {
      const time = new Date(n.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      return `[${time}] ${n.content}`;
    }).join('\n');

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Compile these field notes from ${formatDate(date)} into a professional end-of-day restoration field report. Include sections for: Work Performed, Equipment Status, Safety, and Tomorrow's Plan.\n\nField Notes:\n${notesText}`,
          mode: 'eod_report',
        }),
      });
      const data = await res.json();
      if (data.reply) {
        setReport(data.reply);
        setView('report');
      }
    } catch {
      alert('Failed to generate report');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
      <html><head><title>EOD Report - ${formatDate(date)}</title>
      <style>body { font-family: Arial, sans-serif; padding: 40px; white-space: pre-wrap; line-height: 1.6; }</style>
      </head><body>
      <h1>End of Day Report</h1>
      <p><strong>Date:</strong> ${formatDate(date)}</p>
      <p><strong>Job:</strong> ${activeJob?.client_name} — ${activeJob?.project_id}</p>
      <hr />
      ${report.replace(/\n/g, '<br />')}
      </body></html>
    `);
    printWindow.document.close();
    printWindow.print();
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
            <button
              role="tab"
              aria-selected={view === 'report'}
              onClick={() => setView('report')}
              className={`px-3 py-2 text-sm min-h-[48px] transition-colors duration-150 ${view === 'report' ? 'bg-primary text-white' : 'bg-surface-alt text-muted hover:text-text'}`}
            >
              Report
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

          {/* Daily Notes Section */}
          <section className="bg-surface border border-border rounded-xl p-4 space-y-3" aria-label="Daily notes">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Field Notes</h3>
              <span className="text-xs text-muted">{notes.length} note{notes.length !== 1 ? 's' : ''} today</span>
            </div>

            {/* Existing notes */}
            {notes.length > 0 && (
              <div className="space-y-2">
                {notes.map(note => {
                  const time = new Date(note.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                  return (
                    <div
                      key={note.id}
                      style={{ backgroundColor: '#1C2530', border: '1px solid #2A3544', borderRadius: '12px', padding: '12px' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                        <span style={{ fontSize: '11px', color: '#94A3B8', fontWeight: 500 }}>{time}</span>
                        <button
                          onClick={() => deleteNote(note.id)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748B' }}
                          aria-label="Delete note"
                        >
                          <Trash2 style={{ width: 14, height: 14 }} />
                        </button>
                      </div>
                      <p style={{ fontSize: '14px', color: '#F1F5F9', margin: 0, lineHeight: '1.5' }}>{note.content}</p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add note */}
            <VoiceNote
              value={newNoteText}
              onChange={setNewNoteText}
              onSave={() => addNote()}
              showSave={true}
              placeholder="Tap mic to dictate a field note, or type here..."
              label="Add Note"
            />

            {/* Generate Report button */}
            {notes.length > 0 && (
              <button
                onClick={generateReport}
                disabled={generatingReport}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '12px',
                  borderRadius: '12px',
                  backgroundColor: '#3B82F6',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                  minHeight: '48px',
                  opacity: generatingReport ? 0.5 : 1,
                }}
              >
                {generatingReport ? (
                  <>
                    <Loader2 style={{ width: 16, height: 16 }} className="animate-spin" />
                    Generating Report...
                  </>
                ) : (
                  <>
                    <FileText style={{ width: 16, height: 16 }} />
                    Generate EOD Report
                  </>
                )}
              </button>
            )}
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
      ) : view === 'weekly' ? (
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
      ) : (
        /* Report view */
        <section className="space-y-4" aria-label="EOD Report">
          {!report ? (
            <div style={{ textAlign: 'center', padding: '48px 16px' }}>
              <FileText style={{ width: 40, height: 40, margin: '0 auto 16px', color: '#94A3B8', display: 'block' }} />
              <p style={{ color: '#94A3B8', fontSize: '14px', margin: '0 0 16px' }}>
                Add field notes on the Clock Out tab, then tap &quot;Generate EOD Report&quot;.
              </p>
              <button
                onClick={() => setView('clockout')}
                style={{
                  padding: '10px 20px',
                  borderRadius: '12px',
                  backgroundColor: '#243040',
                  color: '#F1F5F9',
                  border: '1px solid #2A3544',
                  cursor: 'pointer',
                  fontSize: '14px',
                }}
              >
                Go to Clock Out
              </button>
            </div>
          ) : (
            <>
              <div style={{ backgroundColor: '#1C2530', border: '1px solid #2A3544', borderRadius: '12px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h3 style={{ fontWeight: 600, color: '#F1F5F9', margin: 0, fontSize: '16px' }}>
                    EOD Report — {formatDate(date)}
                  </h3>
                  {reportApproved && (
                    <span style={{ fontSize: '12px', color: '#22C55E', fontWeight: 600 }}>Approved</span>
                  )}
                </div>
                <textarea
                  value={report}
                  onChange={e => setReport(e.target.value)}
                  style={{
                    width: '100%',
                    backgroundColor: '#0F1419',
                    border: '1px solid #2A3544',
                    borderRadius: '12px',
                    padding: '12px',
                    color: '#F1F5F9',
                    fontSize: '14px',
                    lineHeight: '1.6',
                    resize: 'vertical',
                    minHeight: '300px',
                    outline: 'none',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => { setReportApproved(true); }}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '12px',
                    borderRadius: '12px',
                    backgroundColor: reportApproved ? '#22C55E' : '#243040',
                    color: '#fff',
                    border: reportApproved ? 'none' : '1px solid #2A3544',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 600,
                    minHeight: '48px',
                  }}
                >
                  <Mail style={{ width: 16, height: 16 }} />
                  {reportApproved ? 'Approved' : 'Approve & Email'}
                </button>
                <button
                  onClick={handlePrint}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '12px 24px',
                    borderRadius: '12px',
                    backgroundColor: '#243040',
                    color: '#F1F5F9',
                    border: '1px solid #2A3544',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 500,
                    minHeight: '48px',
                  }}
                >
                  <Printer style={{ width: 16, height: 16 }} />
                  Print
                </button>
              </div>

              <button
                onClick={generateReport}
                disabled={generatingReport || notes.length === 0}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: 'transparent',
                  color: '#94A3B8',
                  border: '1px solid #2A3544',
                  cursor: 'pointer',
                  fontSize: '13px',
                  opacity: generatingReport ? 0.5 : 1,
                }}
              >
                Regenerate from Notes ({notes.length})
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
