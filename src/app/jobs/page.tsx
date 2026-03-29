'use client';

import { useState, useEffect, useCallback } from 'react';
import { useJobs } from '@/lib/job-context';
import { useFetch } from '@/lib/hooks';
import type { CrewMember, CrewSheetTemplate } from '@/lib/types';
import { ABOVE_THE_LINE, BELOW_THE_LINE } from '@/lib/types';
import {
  Briefcase, Plus, Pencil, Trash2, UserPlus, ChevronDown, ChevronUp,
  Users, X, Shield, HardHat,
} from 'lucide-react';

const PROJECT_TYPES = ['Water', 'Fire', 'Mold', 'Storm', 'Contents', 'Rebuild', 'Biohazard', 'Emergency Response', 'Other'];
const ROLE_LABELS: Record<string, string> = {
  SPM: 'Senior PM', PM: 'Project Manager', APM: 'Asst. PM', PA: 'Project Admin',
  RS: 'Restoration Sup.', MM: 'Moisture Mapper', SL: 'Sub Lead', GL: 'General Labor',
};

export default function JobSetupPage() {
  const { jobs, activeJob, setActiveJobId, refreshJobs } = useJobs();
  const [showJobForm, setShowJobForm] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);

  const deleteJob = async (id: string) => {
    if (!confirm('Are you sure you want to delete this job? This action cannot be undone.')) return;
    await fetch('/api/jobs', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_active: 0 }),
    });
    await refreshJobs();
  };

  const toggleExpand = (jobId: string) => {
    setExpandedJobId(prev => prev === jobId ? null : jobId);
  };

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">Job Setup</h2>
        </div>
        <button
          onClick={() => setShowJobForm(true)}
          className="inline-flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-primary-hover active:scale-95 transition-all duration-150 min-h-[48px]"
        >
          <Plus className="w-4 h-4" />
          New Job
        </button>
      </header>

      {showJobForm && (
        <JobForm
          onClose={() => setShowJobForm(false)}
          onSave={async () => { await refreshJobs(); setShowJobForm(false); }}
        />
      )}

      {/* Active Jobs */}
      <section aria-label="Jobs list" className="space-y-2">
        {jobs.map(job => {
          const isActive = activeJob?.id === job.id;
          const isExpanded = expandedJobId === job.id;
          return (
            <div key={job.id} className="space-y-0">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveJobId(job.id)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveJobId(job.id); }}}
                className={`p-4 rounded-xl border cursor-pointer transition-all duration-200 hover:-translate-y-0.5 shadow-[0_2px_8px_rgba(0,0,0,0.3)] ${
                  isActive
                    ? 'bg-surface border-primary/30'
                    : 'bg-surface border-border hover:border-muted'
                } ${isExpanded ? 'rounded-b-none' : ''}`}
              >
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    {isActive && (
                      <span className="w-2.5 h-2.5 rounded-full bg-success shrink-0 animate-pulse" aria-label="Active job" />
                    )}
                    <div>
                      <h3 className="font-semibold">{job.client_name}</h3>
                      <p className="text-muted text-sm">{job.job_site_address}</p>
                    </div>
                  </div>
                  <div className="text-right flex items-start gap-2">
                    <div>
                      <span className="text-xs bg-surface-alt px-2 py-1 rounded">{job.project_id}</span>
                      <p className="text-muted text-xs mt-1">{job.project_type}</p>
                    </div>
                    <button
                      onClick={e => { e.stopPropagation(); toggleExpand(job.id); }}
                      aria-label={`${isExpanded ? 'Hide' : 'Show'} crew for ${job.client_name}`}
                      className="text-muted hover:text-text p-1 min-w-[36px] min-h-[36px] flex items-center justify-center transition-colors duration-150"
                    >
                      <Users className="w-4 h-4" />
                      {isExpanded ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); deleteJob(job.id); }}
                      aria-label={`Delete ${job.client_name}`}
                      className="text-error/50 hover:text-error p-1 min-w-[36px] min-h-[36px] flex items-center justify-center transition-colors duration-150"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {isExpanded && (
                <JobCrewPanel jobId={job.id} />
              )}
            </div>
          );
        })}
        {jobs.length === 0 && (
          <p className="text-muted text-center py-8">No jobs yet. Create one above.</p>
        )}
      </section>
    </div>
  );
}

