'use client';

import { useState, useEffect } from 'react';
import { useJobs } from '@/lib/job-context';
import { useFetch, formatDate } from '@/lib/hooks';
import type { CrewMember, Invoice } from '@/lib/types';
import { Receipt, Plus, Download } from 'lucide-react';

export default function InvoicingPage() {
  const { activeJob } = useJobs();
  const { data: crew } = useFetch<CrewMember[]>(activeJob ? `/api/crew?job_id=${activeJob.id}` : null, [activeJob?.id]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    invoice_number: '',
    date_from: '',
    date_to: '',
    notes: '',
    selected_crew: [] as string[],
  });
  const [generating, setGenerating] = useState(false);

  const fetchInvoices = async () => {
    if (!activeJob) return;
    const res = await fetch(`/api/invoices?job_id=${activeJob.id}`);
    setInvoices(await res.json());
  };

  useEffect(() => { fetchInvoices(); }, [activeJob?.id]);

  const toggleCrew = (id: string) => {
    setForm(prev => ({
      ...prev,
      selected_crew: prev.selected_crew.includes(id)
        ? prev.selected_crew.filter(c => c !== id)
        : [...prev.selected_crew, id],
    }));
  };

  const selectAllCrew = () => {
    setForm(prev => ({
      ...prev,
      selected_crew: crew?.map(c => c.id) || [],
    }));
  };

  const createInvoice = async () => {
    if (!activeJob || !form.invoice_number || !form.date_from || !form.date_to || form.selected_crew.length === 0) return;
    setGenerating(true);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_id: activeJob.id,
          invoice_number: form.invoice_number,
          date_from: form.date_from,
          date_to: form.date_to,
          notes: form.notes,
          crew_member_ids: form.selected_crew,
        }),
      });
      const result = await res.json();
      await fetchInvoices();
      setShowForm(false);
      generateInvoicePDF(result.id);
    } finally {
      setGenerating(false);
    }
  };

  const generateInvoicePDF = async (invoiceId: string) => {
    const res = await fetch(`/api/invoices?id=${invoiceId}`);
    const { invoice, items } = await res.json() as {
      invoice: Invoice;
      items: Array<{
        crew_member_id: string;
        crew_name: string; labor_code: string; description: string;
        regular_hours: number; overtime_hours: number; rate: number; ot_rate: number;
        per_diem_days: number; per_diem_rate: number; lunch_deductions: number; line_total: number;
      }>;
    };

    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF('portrait', 'pt', 'letter');
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 40;

    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('INVOICE', pw - margin, margin + 10, { align: 'right' });

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(activeJob?.client_name || '', margin, margin + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(activeJob?.job_site_address || '', margin, margin + 24);
    doc.text(`Project: ${activeJob?.project_id || ''}`, margin, margin + 38);

    doc.setFontSize(10);
    doc.text(`Invoice #: ${invoice.invoice_number}`, pw - margin, margin + 30, { align: 'right' });
    doc.text(`Date: ${formatDate(new Date().toISOString().split('T')[0])}`, pw - margin, margin + 44, { align: 'right' });
    doc.text(`Period: ${formatDate(invoice.date_from)} - ${formatDate(invoice.date_to)}`, pw - margin, margin + 58, { align: 'right' });

    const tableY = margin + 80;
    const cols = [
      { header: 'Description', width: 220 },
      { header: 'Hours/Days', width: 80 },
      { header: 'Rate', width: 80 },
      { header: 'Total', width: 100 },
    ];
    const tableWidth = cols.reduce((sum, c) => sum + c.width, 0);

    // Table header
    doc.setFillColor(28, 37, 48);
    doc.rect(margin, tableY - 12, tableWidth, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');

    let x = margin;
    cols.forEach(col => { doc.text(col.header, x + 4, tableY + 2); x += col.width; });

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);

    // Group items by crew_member_id to visually group them
    let prevCrewId = '';
    let rowY = tableY + 22;
    const rowHeight = 18;

    items.forEach((item, idx) => {
      // Check if we need a new page
      if (rowY + rowHeight > ph - 60) {
        doc.addPage();
        rowY = margin + 20;
      }

      const isNewEmployee = item.crew_member_id !== prevCrewId;
      prevCrewId = item.crew_member_id;

      // Alternate background for visual grouping - light stripe for even groups
      if (idx % 2 === 0) {
        doc.setFillColor(248, 248, 248);
        doc.rect(margin, rowY - 10, tableWidth, rowHeight, 'F');
      }

      // Determine what to show in Hours/Days and Rate columns
      let hoursOrDays = '';
      let rateStr = '';

      if (item.per_diem_days > 0) {
        // Per Diem line
        hoursOrDays = `${item.per_diem_days} days`;
        rateStr = `$${item.per_diem_rate.toFixed(2)}`;
      } else if (item.overtime_hours > 0) {
        // Overtime line
        hoursOrDays = `${item.overtime_hours.toFixed(1)} hrs`;
        rateStr = `$${item.ot_rate.toFixed(2)}`;
      } else {
        // Regular time line
        hoursOrDays = `${item.regular_hours.toFixed(1)} hrs`;
        rateStr = `$${item.rate.toFixed(2)}`;
      }

      // Bold the description for the first line of each employee
      if (isNewEmployee) {
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setFont('helvetica', 'normal');
      }

      x = margin;
      doc.text(item.description, x + 4, rowY + 2);
      doc.setFont('helvetica', 'normal');
      x += cols[0].width;
      doc.text(hoursOrDays, x + 4, rowY + 2);
      x += cols[1].width;
      doc.text(rateStr, x + 4, rowY + 2);
      x += cols[2].width;
      doc.text(`$${item.line_total.toFixed(2)}`, x + 4, rowY + 2);

      rowY += rowHeight;
    });

    // Total line
    const totY = rowY + 10;
    doc.setDrawColor(28, 37, 48);
    doc.line(margin, totY - 10, margin + tableWidth, totY - 10);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('TOTAL:', margin + tableWidth - 170, totY + 4);
    doc.text(`$${invoice.total.toFixed(2)}`, margin + tableWidth, totY + 4, { align: 'right' });

    if (invoice.notes) {
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text('Notes:', margin, totY + 30);
      const lines = doc.splitTextToSize(invoice.notes, tableWidth);
      doc.text(lines, margin, totY + 42);
    }

    doc.save(`invoice-${invoice.invoice_number}-${invoice.date_from}.pdf`);
  };

  if (!activeJob) return <p className="text-muted text-center py-12">Select or create a job first.</p>;

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Receipt className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">Invoicing</h2>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="inline-flex items-center gap-1.5 bg-primary text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-primary-hover active:scale-95 transition-all duration-150 min-h-[48px]"
        >
          <Plus className="w-4 h-4" />
          New Invoice
        </button>
      </header>

      {showForm && (
        <form
          onSubmit={e => { e.preventDefault(); createInvoice(); }}
          className="bg-surface border border-border rounded-xl p-4 space-y-4"
          aria-label="Create invoice form"
        >
          <h3 className="font-semibold">Create Invoice</h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Invoice #"
              value={form.invoice_number}
              onChange={e => setForm({ ...form, invoice_number: e.target.value })}
              aria-label="Invoice number"
              className="col-span-2 bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none"
              required
            />
            <div>
              <label htmlFor="inv-from" className="text-xs text-muted">From</label>
              <input
                id="inv-from"
                type="date"
                value={form.date_from}
                onChange={e => setForm({ ...form, date_from: e.target.value })}
                className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text focus:border-primary focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="inv-to" className="text-xs text-muted">To</label>
              <input
                id="inv-to"
                type="date"
                value={form.date_to}
                onChange={e => setForm({ ...form, date_to: e.target.value })}
                className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text focus:border-primary focus:outline-none"
                required
              />
            </div>
          </div>

          <textarea
            placeholder="Notes"
            value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })}
            aria-label="Invoice notes"
            className="w-full bg-surface-alt border border-border rounded-xl px-3 py-3 text-text placeholder:text-muted/50 focus:border-primary focus:outline-none resize-none h-16"
          />

          <fieldset>
            <div className="flex items-center justify-between mb-2">
              <legend className="text-sm font-medium">Select Laborers</legend>
              <button type="button" onClick={selectAllCrew} className="text-primary text-sm hover:underline">Select All</button>
            </div>
            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {crew?.map(c => (
                <label
                  key={c.id}
                  className={`flex items-center gap-2 p-2 rounded-xl cursor-pointer border min-h-[48px] transition-colors duration-150 ${
                    form.selected_crew.includes(c.id) ? 'border-primary bg-primary/10' : 'border-border bg-surface-alt'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.selected_crew.includes(c.id)}
                    onChange={() => toggleCrew(c.id)}
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="text-sm">{c.name}</span>
                  <span className="text-xs text-muted">({c.labor_code})</span>
                </label>
              ))}
            </div>
          </fieldset>

          <p className="text-xs text-muted">Per diem rates are set per-employee on the daily lineup.</p>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={generating}
              className="bg-primary text-white px-4 py-3 rounded-xl font-medium flex-1 disabled:opacity-50 min-h-[48px] hover:bg-primary-hover active:scale-95 transition-all duration-150"
            >
              {generating ? 'Generating...' : 'Create & Download Invoice'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="bg-surface-alt text-muted px-4 py-3 rounded-xl font-medium min-h-[48px] hover:text-text transition-colors duration-200"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Existing invoices */}
      <section className="space-y-2" aria-label="Existing invoices" role="list">
        {invoices.map(inv => (
          <div key={inv.id} role="listitem" className="bg-surface border border-border rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="font-medium">#{inv.invoice_number}</span>
              <span className="text-muted text-sm ml-2">
                {formatDate(inv.date_from)} &mdash; {formatDate(inv.date_to)}
              </span>
              <span className={`ml-2 text-xs px-2 py-0.5 rounded ${
                inv.status === 'draft' ? 'bg-financial/20 text-financial' : 'bg-primary/20 text-primary'
              }`}>
                {inv.status}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-semibold text-primary">${inv.total.toFixed(2)}</span>
              <button
                onClick={() => generateInvoicePDF(inv.id)}
                aria-label={`Download invoice ${inv.invoice_number}`}
                className="inline-flex items-center gap-1.5 bg-accent text-white px-3 py-2 rounded-xl text-sm hover:bg-accent/80 active:scale-95 transition-all duration-150 min-h-[48px]"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>
        ))}
        {invoices.length === 0 && !showForm && (
          <p className="text-muted text-center py-8">No invoices yet. Create one above.</p>
        )}
      </section>
    </div>
  );
}
