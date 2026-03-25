import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function POST(req: NextRequest) {
  const { job_id, date, clock_out } = await req.json();

  if (!job_id || !date || !clock_out) {
    return NextResponse.json({ error: 'job_id, date, and clock_out required' }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    'UPDATE lineup_entries SET clock_out = ? WHERE job_id = ? AND date = ? AND checked_in = 1 AND clock_out IS NULL'
  ).run(clock_out, job_id, date);

  return NextResponse.json({ success: true });
}
