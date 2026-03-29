import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { calcHours, calcWeeklyOTServer } from '@/app/api/labor/route';
import type { LineupEntryWithCrew } from '@/lib/types';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const id = searchParams.get('id');

  const db = getDb();

  if (id) {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    const items = db.prepare(`
      SELECT ili.*, cm.name as crew_name, cm.labor_code
      FROM invoice_line_items ili
      JOIN crew_members cm ON ili.crew_member_id = cm.id
      ORDER BY cm.name ASC
    `).all();
    return NextResponse.json({ invoice, items });
  }

  if (job_id) {
    const invoices = db.prepare('SELECT * FROM invoices WHERE job_id = ? ORDER BY created_at DESC').all(job_id);
    return NextResponse.json(invoices);
  }

  return NextResponse.json({ error: 'job_id or id required' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { job_id, crew_member_ids, date_from, date_to, invoice_number, notes } = body;

  if (!job_id || !crew_member_ids?.length || !date_from || !date_to || !invoice_number) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const db = getDb();
  const invoiceId = uuid();

  // Gather hours for each crew member
  const placeholders = crew_member_ids.map(() => '?').join(',');
  const entries = db.prepare(`
    SELECT le.*,
      cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
      lc.default_rate as code_default_rate, lc.hierarchy as code_hierarchy
    FROM lineup_entries le
    JOIN crew_members cm ON le.crew_member_id = cm.id
    LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
    WHERE le.job_id = ? AND le.date BETWEEN ? AND ?
      AND le.crew_member_id IN (${placeholders})
      AND le.checked_in = 1
    ORDER BY cm.name, le.date
  `).all(job_id, date_from, date_to, ...crew_member_ids) as LineupEntryWithCrew[];

  // Group by crew member
  const grouped: Record<string, LineupEntryWithCrew[]> = {};
  for (const e of entries) {
    if (!grouped[e.crew_member_id]) grouped[e.crew_member_id] = [];
    grouped[e.crew_member_id].push(e);
  }

  let subtotal = 0;
  const lineItems: Array<{
    id: string; invoice_id: string; crew_member_id: string; description: string;
    regular_hours: number; overtime_hours: number; rate: number; ot_rate: number;
    per_diem_days: number; per_diem_rate: number; lunch_deductions: number; line_total: number;
  }> = [];

  for (const [cmId, dayEntries] of Object.entries(grouped)) {
    let totalHours = 0;
    let perDiemDays = 0;
    let perDiemTotal = 0;
    let totalLunchDeductions = 0;
    const first = dayEntries[0];
    const rate = first.crew_rate ?? first.code_default_rate ?? 0;
    const otRate = rate * 1.5;
    const label = `${first.crew_name} (${first.crew_labor_code})`;

    for (const entry of dayEntries) {
      const hrs = calcHours(entry.clock_in, entry.clock_out, entry.lunch_minutes);
      totalHours += hrs.total;
      totalLunchDeductions += entry.lunch_minutes / 60;
      // per_diem stores dollar amount (0 = none, >0 = daily rate)
      const pdAmount = (entry.per_diem as number) > 0 ? (entry.per_diem as number) : 0;
      if (pdAmount > 0) {
        perDiemDays++;
        perDiemTotal += pdAmount;
      }
    }

    // Weekly OT: hours 1-40 regular, 41+ overtime
    const { regular: totalReg, overtime: totalOT } = calcWeeklyOTServer(totalHours);

    // Line 1: Regular Time (always include)
    const regTotal = Math.round(totalReg * rate * 100) / 100;
    lineItems.push({
      id: uuid(),
      invoice_id: invoiceId,
      crew_member_id: cmId,
      description: `${label} - Regular Time`,
      regular_hours: Math.round(totalReg * 100) / 100,
      overtime_hours: 0,
      rate,
      ot_rate: 0,
      per_diem_days: 0,
      per_diem_rate: 0,
      lunch_deductions: Math.round(totalLunchDeductions * 100) / 100,
      line_total: regTotal,
    });
    subtotal += regTotal;

    // Line 2: Overtime (only if OT > 0)
    if (totalOT > 0) {
      const otTotal = Math.round(totalOT * otRate * 100) / 100;
      lineItems.push({
        id: uuid(),
        invoice_id: invoiceId,
        crew_member_id: cmId,
        description: `${label} - Overtime`,
        regular_hours: 0,
        overtime_hours: Math.round(totalOT * 100) / 100,
        rate: 0,
        ot_rate: otRate,
        per_diem_days: 0,
        per_diem_rate: 0,
        lunch_deductions: 0,
        line_total: otTotal,
      });
      subtotal += otTotal;
    }

    // Line 3: Per Diem (only if per_diem_days > 0)
    if (perDiemDays > 0) {
      const avgPdRate = Math.round(perDiemTotal / perDiemDays * 100) / 100;
      lineItems.push({
        id: uuid(),
        invoice_id: invoiceId,
        crew_member_id: cmId,
        description: `${label} - Per Diem`,
        regular_hours: 0,
        overtime_hours: 0,
        rate: 0,
        ot_rate: 0,
        per_diem_days: perDiemDays,
        per_diem_rate: avgPdRate,
        lunch_deductions: 0,
        line_total: Math.round(perDiemTotal * 100) / 100,
      });
      subtotal += perDiemTotal;
    }
  }

  const total = Math.round(subtotal * 100) / 100;

  const tx = db.transaction(() => {
    db.prepare(
      'INSERT INTO invoices (id, job_id, invoice_number, date_from, date_to, subtotal, total, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(invoiceId, job_id, invoice_number, date_from, date_to, total, total, notes || null);

    const insertItem = db.prepare(
      'INSERT INTO invoice_line_items (id, invoice_id, crew_member_id, description, regular_hours, overtime_hours, rate, ot_rate, per_diem_days, per_diem_rate, lunch_deductions, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const item of lineItems) {
      insertItem.run(item.id, item.invoice_id, item.crew_member_id, item.description, item.regular_hours, item.overtime_hours, item.rate, item.ot_rate, item.per_diem_days, item.per_diem_rate, item.lunch_deductions, item.line_total);
    }
  });
  tx();

  return NextResponse.json({ id: invoiceId, total, items: lineItems.length }, { status: 201 });
}