function JobCrewPanel({ jobId }: { jobId: string }) {
  const [jobCrew, setJobCrew] = useState<(CrewMember & { code_title: string })[]>([]);
  const [allCrew, setAllCrew] = useState<(CrewMember & { code_title: string })[]>([]);
  const [showCrewForm, setShowCrewForm] = useState(false);
  const [showAssignPicker, setShowAssignPicker] = useState(false);
  const [editingCrew, setEditingCrew] = useState<CrewMember | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchJobCrew = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/crew?job_id=${jobId}`);
    const data = await res.json();
    setJobCrew(data);
    setLoading(false);
  }, [jobId]);

  const fetchAllCrew = useCallback(async () => {
    const res = await fetch('/api/crew');
    const data = await res.json();
    setAllCrew(data);
  }, []);

  useEffect(() => { fetchJobCrew(); }, [fetchJobCrew]);

  const openAssignPicker = async () => {
    await fetchAllCrew();
    setShowAssignPicker(true);
  };

  const assignToJob = async (crewMemberIds: string[]) => {
    await fetch('/api/crew/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: jobId, crew_member_ids: crewMemberIds }),
    });
    await fetchJobCrew();
    setShowAssignPicker(false);
  };

  const unassignFromJob = async (crewMemberId: string) => {
    if (!confirm('Remove this crew member from this job?')) return;
    await fetch(`/api/crew/assign?job_id=${jobId}&crew_member_id=${crewMemberId}`, { method: 'DELETE' });
    await fetchJobCrew();
  };

  const jobCrewIds = new Set(jobCrew.map(c => c.id));
  const unassignedCrew = allCrew.filter(c => !jobCrewIds.has(c.id));

  // Split above/below the line
  const aboveLine = jobCrew.filter(c => ABOVE_THE_LINE.includes(c.labor_code));
  const belowLine = jobCrew.filter(c => BELOW_THE_LINE.includes(c.labor_code));

  return (
    <div className="bg-surface border border-t-0 border-border rounded-b-xl p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-muted">Crew ({jobCrew.length})</h4>
        <div className="flex gap-2">
          <button
            onClick={openAssignPicker}
            className="inline-flex items-center gap-1 text-xs bg-surface-alt border border-border text-text px-3 py-1.5 rounded-lg hover:border-muted min-h-[36px] transition-colors duration-150"
          >
            <Users className="w-3 h-3" />
            Assign Existing
          </button>
          <button
            onClick={() => { setEditingCrew(null); setShowCrewForm(true); }}
            className="inline-flex items-center gap-1 text-xs bg-accent text-white px-3 py-1.5 rounded-lg hover:bg-accent/80 min-h-[36px] transition-colors duration-150"
          >
            <UserPlus className="w-3 h-3" />
            Add New
          </button>
        </div>
      </div>

      {showAssignPicker && (
        <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2">
          <h5 className="text-xs font-semibold text-muted">Assign from roster</h5>
          {unassignedCrew.length === 0 ? (
            <p className="text-muted text-xs">All crew already assigned to this job.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {unassignedCrew.map(c => (
                <button
                  key={c.id}
                  onClick={() => assignToJob([c.id])}
                  className="bg-surface border border-border rounded-lg p-2 text-left hover:border-primary text-xs min-h-[40px] transition-colors duration-200"
                >
                  {c.name} <span className="text-muted">({c.labor_code})</span>
                </button>
              ))}
            </div>
          )}
          <button onClick={() => setShowAssignPicker(false)} className="text-muted text-xs hover:text-text">Close</button>
        </div>
      )}

      {showCrewForm && (
        <CrewForm
          member={editingCrew}
          jobId={jobId}
          onClose={() => { setShowCrewForm(false); setEditingCrew(null); }}
          onSave={async () => { await fetchJobCrew(); setShowCrewForm(false); setEditingCrew(null); }}
        />
      )}

      {loading ? (
        <p className="text-muted text-xs py-4 text-center">Loading...</p>
      ) : jobCrew.length === 0 ? (
        <p className="text-muted text-xs py-4 text-center">No crew assigned to this job yet.</p>
      ) : (
        <div className="space-y-4">
          {/* Above the Line — Management */}
          <div>
            <h5 className="text-xs font-semibold text-primary flex items-center gap-1.5 mb-2">
              <Shield className="w-3.5 h-3.5" />
              Management (Above the Line)
            </h5>
            {aboveLine.length === 0 ? (
              <p className="text-muted text-xs py-2 pl-5">No management assigned yet.</p>
            ) : (
              <div className="space-y-1.5" role="list">
                {aboveLine.map(member => (
                  <CrewRow
                    key={member.id}
                    member={member}
                    onEdit={() => { setEditingCrew(member); setShowCrewForm(true); }}
                    onRemove={() => unassignFromJob(member.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Below the Line — Labor */}
          <div>
            <h5 className="text-xs font-semibold text-financial flex items-center gap-1.5 mb-2">
              <HardHat className="w-3.5 h-3.5" />
              Labor (Below the Line)
            </h5>
            {belowLine.length === 0 ? (
              <p className="text-muted text-xs py-2 pl-5">No labor assigned yet.</p>
            ) : (
              <div className="space-y-1.5" role="list">
                {belowLine.map(member => (
                  <CrewRow
                    key={member.id}
                    member={member}
                    onEdit={() => { setEditingCrew(member); setShowCrewForm(true); }}
                    onRemove={() => unassignFromJob(member.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CrewRow({ member, onEdit, onRemove }: { member: CrewMember & { code_title: string }; onEdit: () => void; onRemove: () => void }) {
  return (
    <div role="listitem" className="bg-surface-alt border border-border rounded-lg p-3 flex items-center justify-between">
      <div>
        <span className="font-medium text-sm">{member.name}</span>
        <span className="ml-2 text-xs bg-surface px-2 py-0.5 rounded text-muted">{member.labor_code} &mdash; {ROLE_LABELS[member.labor_code] || member.labor_code}</span>
        {member.rate && <span className="ml-2 text-xs text-primary">${member.rate}/hr</span>}
      </div>
      <div className="flex gap-1">
        <button
          onClick={onEdit}
          aria-label={`Edit ${member.name}`}
          className="text-muted hover:text-text p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center transition-colors duration-150"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onRemove}
          aria-label={`Remove ${member.name} from job`}
          className="text-error/50 hover:text-error p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center transition-colors duration-150"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function JobForm({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  const [form, setForm] = useState({ client_name: '', job_site_address: '', project_type: 'Emergency Response', project_id: '', template_id: '' });
  const { data: templates } = useFetch<CrewSheetTemplate[]>('/api/crew-sheets/templates');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        template_id: form.template_id || null,
      }),
    });
    onSave();
  };

  return (
    <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-xl p-4 space-y-3" aria-label="New job form">
      <h3 className="font-semibold">New Job</h3>
      <input
        placeholder="Client Name"
        value={form.client_name}
        onChange={e => setForm({ ...form, client_name: e.target.value })}
        aria-label="Client name"
        className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
        required
      />
      <input
        placeholder="Job Site Address"
        value={form.job_site_address}
        onChange={e => setForm({ ...form, job_site_address: e.target.value })}
        aria-label="Job site address"
        className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
        required
      />
      <div className="relative">
        <select
          value={form.project_type}
          onChange={e => setForm({ ...form, project_type: e.target.value })}
          aria-label="Project type"
          className="w-full appearance-none bg-surface-alt border border-border rounded-xl px-3 py-3 pr-10 text-text focus:border-primary focus:outline-none"
        >
          {PROJECT_TYPES.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
      </div>
      <input
        placeholder="Project ID"
        value={form.project_id}
        onChange={e => setForm({ ...form, project_id: e.target.value })}
        aria-label="Project ID"
        className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
        required
      />

      {/* Crew Sheet Template Dropdown */}
      <div className="relative">
        <label className="text-xs text-muted block mb-1">Crew Sheet Template</label>
        <select
          value={form.template_id}
          onChange={e => setForm({ ...form, template_id: e.target.value })}
          aria-label="Crew sheet template"
          className="w-full appearance-none bg-surface-alt border border-border rounded-xl px-3 py-3 pr-10 text-text focus:border-primary focus:outline-none"
        >
          <option value="">Generic (Default)</option>
          {templates?.map(t => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <ChevronDown className="absolute right-3 bottom-3 w-4 h-4 text-muted pointer-events-none" />
      </div>

      <div className="flex gap-2">
        <button type="submit" className="bg-primary text-white px-4 py-3 rounded-xl font-medium flex-1 min-h-[48px] hover:bg-primary-hover active:scale-95 transition-all duration-150">
          Create Job
        </button>
        <button type="button" onClick={onClose} className="bg-surface-alt text-muted px-4 py-3 rounded-xl font-medium min-h-[48px] hover:text-text transition-colors duration-200">
          Cancel
        </button>
      </div>
    </form>
  );
}

function CrewForm({ member, jobId, onClose, onSave }: { member: CrewMember | null; jobId: string; onClose: () => void; onSave: () => void }) {
  const [form, setForm] = useState({
    name: member?.name || '',
    labor_code: member?.labor_code || 'GL',
    rate: member?.rate?.toString() || '',
    phone: member?.phone || '',
    per_diem_eligible: member?.per_diem_eligible || 0,
    supervisor_id: '',
  });
  const [supervisors, setSupervisors] = useState<{ id: string; name: string; labor_code: string }[]>([]);

  useEffect(() => {
    fetch(`/api/crew?job_id=${jobId}`)
      .then(r => r.json())
      .then((crew: { id: string; name: string; labor_code: string }[]) => {
        setSupervisors(crew.filter(c => ['SPM', 'PM', 'APM', 'RS'].includes(c.labor_code)));
      });
  }, [jobId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      rate: form.rate ? parseFloat(form.rate) : null,
      per_diem_eligible: form.per_diem_eligible ? 1 : 0,
      supervisor_id: form.supervisor_id || null,
      ...(member ? { id: member.id } : { job_id: jobId }),
    };
    await fetch('/api/crew', {
      method: member ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    onSave();
  };

  const laborCodes = ['SPM', 'PM', 'APM', 'PA', 'RS', 'MM', 'SL', 'GL'];

  return (
    <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-xl p-4 space-y-3 mb-2" aria-label={`${member ? 'Edit' : 'Add'} crew member form`}>
      <h3 className="font-semibold text-sm">{member ? 'Edit' : 'Add'} Crew Member</h3>
      <input
        placeholder="Full Name"
        value={form.name}
        onChange={e => setForm({ ...form, name: e.target.value })}
        aria-label="Full name"
        className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
        required
      />
      <div className="flex gap-3">
        <div className="relative">
          <select
            value={form.labor_code}
            onChange={e => setForm({ ...form, labor_code: e.target.value })}
            aria-label="Labor code"
            className="appearance-none bg-surface-alt border border-border rounded-xl px-3 py-3 pr-8 text-text focus:border-primary focus:outline-none"
          >
            <optgroup label="Management (Above the Line)">
              <option value="SPM">SPM — Senior PM</option>
              <option value="PM">PM — Project Manager</option>
              <option value="APM">APM — Asst. PM</option>
              <option value="RS">RS — Restoration Sup.</option>
            </optgroup>
            <optgroup label="Labor (Below the Line)">
              <option value="PA">PA — Project Admin</option>
              <option value="MM">MM — Moisture Mapper</option>
              <option value="SL">SL — Sub Lead</option>
              <option value="GL">GL — General Labor</option>
            </optgroup>
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
        </div>
        <input
          placeholder="Rate ($/hr)"
          type="number"
          step="0.01"
          value={form.rate}
          onChange={e => setForm({ ...form, rate: e.target.value })}
          aria-label="Hourly rate"
          className="flex-1 bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
        />
      </div>
      <input
        placeholder="Phone"
        value={form.phone}
        onChange={e => setForm({ ...form, phone: e.target.value })}
        aria-label="Phone number"
        className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
      />
      {supervisors.length > 0 && (
        <div className="relative">
          <label className="text-xs text-muted block mb-1">Assign to Crew</label>
          <select
            value={form.supervisor_id}
            onChange={e => setForm({ ...form, supervisor_id: e.target.value })}
            aria-label="Assign to crew"
            className="w-full appearance-none bg-surface-alt border border-border rounded-xl px-3 py-3 pr-10 text-text focus:border-primary focus:outline-none"
          >
            <option value="">Unassigned</option>
            {supervisors.map(s => (
              <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.labor_code] || s.labor_code})</option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 bottom-3 w-4 h-4 text-muted pointer-events-none" />
        </div>
      )}
      <label className="flex items-center gap-2 cursor-pointer min-h-[48px]">
        <input
          type="checkbox"
          checked={!!form.per_diem_eligible}
          onChange={e => setForm({ ...form, per_diem_eligible: e.target.checked ? 1 : 0 })}
          className="w-5 h-5 rounded border-border accent-primary"
        />
        <span className="text-sm">Per diem eligible</span>
      </label>
      <div className="flex gap-2">
        <button type="submit" className="bg-primary text-white px-4 py-3 rounded-xl font-medium flex-1 min-h-[48px] hover:bg-primary-hover active:scale-95 transition-all duration-150">
          {member ? 'Update' : 'Add'} Member
        </button>
        <button type="button" onClick={onClose} className="bg-surface-alt text-muted px-4 py-3 rounded-xl font-medium min-h-[48px] hover:text-text transition-colors duration-200">
          Cancel
        </button>
      </div>
    </form>
  );
}
