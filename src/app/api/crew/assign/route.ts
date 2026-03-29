import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { job_id, crew_member_ids, supervisor_id } = body;

  if (!job_id || !crew_member_ids || !Array.isArray(crew_member_ids)) {
    return NextResponse.json({ error: 'job_id and crew_member_ids[] required' }, { status: 400 });
  }

  const db = getDb();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO job_crew (id, job_id, crew_member_id, supervisor_id) VALUES (?, ?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const cmId of crew_member_ids) {
      insert.run(uuid(), job_id, cmId, supervisor_id || null);
    }
  });
  tx();

  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const crew_member_id = searchParams.get('crew_member_id');

  if (!job_id || !crew_member_id) {
    return NextResponse.json({ error: 'job_id and crew_member_id required' }, { status: 400 });
  }

  const db = getDb();
  db.prepare('DELETE FROM job_crew WHERE job_id = ? AND crew_member_id = ?').run(job_id, crew_member_id);
  return NextResponse.json({ success: true });
}
