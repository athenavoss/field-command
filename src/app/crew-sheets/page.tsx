'use client';

import { useState, useEffect, useRef } from 'react';
import { useJobs } from '@/lib/job-context';
import { todayStr, formatDate, calcHoursClient } from '@/lib/hooks';
import type { Job, LineupEntryWithCrew, CrewSheetTemplate, FieldMappings } from '@/lib/types';
import { FileText, Download, Users, Upload, Eye, Trash2, Edit3, ChevronDown, Crosshair } from 'lucide-react';
import { useRouter } from 'next/navigation';
import TemplateMappingEditor from '@/components/TemplateMappingEditor';
import VoiceNote from '@/components/VoiceNote';

export default function CrewSheetsPage() {
  const { activeJob } = useJobs();
  const router = useRouter();
  const [date, setDate] = useState(todayStr());
  const [data, setData] = useState<{
    job: Job;
    groups: Record<string, (LineupEntryWithCrew & { signature_data: string | null })[]>;
    entries: (LineupEntryWithCrew & { signature_data: string | null })[];
  } | null>(null);
  const [workSummary, setWorkSummary] = useState('');
  const [generating, setGenerating] = useState(false);

  // Template state
  const [templates, setTemplates] = useState<CrewSheetTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [mappingData, setMappingData] = useState<{
    templateId: string;
    templateName: string;
    mappings: FieldMappings;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!activeJob) return;
    fetch(`/api/crew-sheets?job_id=${activeJob.id}&date=${date}`)
      .then(r => r.json())
      .then(setData);
  }, [activeJob?.id, date]);

  // Load templates — prefer job's assigned template
  useEffect(() => {
    fetch('/api/crew-sheets/templates')
      .then(r => r.json())
      .then((t: CrewSheetTemplate[]) => {
        setTemplates(t);
        if (t.length > 0 && !selectedTemplateId) {
          // If active job has a template assigned, use it; otherwise first template
          const jobTemplate = activeJob?.template_id;
          if (jobTemplate && t.find(tmpl => tmpl.id === jobTemplate)) {
            setSelectedTemplateId(jobTemplate);
          } else {
            setSelectedTemplateId(t[0].id);
          }
        }
      });
  }, [activeJob?.template_id]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', file.name.replace(/\.pdf$/i, ''));

      const res = await fetch('/api/crew-sheets/templates', { method: 'POST', body: formData });
      const result = await res.json();

      if (res.ok) {
        // Refresh templates list then open visual editor
        const tRes = await fetch('/api/crew-sheets/templates');
        setTemplates(await tRes.json());
        router.push(`/crew-sheets/editor/${result.template.id}`);
      } else {
        alert(result.error || 'Upload failed');
      }
    } catch (err) {
      alert('Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleMappingSave = async (mappings: FieldMappings, name: string) => {
    if (!mappingData) return;

    await fetch('/api/crew-sheets/templates', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: mappingData.templateId,
        name,
        field_mappings: mappings,
      }),
    });

    setMappingData(null);
    setSelectedTemplateId(mappingData.templateId);

    // Refresh
    const res = await fetch('/api/crew-sheets/templates');
    setTemplates(await res.json());
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm('Delete this template?')) return;

    await fetch(`/api/crew-sheets/templates?id=${id}`, { method: 'DELETE' });

    const res = await fetch('/api/crew-sheets/templates');
    const updated: CrewSheetTemplate[] = await res.json();
    setTemplates(updated);
    if (selectedTemplateId === id) {
      setSelectedTemplateId(updated.length > 0 ? updated[0].id : null);
    }
  };

  const handleEditMapping = (template: CrewSheetTemplate) => {
    setMappingData({
      templateId: template.id,
      templateName: template.name,
      mappings: JSON.parse(template.field_mappings),
    });
  };

  const handlePreview = async () => {
    if (!selectedTemplateId || !activeJob) return;

    setGeneratingPreview(true);
    try {
      const res = await fetch('/api/crew-sheets/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: selectedTemplateId,
          job_id: activeJob.id,
          date,
        }),
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(url);
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to generate preview');
      }
    } catch {
      alert('Failed to generate preview');
    } finally {
      setGeneratingPreview(false);
    }
  };

  const handleDownloadPreview = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `crew-sheet-${date}.pdf`;
    a.click();
  };

  const generatePDF = async (supervisorId?: string) => {
    setGenerating(true);
    try {
      const { jsPDF } = await import('jspdf');
      const entries = supervisorId
        ? data?.groups[supervisorId] || []
        : data?.entries || [];

      const supervisorName = supervisorId && supervisorId !== 'unassigned'
        ? entries[0]?.supervisor_name || 'Unknown'
        : 'All Crew';

      const doc = new jsPDF('portrait', 'pt', 'letter');
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 40;
      const usable = pageWidth - margin * 2;
      const CREW_PER_PAGE = 18;

      const drawPage = (pageEntries: typeof entries, pageNum: number, totalPages: number) => {
        if (pageNum > 1) doc.addPage();

        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('DAILY CREW SHEET', pageWidth / 2, margin, { align: 'center' });

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        const headerY = margin + 20;
        doc.text(`Client: ${data?.job.client_name || ''}`, margin, headerY);
        doc.text(`Project: ${data?.job.project_id || ''}`, margin, headerY + 14);
        doc.text(`Date: ${formatDate(date)}`, pageWidth - margin, headerY, { align: 'right' });
        doc.text(`Supervisor: ${supervisorName}`, pageWidth - margin, headerY + 14, { align: 'right' });
        doc.text(`Site: ${data?.job.job_site_address || ''}`, margin, headerY + 28);

        if (totalPages > 1) {
          doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, headerY + 28, { align: 'right' });
        }

        const tableY = headerY + 50;
        const colWidths = [30, usable * 0.25, 60, 50, 50, 50, 50, usable * 0.2];
        const headers = ['#', 'Name', 'Code', 'In', 'Out', 'Lunch', 'Hours', 'Signature'];

        doc.setFillColor(28, 37, 48);
        doc.rect(margin, tableY - 12, usable, 18, 'F');
        doc.setTextColor(241, 245, 249);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');

        let xOff = margin;
        headers.forEach((h, i) => {
          doc.text(h, xOff + 4, tableY);
          xOff += colWidths[i];
        });

        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(11);

        pageEntries.forEach((entry, idx) => {
          const rowY = tableY + 20 + idx * 28;
          const hrs = calcHoursClient(entry.clock_in, entry.clock_out, entry.lunch_minutes);

          if (idx % 2 === 0) {
            doc.setFillColor(245, 245, 245);
            doc.rect(margin, rowY - 12, usable, 28, 'F');
          }

          const textY = rowY + 6;
          let x = margin;
          const rowData = [
            String(idx + 1),
            entry.crew_name,
            entry.crew_labor_code,
            entry.clock_in || '',
            entry.clock_out || '',
            `${entry.lunch_minutes}m`,
            hrs.total.toFixed(1) + (hrs.overtime > 0 ? ` (${hrs.overtime.toFixed(1)} OT)` : ''),
          ];

          rowData.forEach((val, i) => {
            doc.text(val, x + 4, textY);
            x += colWidths[i];
          });

          if (entry.signature_data) {
            doc.setFont('courier', 'italic');
            doc.text(entry.signature_data, x + 4, textY);
            doc.setFont('helvetica', 'normal');
          } else {
            doc.setDrawColor(180, 180, 180);
            doc.line(x + 4, textY + 2, x + colWidths[7] - 4, textY + 2);
          }
        });

        if (workSummary && pageNum === totalPages) {
          const summaryY = tableY + 20 + CREW_PER_PAGE * 28 + 20;
          doc.setFontSize(10);
          doc.setFont('helvetica', 'bold');
          doc.text('Work Summary:', margin, summaryY);
          doc.setFont('helvetica', 'normal');
          const lines = doc.splitTextToSize(workSummary, usable);
          doc.text(lines, margin, summaryY + 14);
        }
      };

      const totalPages = Math.ceil(entries.length / CREW_PER_PAGE);
      for (let p = 0; p < totalPages; p++) {
        const pageEntries = entries.slice(p * CREW_PER_PAGE, (p + 1) * CREW_PER_PAGE);
        drawPage(pageEntries, p + 1, totalPages);
      }

      if (entries.length === 0) {
        drawPage([], 1, 1);
      }

      doc.save(`crew-sheet-${supervisorName.replace(/\s+/g, '-')}-${date}.pdf`);
    } finally {
      setGenerating(false);
    }
  };

  if (!activeJob) return <p className="text-muted text-center py-12">Select or create a job first.</p>;

  const supervisorGroups = data?.groups || {};

  // If mapping editor is open, show it
  if (mappingData) {
    return (
      <div className="space-y-4">
        <header className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">Crew Sheets</h2>
        </header>
        <TemplateMappingEditor
          mappings={mappingData.mappings}
          templateId={mappingData.templateId}
          templateName={mappingData.templateName}
          onSave={handleMappingSave}
          onCancel={() => setMappingData(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">Crew Sheets</h2>
        </div>
        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          aria-label="Select date"
          className="bg-surface-alt border border-border rounded-xl px-3 py-2 text-text text-sm focus:border-primary focus:outline-none"
        />
      </header>

      {/* Client Template Section */}
      <section className="bg-surface border border-border rounded-xl p-4 space-y-3" aria-label="Client templates">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted">Client Template</p>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={handleFileUpload}
              className="hidden"
              id="template-upload"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 bg-accent text-white px-3 py-1.5 rounded-lg text-sm hover:bg-accent/80 disabled:opacity-50 min-h-[36px] active:scale-95 transition-all duration-150"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Processing...' : 'Upload Client Template'}
            </button>
          </div>
        </div>

        {templates.length > 0 && (
          <div className="space-y-2">
            {/* Template picker */}
            <div className="relative">
              <select
                value={selectedTemplateId || ''}
                onChange={e => setSelectedTemplateId(e.target.value || null)}
                className="w-full appearance-none bg-surface-alt border border-border rounded-xl px-3 py-2.5 text-text text-sm focus:border-primary focus:outline-none pr-8"
              >
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
            </div>

            {/* Template list with actions */}
            <div className="space-y-1">
              {templates.map(t => {
                const mappings: FieldMappings = JSON.parse(t.field_mappings);
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                      t.id === selectedTemplateId ? 'bg-primary/10 border border-primary/30' : 'bg-surface-alt'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <span className="font-medium text-text truncate block">{t.name}</span>
                      <span className="text-xs text-muted">
                        {mappings.columns.length} columns &middot; {mappings.rows.length} rows
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => router.push(`/crew-sheets/editor/${t.id}`)}
                        className="p-1.5 text-muted hover:text-orange-400 rounded transition-colors"
                        title="Visual editor"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleEditMapping(t)}
                        className="p-1.5 text-muted hover:text-primary rounded transition-colors"
                        title="Edit mappings"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteTemplate(t.id)}
                        className="p-1.5 text-muted hover:text-red-400 rounded transition-colors"
                        title="Delete template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Preview button */}
            <button
              onClick={handlePreview}
              disabled={!selectedTemplateId || generatingPreview}
              className="w-full inline-flex items-center justify-center gap-2 bg-surface-alt text-text border border-border py-2.5 rounded-xl font-medium hover:border-primary disabled:opacity-50 min-h-[48px] active:scale-[0.98] transition-all duration-150"
            >
              <Eye className="w-4 h-4" />
              {generatingPreview ? 'Generating Preview...' : 'Preview Crew Sheet'}
            </button>
          </div>
        )}

        {templates.length === 0 && (
          <p className="text-xs text-muted/60">Upload a client&apos;s crew sheet PDF template. Field positions will be auto-detected.</p>
        )}
      </section>

      {/* Preview iframe */}
      {previewUrl && (
        <section className="bg-surface border border-border rounded-xl overflow-hidden" aria-label="PDF preview">
          <div className="flex items-center justify-between px-4 py-2 border-b border-border">
            <p className="text-sm font-medium text-muted">Preview</p>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadPreview}
                className="inline-flex items-center gap-1.5 text-primary text-sm hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                onClick={() => { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); }}
                className="text-muted hover:text-text text-sm"
              >
                Close
              </button>
            </div>
          </div>
          <iframe
            src={previewUrl}
            className="w-full h-[600px] bg-white"
            title="Crew sheet preview"
          />
        </section>
      )}

      <section className="bg-surface border border-border rounded-xl p-4" aria-label="Work summary">
        <VoiceNote
          value={workSummary}
          onChange={setWorkSummary}
          label="Work Summary (appears at bottom of crew sheet)"
          placeholder="Tap mic to dictate or type today's work activities..."
        />
      </section>

      <div className="space-y-2">
        <button
          onClick={() => generatePDF()}
          disabled={generating}
          className="w-full inline-flex items-center justify-center gap-2 bg-primary text-white py-3 rounded-xl font-medium hover:bg-primary-hover disabled:opacity-50 min-h-[48px] active:scale-[0.98] transition-all duration-150"
        >
          <Download className="w-4 h-4" />
          {generating ? 'Generating...' : 'Generate Full Crew Sheet PDF'}
        </button>

        {Object.entries(supervisorGroups).map(([supId, members]) => (
          <div key={supId} className="bg-surface border border-border rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-muted" />
                <div>
                  <span className="font-medium">
                    {supId === 'unassigned' ? 'Unassigned' : members[0]?.supervisor_name || 'Unknown'}
                  </span>
                  <span className="text-muted text-sm ml-2">({members.length} crew)</span>
                </div>
              </div>
              <button
                onClick={() => generatePDF(supId)}
                disabled={generating}
                className="inline-flex items-center gap-1.5 bg-accent text-white px-4 py-2 rounded-xl text-sm hover:bg-accent/80 disabled:opacity-50 min-h-[48px] active:scale-95 transition-all duration-150"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {members.map(m => (
                <span key={m.id} className="text-xs bg-surface-alt px-2 py-1 rounded text-muted">
                  {m.crew_name} ({m.crew_labor_code})
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
