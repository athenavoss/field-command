import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'crypto';

export async function GET(req: NextRequest) {
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const date = searchParams.get('date');

  if (!job_id || !date) {
    return NextResponse.json({ error: 'job_id and date required' }, { status: 400 });
  }

  const notes = db.prepare(
    'SELECT * FROM daily_notes WHERE job_id = ? AND date = ? ORDER BY created_at ASC'
  ).all(job_id, date);

  return NextResponse.json(notes);
}

export async function POST(req: NextRequest) {
  const db = getDb();
  const { job_id, date, content, author } = await req.json();

  if (!job_id || !date || !content) {
    return NextResponse.json({ error: 'job_id, date, and content required' }, { status: 400 });
  }

  const id = crypto.randomUUID();
  db.prepare(
    'INSERT INTO daily_notes (id, job_id, date, content, author) VALUES (?, ?, ?, ?, ?)'
  ).run(id, job_id, date, content.trim(), author || 'field');

  const note = db.prepare('SELECT * FROM daily_notes WHERE id = ?').get(id);
  return NextResponse.json(note);
}

export async function DELETE(req: NextRequest) {
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'id required' }, { status: 400 });
  }

  db.prepare('DELETE FROM daily_notes WHERE id = ?').run(id);
  return NextResponse.json({ ok: true });
}
