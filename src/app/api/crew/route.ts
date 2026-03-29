import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');

  const db = getDb();

  if (job_id) {
    // Return crew assigned to this job
    const crew = db.prepare(`
      SELECT cm.*, lc.title as code_title, lc.default_rate, lc.hierarchy, jc.supervisor_id
      FROM crew_members cm
      JOIN job_crew jc ON jc.crew_member_id = cm.id
      LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
      WHERE jc.job_id = ? AND cm.is_active = 1
      ORDER BY lc.hierarchy ASC, cm.name ASC
    `).all(job_id);
    return NextResponse.json(crew);
  }

  // Return all active crew (global roster, for backend use)
  const crew = db.prepare(`
    SELECT cm.*, lc.title as code_title, lc.default_rate, lc.hierarchy
    FROM crew_members cm
    LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
    WHERE cm.is_active = 1
    ORDER BY lc.hierarchy ASC, cm.name ASC
  `).all();
  return NextResponse.json(crew);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, labor_code, rate, phone, per_diem_eligible, signature_data, job_id, supervisor_id } = body;

  if (!name) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  db.prepare(
    'INSERT INTO crew_members (id, name, labor_code, rate, phone, per_diem_eligible, signature_data) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name, labor_code || 'GL', rate || null, phone || null, per_diem_eligible ? 1 : 0, signature_data || null);

  // If job_id provided, also assign to that job
  if (job_id) {
    db.prepare(
      'INSERT OR IGNORE INTO job_crew (id, job_id, crew_member_id, supervisor_id) VALUES (?, ?, ?, ?)'
    ).run(uuid(), job_id, id, supervisor_id || null);
  }

  const member = db.prepare('SELECT * FROM crew_members WHERE id = ?').get(id);
  return NextResponse.json(member, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, ...fields } = body;
  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

  const db = getDb();
  const sets = Object.keys(fields).map(k => `${k} = ?`).join(', ');
  const vals = Object.values(fields);
  db.prepare(`UPDATE crew_members SET ${sets} WHERE id = ?`).run(...vals, id);

  const member = db.prepare('SELECT * FROM crew_members WHERE id = ?').get(id);
  return NextResponse.json(member);
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

  const db = getDb();
  db.prepare('UPDATE crew_members SET is_active = 0 WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}
