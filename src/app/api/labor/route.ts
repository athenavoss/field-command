import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const date = searchParams.get('date');
  const date_from = searchParams.get('date_from');
  const date_to = searchParams.get('date_to');
  const crew_member_id = searchParams.get('crew_member_id');

  const db = getDb();

  // Weekly view: date range
  if (job_id && date_from && date_to) {
    const entries = db.prepare(`
      SELECT le.*,
        cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
        lc.hierarchy as code_hierarchy, lc.default_rate as code_default_rate, lc.title as code_title
      FROM lineup_entries le
      JOIN crew_members cm ON le.crew_member_id = cm.id
      LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
      WHERE le.job_id = ? AND le.date BETWEEN ? AND ? AND le.checked_in = 1
      ORDER BY lc.hierarchy ASC, cm.name ASC
    `).all(job_id, date_from, date_to);
    return NextResponse.json(entries);
  }

  // Single person timesheet
  if (crew_member_id && date_from && date_to) {
    const entries = db.prepare(`
      SELECT le.*,
        cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
        j.client_name, j.project_id,
        lc.default_rate as code_default_rate, lc.title as code_title
      FROM lineup_entries le
      JOIN crew_members cm ON le.crew_member_id = cm.id
      JOIN jobs j ON le.job_id = j.id
      LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
      WHERE le.crew_member_id = ? AND le.date BETWEEN ? AND ? AND le.checked_in = 1
      ORDER BY le.date ASC
    `).all(crew_member_id, date_from, date_to);
    return NextResponse.json(entries);
  }

  // Single day
  if (job_id && date) {
    const entries = db.prepare(`
      SELECT le.*,
        cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
        lc.hierarchy as code_hierarchy, lc.default_rate as code_default_rate, lc.title as code_title
      FROM lineup_entries le
      JOIN crew_members cm ON le.crew_member_id = cm.id
      LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
      WHERE le.job_id = ? AND le.date = ? AND le.checked_in = 1
      ORDER BY lc.hierarchy ASC, cm.name ASC
    `).all(job_id, date);
    return NextResponse.json(entries);
  }

  return NextResponse.json({ error: 'Invalid query parameters' }, { status: 400 });
}

// OT is WEEKLY (over 40 hours Mon-Sun), NOT daily.
// This function returns total daily hours only — OT is computed at the weekly level.
export function calcHours(clock_in: string | null, clock_out: string | null, lunch_minutes: number): { regular: number; overtime: number; total: number } {
  if (!clock_in || !clock_out) return { regular: 0, overtime: 0, total: 0 };

  const [inH, inM] = clock_in.split(':').map(Number);
  const [outH, outM] = clock_out.split(':').map(Number);
  const totalMinutes = (outH * 60 + outM) - (inH * 60 + inM) - lunch_minutes;
  const totalHours = Math.max(0, totalMinutes / 60);

  return {
    regular: Math.round(totalHours * 100) / 100,
    overtime: 0, // OT determined at weekly level, not per-day
    total: Math.round(totalHours * 100) / 100,
  };
}

// Weekly OT calculation: hours 1-40 regular, 41+ at 1.5x
export function calcWeeklyOTServer(weeklyTotalHours: number): { regular: number; overtime: number } {
  const regular = Math.min(weeklyTotalHours, 40);
  const overtime = Math.max(0, weeklyTotalHours - 40);
  return {
    regular: Math.round(regular * 100) / 100,
    overtime: Math.round(overtime * 100) / 100,
  };
}
