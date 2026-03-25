import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const job_id = searchParams.get('job_id');
  const supervisor_id = searchParams.get('supervisor_id');

  if (!job_id) {
    return NextResponse.json({ error: 'job_id required' }, { status: 400 });
  }

  const db = getDb();

  if (supervisor_id) {
    // Get pending transfer requests TO this supervisor
    const requests = db.prepare(`
      SELECT tr.*,
        cm.name as crew_member_name, cm.labor_code as crew_member_code,
        from_sup.name as from_supervisor_name,
        to_sup.name as to_supervisor_name
      FROM transfer_requests tr
      JOIN crew_members cm ON tr.crew_member_id = cm.id
      JOIN crew_members from_sup ON tr.from_supervisor_id = from_sup.id
      JOIN crew_members to_sup ON tr.to_supervisor_id = to_sup.id
      WHERE tr.job_id = ? AND tr.to_supervisor_id = ? AND tr.status = 'pending'
      ORDER BY tr.created_at DESC
    `).all(job_id, supervisor_id);
    return NextResponse.json(requests);
  }

  // Get all pending requests for this job
  const requests = db.prepare(`
    SELECT tr.*,
      cm.name as crew_member_name, cm.labor_code as crew_member_code,
      from_sup.name as from_supervisor_name,
      to_sup.name as to_supervisor_name
    FROM transfer_requests tr
    JOIN crew_members cm ON tr.crew_member_id = cm.id
    JOIN crew_members from_sup ON tr.from_supervisor_id = from_sup.id
    JOIN crew_members to_sup ON tr.to_supervisor_id = to_sup.id
    WHERE tr.job_id = ? AND tr.status = 'pending'
    ORDER BY tr.created_at DESC
  `).all(job_id);
  return NextResponse.json(requests);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { job_id, crew_member_id, from_supervisor_id, to_supervisor_id, requested_by, instant } = body;

  if (!job_id || !crew_member_id || !from_supervisor_id || !to_supervisor_id || !requested_by) {
    return NextResponse.json({ error: 'All fields required' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();

  if (instant) {
    // PM/APM/Owner — instant move, no request needed
    // Update all pending lineup entries for this crew member to the new supervisor
    db.prepare(`
      UPDATE lineup_entries SET supervisor_id = ?
      WHERE job_id = ? AND crew_member_id = ? AND supervisor_id = ? AND date >= date('now')
    `).run(to_supervisor_id, job_id, crew_member_id, from_supervisor_id);

    // Record the transfer as already approved
    db.prepare(
      'INSERT INTO transfer_requests (id, job_id, crew_member_id, from_supervisor_id, to_supervisor_id, requested_by, status, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(?))'
    ).run(id, job_id, crew_member_id, from_supervisor_id, to_supervisor_id, requested_by, 'approved', new Date().toISOString());

    return NextResponse.json({ id, status: 'approved', instant: true }, { status: 201 });
  }

  // Create pending transfer request
  db.prepare(
    'INSERT INTO transfer_requests (id, job_id, crew_member_id, from_supervisor_id, to_supervisor_id, requested_by) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, job_id, crew_member_id, from_supervisor_id, to_supervisor_id, requested_by);

  return NextResponse.json({ id, status: 'pending' }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, status } = body;

  if (!id || !['approved', 'denied'].includes(status)) {
    return NextResponse.json({ error: 'id and status (approved/denied) required' }, { status: 400 });
  }

  const db = getDb();

  const request = db.prepare('SELECT * FROM transfer_requests WHERE id = ?').get(id) as {
    id: string; job_id: string; crew_member_id: string;
    from_supervisor_id: string; to_supervisor_id: string;
  } | undefined;

  if (!request) {
    return NextResponse.json({ error: 'Transfer request not found' }, { status: 404 });
  }

  db.prepare(
    'UPDATE transfer_requests SET status = ?, resolved_at = datetime(?) WHERE id = ?'
  ).run(status, new Date().toISOString(), id);

  if (status === 'approved') {
    // Move crew member to the new supervisor in future lineup entries
    db.prepare(`
      UPDATE lineup_entries SET supervisor_id = ?
      WHERE job_id = ? AND crew_member_id = ? AND supervisor_id = ? AND date >= date('now')
    `).run(request.to_supervisor_id, request.job_id, request.crew_member_id, request.from_supervisor_id);
  }

  return NextResponse.json({ success: true, status });
}
