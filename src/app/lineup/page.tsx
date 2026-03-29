'use client';

import { useState, useEffect } from 'react';
import { useJobs } from '@/lib/job-context';
import { useFetch, todayStr, calcHoursClient } from '@/lib/hooks';
import { TIME_SLOTS } from '@/lib/types';
import type { CrewMember, LineupEntryWithCrew, TransferRequest } from '@/lib/types';
import {
  ClipboardList, CheckCircle, UserPlus, Clock, Users, X, ChevronDown,
  ArrowRightLeft, Check, XCircle, Bell,
} from 'lucide-react';

// Simulated user role — in production this comes from auth
const USER_ROLE = 'PM'; // Change to 'RS' to test restricted view
const MANAGEMENT_ROLES = ['SPM', 'PM', 'APM', 'Owner'];

export default function LineupPage() {
  const { activeJob } = useJobs();
  const [date, setDate] = useState(todayStr());
  const [entries, setEntries] = useState<LineupEntryWithCrew[]>([]);
  const [loading, setLoading] = useState(false);
  const { data: allCrew } = useFetch<(CrewMember & { hierarchy: number })[]>(activeJob ? `/api/crew?job_id=${activeJob.id}` : null, [activeJob?.id]);
  const [showAddCrew, setShowAddCrew] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<string | null>(null);
  const [showTransferModal, setShowTransferModal] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState('');
  const [pendingTransfers, setPendingTransfers] = useState<TransferRequest[]>([]);
  const [showTransferRequests, setShowTransferRequests] = useState(false);


  const supervisors = allCrew?.filter(c => ['SPM', 'PM', 'APM', 'RS'].includes(c.labor_code)) || [];
  const isManagement = MANAGEMENT_ROLES.includes(USER_ROLE);

  const fetchLineup = async () => {
    if (!activeJob) return;
    setLoading(true);
    const res = await fetch(`/api/lineup?job_id=${activeJob.id}&date=${date}`);
    const data = await res.json();
    setEntries(data);
    setLoading(false);
  };

  const fetchTransfers = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/transfers?job_id=${activeJob.id}`);
    setPendingTransfers(await res.json());
  };

  useEffect(() => { fetchLineup(); fetchTransfers(); }, [activeJob?.id, date]);

  const autoPopulate = async () => {
    if (!activeJob) return;
    await fetch('/api/lineup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date, auto_populate: true }),
    });
    fetchLineup();
  };

  const addCrewToLineup = async (crewIds: string[]) => {
    if (!activeJob) return;
    await fetch('/api/lineup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: activeJob.id, date, crew_member_ids: crewIds }),
    });
    fetchLineup();
    setShowAddCrew(false);
  };

  const updateEntry = async (id: string, field: string, value: string | number | null) => {
    await fetch('/api/lineup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, [field]: value }),
    });
    setEntries(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e));
  };

  const togglePerDiem = async (entry: LineupEntryWithCrew) => {
    // per_diem stores dollar amount: 0 = off, >0 = daily rate
    const newVal = entry.per_diem > 0 ? 0 : 75; // default $75 when enabling
    await fetch('/api/lineup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: entry.id, per_diem: newVal }),
    });
    setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, per_diem: newVal } : e));
  };

  const checkIn = async (id: string, checked: boolean) => {
    const updates: Record<string, unknown> = { id, checked_in: checked ? 1 : 0 };
    if (checked) {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes() < 30 ? '00' : '30';
      updates.clock_in = `${h.toString().padStart(2, '0')}:${m}`;
    }
    await fetch('/api/lineup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    fetchLineup();
  };

  const checkInAll = async () => {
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
    fetchLineup();
  };

  const setDefaultTime = async () => {
    const defaultIn = '06:00';
    for (const e of entries) {
      if (e.checked_in && !e.clock_in) {
        await fetch('/api/lineup', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: e.id, clock_in: defaultIn }),
        });
      }
    }
    fetchLineup();
  };

  const removeEntry = async (id: string) => {
    if (!confirm('Remove this crew member from today\'s lineup?')) return;
    await fetch(`/api/lineup?id=${id}`, { method: 'DELETE' });
    fetchLineup();
  };

  const submitTransfer = async (crewMemberId: string, fromSupervisorId: string) => {
    if (!activeJob || !transferTarget) return;
    await fetch('/api/transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        job_id: activeJob.id,
        crew_member_id: crewMemberId,
        from_supervisor_id: fromSupervisorId,
        to_supervisor_id: transferTarget,
        requested_by: USER_ROLE,
        instant: isManagement,
      }),
    });
    setShowTransferModal(null);
    setTransferTarget('');
    fetchLineup();
    fetchTransfers();
  };

  const resolveTransfer = async (id: string, status: 'approved' | 'denied') => {
    await fetch('/api/transfers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    fetchTransfers();
    fetchLineup();
  };

  if (!activeJob) {
    return <p className="text-muted text-center py-12">Select or create a job first.</p>;
  }

  const existingCrewIds = new Set(entries.map(e => e.crew_member_id));
  const availableCrew = allCrew?.filter(c => !existingCrewIds.has(c.id)) || [];
  const checkedInCount = entries.filter(e => e.checked_in).length;
  const noShowCount = entries.filter(e => !e.checked_in).length;

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            <h2 className="text-xl font-bold">Daily Lineup</h2>
          </div>
          <p className="text-muted text-xs mt-0.5">
            <span className="text-success">{checkedInCount} in</span>
            {noShowCount > 0 && <span className="text-error ml-2">{noShowCount} pending</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Transfer requests badge */}
          {pendingTransfers.length > 0 && (
            <button
              onClick={() => setShowTransferRequests(!showTransferRequests)}
              className="relative inline-flex items-center gap-1.5 bg-financial/15 text-financial border border-financial/30 px-3 py-2 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all"
              aria-label={`${pendingTransfers.length} pending transfer requests`}
            >
              <Bell className="w-4 h-4" />
              Transfers
              <span className="w-5 h-5 bg-financial text-white rounded-full text-[10px] flex items-center justify-center font-bold">
                {pendingTransfers.length}
              </span>
            </button>
          )}
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            aria-label="Select lineup date"
            className="bg-surface-alt border border-border rounded-xl px-3 py-2 text-text text-sm focus:border-primary focus:outline-none"
          />
        </div>
      </header>

      {/* Pending Transfer Requests */}
      {showTransferRequests && pendingTransfers.length > 0 && (
        <section className="bg-surface border border-financial/30 rounded-xl p-4 space-y-2" aria-label="Pending transfer requests">
          <h3 className="text-sm font-semibold text-financial flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4" />
            Pending Transfer Requests
          </h3>
          {pendingTransfers.map(tr => (
            <div key={tr.id} className="bg-surface-alt border border-border rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{tr.crew_member_name} <span className="text-muted">({tr.crew_member_code})</span></p>
                <p className="text-xs text-muted">
                  {tr.from_supervisor_name} → {tr.to_supervisor_name}
                </p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button
                  onClick={() => resolveTransfer(tr.id, 'approved')}
                  className="inline-flex items-center gap-1 bg-primary/15 text-primary px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-primary/25 min-h-[36px] active:scale-95 transition-all"
                  aria-label={`Approve transfer of ${tr.crew_member_name}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  onClick={() => resolveTransfer(tr.id, 'denied')}
                  className="inline-flex items-center gap-1 bg-error/15 text-error px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-error/25 min-h-[36px] active:scale-95 transition-all"
                  aria-label={`Deny transfer of ${tr.crew_member_name}`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Deny
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Bulk Actions */}
      <nav className="flex gap-2 flex-wrap" aria-label="Bulk actions">
        <button
          onClick={checkInAll}
          aria-label="Check in all crew members"
          className="inline-flex items-center gap-1.5 bg-primary text-white px-5 py-2 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all duration-200 hover:brightness-110 shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
        >
          <CheckCircle className="w-4 h-4" />
          Check In All
        </button>
        <button
          onClick={setDefaultTime}
          aria-label="Set default clock-in time"
          className="inline-flex items-center gap-1.5 bg-surface-alt text-accent border border-border px-4 py-2 rounded-xl text-sm font-medium min-h-[48px] active:scale-95 transition-all duration-200 hover:border-accent/50"
        >
          <Clock className="w-4 h-4" />
          Set Default Time
        </button>
        <button
          onClick={autoPopulate}
          aria-label="Auto-populate lineup from roster"
          className="inline-flex items-center gap-1.5 bg-surface-alt text-text px-4 py-2 rounded-xl text-sm font-medium border border-border hover:border-muted min-h-[48px] active:scale-95 transition-all duration-200"
        >
          <Users className="w-4 h-4" />
          Auto-Populate
        </button>
        <button
          onClick={() => setShowAddCrew(true)}
          aria-label="Add crew to lineup"
          className="inline-flex items-center gap-1.5 bg-surface-alt text-text px-4 py-2 rounded-xl text-sm font-medium border border-border hover:border-muted min-h-[48px] active:scale-95 transition-all duration-200"
        >
          <UserPlus className="w-4 h-4" />
          Add Crew
        </button>
      </nav>

      {showAddCrew && (
        <div className="bg-surface border border-border rounded-xl p-4 space-y-2">
          <h3 className="font-semibold text-sm mb-2">Select Crew to Add</h3>
          {availableCrew.length === 0 ? (
            <p className="text-muted text-sm">All crew already in lineup.</p>
          ) : (
            <>
              <button
                onClick={() => addCrewToLineup(availableCrew.map(c => c.id))}
                className="text-primary text-sm mb-2 hover:underline"
              >
                Add All
              </button>
              <div className="grid grid-cols-2 gap-2">
                {availableCrew.map(c => (
                  <button
                    key={c.id}
                    onClick={() => addCrewToLineup([c.id])}
                    className="bg-surface-alt border border-border rounded-xl p-3 text-left hover:border-primary text-sm min-h-[48px] transition-colors duration-200"
                  >
                    {c.name} <span className="text-muted">({c.labor_code})</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <button onClick={() => setShowAddCrew(false)} className="text-muted text-sm mt-2 hover:text-text">
            Close
          </button>
        </div>
      )}

      {/* Transfer Modal */}
      {showTransferModal && (() => {
        const entry = entries.find(e => e.id === showTransferModal);
        if (!entry) return null;
        const otherSupervisors = supervisors.filter(s => s.id !== entry.supervisor_id);
        return (
          <div className="fixed inset-0 z-[90] bg-bg/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-surface border border-border rounded-xl p-5 max-w-sm w-full space-y-4 shadow-2xl">
              <h3 className="font-semibold flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-financial" />
                Transfer {entry.crew_name}
              </h3>
              <p className="text-muted text-sm">
                From: <span className="text-text">{entry.supervisor_name || 'Unassigned'}</span>
              </p>
              <div>
                <label className="text-sm text-muted block mb-1">Move to crew of:</label>
                <div className="relative">
                  <select
                    value={transferTarget}
                    onChange={e => setTransferTarget(e.target.value)}
                    className="w-full appearance-none bg-surface-alt border border-border rounded-xl px-3 py-3 pr-8 text-text focus:border-primary focus:outline-none"
                  >
                    <option value="">Select supervisor...</option>
                    {otherSupervisors.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.labor_code})</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                </div>
              </div>
              {isManagement && (
                <p className="text-xs text-primary">As {USER_ROLE}, this will be an instant transfer.</p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => submitTransfer(entry.crew_member_id, entry.supervisor_id || '')}
                  disabled={!transferTarget}
                  className="bg-primary text-white px-4 py-3 rounded-xl font-medium flex-1 min-h-[48px] hover:bg-primary-hover active:scale-95 transition-all disabled:opacity-50"
                >
                  {isManagement ? 'Move Now' : 'Request Transfer'}
                </button>
                <button
                  onClick={() => { setShowTransferModal(null); setTransferTarget(''); }}
                  className="bg-surface-alt text-muted px-4 py-3 rounded-xl font-medium min-h-[48px] hover:text-text transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {loading ? (
        <p className="text-muted text-center py-8">Loading...</p>
      ) : entries.length === 0 ? (
        <p className="text-muted text-center py-8">No lineup for this date. Auto-populate or add crew above.</p>
      ) : (
        <div className="space-y-2" role="list" aria-label="Crew lineup">
          {entries.map(entry => {
            const isSelected = selectedEntry === entry.id;
            return (
              <div
                key={entry.id}
                role="listitem"
                className="bg-surface border border-border rounded-xl p-4 transition-all duration-200 shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
              >
                <div className="flex items-center gap-3">
                  {/* Check-in button */}
                  <button
                    onClick={() => checkIn(entry.id, !entry.checked_in)}
                    aria-label={`${entry.checked_in ? 'Check out' : 'Check in'} ${entry.crew_name}`}
                    className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg transition-all duration-150 shrink-0 ${
                      entry.checked_in
                        ? 'bg-success text-white'
                        : 'bg-surface-alt text-muted border border-border hover:border-success/50'
                    }`}
                  >
                    {entry.checked_in ? <CheckCircle className="w-5 h-5" /> : ''}
                  </button>

                  <div
                    className="flex-1 min-w-0 cursor-pointer"
                    onClick={() => setSelectedEntry(isSelected ? null : entry.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedEntry(isSelected ? null : entry.id); }}}
                    aria-label={`${isSelected ? 'Hide' : 'Show'} actions for ${entry.crew_name}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{entry.crew_name}</span>
                      <span className="text-xs bg-surface-alt px-2 py-0.5 rounded text-muted shrink-0">
                        {entry.crew_labor_code}
                      </span>
                      {entry.per_diem > 0 ? (
                        <span className="text-xs bg-primary/15 text-primary px-1.5 py-0.5 rounded font-medium shrink-0" title={`Per Diem $${entry.per_diem}/day`}>
                          PD ${entry.per_diem}
                        </span>
                      ) : null}
                    </div>

                    {entry.checked_in && (
                      <div className="flex flex-wrap items-center gap-2 mt-2 text-sm">
                        <div className="relative" onClick={e => e.stopPropagation()}>
                          <select
                            value={entry.clock_in || ''}
                            onChange={e => updateEntry(entry.id, 'clock_in', e.target.value)}
                            aria-label={`Clock in time for ${entry.crew_name}`}
                            className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text min-h-[36px]"
                          >
                            <option value="">In</option>
                            {TIME_SLOTS.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                        </div>

                        <div className="relative" onClick={e => e.stopPropagation()}>
                          <select
                            value={entry.clock_out || ''}
                            onChange={e => updateEntry(entry.id, 'clock_out', e.target.value)}
                            aria-label={`Clock out time for ${entry.crew_name}`}
                            className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text min-h-[36px]"
                          >
                            <option value="">Out</option>
                            {TIME_SLOTS.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                        </div>

                        <div className="relative" onClick={e => e.stopPropagation()}>
                          <select
                            value={entry.supervisor_id || ''}
                            onChange={e => updateEntry(entry.id, 'supervisor_id', e.target.value)}
                            aria-label={`Supervisor for ${entry.crew_name}`}
                            className="appearance-none bg-surface-alt border border-border rounded px-2 pr-6 py-1 text-xs text-text min-h-[36px]"
                          >
                            <option value="">Supervisor</option>
                            {supervisors.map(s => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                          <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted pointer-events-none" />
                        </div>

                        {entry.clock_in && entry.clock_out && (() => {
                          const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);
                          return (
                            <span className="text-xs text-muted px-2 py-1 bg-surface-alt rounded-lg min-h-[36px] flex items-center">
                              {hrs.total.toFixed(1)}h
                            </span>
                          );
                        })()}

                        <button
                          onClick={e => { e.stopPropagation(); togglePerDiem(entry); }}
                          aria-label={`Toggle per diem for ${entry.crew_name}`}
                          aria-pressed={!!entry.per_diem}
                          className={`text-xs px-2.5 py-1 rounded-lg min-h-[36px] transition-all duration-200 ${
                            entry.per_diem ? 'bg-primary/20 text-primary' : 'bg-surface-alt text-muted hover:text-text'
                          }`}
                        >
                          Per Diem
                        </button>

                        {entry.per_diem > 0 ? (
                          <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
                            <span className="text-xs text-muted">$</span>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              placeholder="75"
                              defaultValue={entry.per_diem}
                              onBlur={e => {
                                const val = parseFloat(e.target.value) || 75;
                                updateEntry(entry.id, 'per_diem', val);
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                              }}
                              aria-label={`Per diem amount for ${entry.crew_name}`}
                              className="w-16 bg-surface-alt border border-border rounded px-2 py-1 text-xs text-text focus:border-primary focus:outline-none"
                            />
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => removeEntry(entry.id)}
                    aria-label={`Remove ${entry.crew_name} from lineup`}
                    className="text-error/50 hover:text-error shrink-0 min-w-[48px] min-h-[48px] flex items-center justify-center transition-colors duration-150"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Action menu when tapped */}
                {isSelected && (
                  <div className="mt-3 pt-3 border-t border-border flex flex-wrap gap-2">
                    <button
                      onClick={() => setShowTransferModal(entry.id)}
                      className="inline-flex items-center gap-1.5 bg-financial/15 text-financial px-3 py-2 rounded-xl text-xs font-medium hover:bg-financial/25 min-h-[40px] active:scale-95 transition-all"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Move to another crew
                    </button>
                    <button
                      onClick={() => togglePerDiem(entry)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium min-h-[40px] active:scale-95 transition-all ${
                        entry.per_diem ? 'bg-primary/15 text-primary' : 'bg-surface-alt text-muted border border-border'
                      }`}
                    >
                      {entry.per_diem ? 'Remove Per Diem' : 'Add Per Diem'}
                    </button>
                    {entry.per_diem > 0 ? (
                      <div className="inline-flex items-center gap-1">
                        <span className="text-xs text-muted">$</span>
                        <input
                          type="number"
                          step="1"
                          min="1"
                          placeholder="75"
                          defaultValue={entry.per_diem}
                          onBlur={e => {
                            const val = parseFloat(e.target.value) || 75;
                            updateEntry(entry.id, 'per_diem', val);
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          aria-label={`Per diem amount for ${entry.crew_name}`}
                          className="w-16 bg-surface-alt border border-border rounded px-2 py-1 text-xs text-text focus:border-primary focus:outline-none"
                        />
                      </div>
                    ) : null}
                    <button
                      onClick={() => removeEntry(entry.id)}
                      className="inline-flex items-center gap-1.5 bg-error/15 text-error px-3 py-2 rounded-xl text-xs font-medium hover:bg-error/25 min-h-[40px] active:scale-95 transition-all"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remove from lineup
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
