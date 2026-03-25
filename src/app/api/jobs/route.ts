import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function GET() {
  const db = getDb();
  const jobs = db.prepare('SELECT * FROM jobs WHERE is_active = 1 ORDER BY created_at DESC').all();
  return NextResponse.json(jobs);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { client_name, job_site_address, project_type, project_id, template_id } = body;

  if (!client_name || !job_site_address || !project_type || !project_id) {
    return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  db.prepare(
    'INSERT INTO jobs (id, client_name, job_site_address, project_type, project_id, template_id) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, client_name, job_site_address, project_type, project_id, template_id || null);

  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  return NextResponse.json(job, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, ...fields } = body;
  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

  const db = getDb();
  const sets = Object.keys(fields).map(k => `${k} = ?`).join(', ');
  const vals = Object.values(fields);
  db.prepare(`UPDATE jobs SET ${sets} WHERE id = ?`).run(...vals, id);

  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  return NextResponse.json(job);
}
