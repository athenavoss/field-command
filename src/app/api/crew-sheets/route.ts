import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import type { LineupEntryWithCrew } from '@/lib/types';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const date = searchParams.get('date');
  const supervisor_id = searchParams.get('supervisor_id');

  if (!job_id || !date) {
    return NextResponse.json({ error: 'job_id and date required' }, { status: 400 });
  }

  const db = getDb();

  let query = `
    SELECT le.*,
      cm.name as crew_name, cm.labor_code as crew_labor_code, cm.rate as crew_rate,
      cm.signature_data,
      sup.name as supervisor_name,
      lc.hierarchy as code_hierarchy, lc.default_rate as code_default_rate
    FROM lineup_entries le
    JOIN crew_members cm ON le.crew_member_id = cm.id
    LEFT JOIN crew_members sup ON le.supervisor_id = sup.id
    LEFT JOIN labor_codes lc ON cm.labor_code = lc.code
    WHERE le.job_id = ? AND le.date = ? AND le.checked_in = 1
  `;
  const params: (string | null)[] = [job_id, date];

  if (supervisor_id) {
    query += ' AND le.supervisor_id = ?';
    params.push(supervisor_id);
  }

  query += ' ORDER BY lc.hierarchy ASC, cm.name ASC';

  const entries = db.prepare(query).all(...params) as (LineupEntryWithCrew & { signature_data: string | null })[];

  // Group by supervisor
  const grouped: Record<string, typeof entries> = {};
  for (const e of entries) {
    const key = e.supervisor_id || 'unassigned';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(e);
  }

  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(job_id);

  return NextResponse.json({ job, groups: grouped, entries });
}
