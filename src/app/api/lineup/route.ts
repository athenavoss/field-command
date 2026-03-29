import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const date = searchParams.get('date');

  if (!job_id || !date) {
    return NextResponse.json({ error: 'job_id and date required' }, { status: 400 });
  }

  const db = getDb();
  const entries = db.prepare(`
    SELECT le.*,
      cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
      sup.name as supervisor_name,
      lc.hierarchy as code_hierarchy, lc.default_rate as code_default_rate
    FROM lineup_entries le
    JOIN crew_members cm ON le.crew_member_id = cm.id
    LEFT JOIN crew_members sup ON le.supervisor_id = sup.id
    LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
    WHERE le.job_id = ? AND le.date = ?
    ORDER BY lc.hierarchy ASC, cm.name ASC
  `).all(job_id, date);

  return NextResponse.json(entries);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { job_id, date, auto_populate } = body;

  if (!job_id || !date) {
    return NextResponse.json({ error: 'job_id and date required' }, { status: 400 });
  }

  const db = getDb();

  if (auto_populate) {
    // Try yesterday's lineup first for auto-population
    const yesterday = new Date(date);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const yesterdayEntries = db.prepare(
      'SELECT crew_member_id, supervisor_id, lunch_minutes, per_diem, per_diem_amount FROM lineup_entries WHERE job_id = ? AND date = ? AND checked_in = 1'
    ).all(job_id, yesterdayStr) as Array<{ crew_member_id: string; supervisor_id: string | null; lunch_minutes: number; per_diem: number; per_diem_amount: number | null }>;

    if (yesterdayEntries.length > 0) {
      const insert = db.prepare(
        'INSERT OR IGNORE INTO lineup_entries (id, job_id, crew_member_id, date, supervisor_id, lunch_minutes, per_diem, per_diem_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      const tx = db.transaction(() => {
        for (const entry of yesterdayEntries) {
          insert.run(uuid(), job_id, entry.crew_member_id, date, entry.supervisor_id, entry.lunch_minutes, entry.per_diem, entry.per_diem_amount);
        }
      });
      tx();
    } else {
      // No yesterday data — fall back to all crew assigned to this job
      const jobCrew = db.prepare(
        'SELECT cm.id as crew_member_id, cm.per_diem_eligible as per_diem, jc.supervisor_id FROM job_crew jc JOIN crew_members cm ON jc.crew_member_id = cm.id WHERE jc.job_id = ? AND cm.is_active = 1'
      ).all(job_id) as Array<{ crew_member_id: string; per_diem: number; supervisor_id: string | null }>;

      const insert = db.prepare(
        'INSERT OR IGNORE INTO lineup_entries (id, job_id, crew_member_id, date, per_diem, supervisor_id) VALUES (?, ?, ?, ?, ?, ?)'
      );
      const tx = db.transaction(() => {
        for (const c of jobCrew) {
          insert.run(uuid(), job_id, c.crew_member_id, date, c.per_diem, c.supervisor_id || null);
        }
      });
      tx();
    }
  }

  // Add specific crew members
  if (body.crew_member_ids) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO lineup_entries (id, job_id, crew_member_id, date) VALUES (?, ?, ?, ?)'
    );
    const tx = db.transaction(() => {
      for (const cmId of body.crew_member_ids) {
        insert.run(uuid(), job_id, cmId, date);
      }
    });
    tx();
  }

  // Return updated lineup
  const entries = db.prepare(`
    SELECT le.*,
      cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
      sup.name as supervisor_name,
      lc.hierarchy as code_hierarchy, lc.default_rate as code_default_rate
    FROM lineup_entries le
    JOIN crew_members cm ON le.crew_member_id = cm.id
    LEFT JOIN crew_members sup ON le.supervisor_id = sup.id
    LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
    WHERE le.job_id = ? AND le.date = ?
    ORDER BY lc.hierarchy ASC, cm.name ASC
  `).all(job_id, date);

  return NextResponse.json(entries);
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, ...fields } = body;

  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

  const db = getDb();

  // Handle bulk updates
  if (body.bulk_ids && Array.isArray(body.bulk_ids)) {
    const { bulk_ids, ...updateFields } = fields;
    const sets = Object.keys(updateFields).map(k => `${k} = ?`).join(', ');
    const vals = Object.values(updateFields);
    const stmt = db.prepare(`UPDATE lineup_entries SET ${sets} WHERE id = ?`);
    const tx = db.transaction(() => {
      for (const bid of bulk_ids as string[]) {
        stmt.run(...vals, bid);
      }
    });
    tx();
    return NextResponse.json({ success: true });
  }

  const sets = Object.keys(fields).map(k => `${k} = ?`).join(', ');
  const vals = Object.values(fields);
  db.prepare(`UPDATE lineup_entries SET ${sets} WHERE id = ?`).run(...vals, id);

  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

  const db = getDb();
  db.prepare('DELETE FROM lineup_entries WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}
