import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function POST() {
  const db = getDb();

  // Check if seed data already exists
  const existingJob = db.prepare("SELECT id FROM jobs WHERE project_id = 'KTH-2026-001'").get() as { id: string } | undefined;
  if (existingJob) {
    return NextResponse.json({ message: 'Seed data already exists', job_id: existingJob.id });
  }

  const jobId = uuid();
  // Use local-ish date: try both UTC and local to cover timezone edge cases
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Create the sample job
  db.prepare(
    'INSERT INTO jobs (id, client_name, job_site_address, project_type, project_id) VALUES (?, ?, ?, ?, ?)'
  ).run(jobId, 'SERVPRO Kailua', '75-5968 Alii Dr, Kailua-Kona, HI 96740', 'Water', 'KTH-2026-001');

  // Create 5 sample crew members
  const crewData = [
    { name: 'Jake Kanoa', labor_code: 'PM', rate: 85, per_diem: 1, phone: '808-555-0101' },
    { name: 'Maria Santos', labor_code: 'RS', rate: 65, per_diem: 1, phone: '808-555-0102' },
    { name: 'Derek Lam', labor_code: 'SL', rate: 55, per_diem: 0, phone: '808-555-0103' },
    { name: 'Ana Reyes', labor_code: 'GL', rate: 40, per_diem: 0, phone: '808-555-0104' },
    { name: 'Kai Nakamura', labor_code: 'MM', rate: 50, per_diem: 1, phone: '808-555-0105' },
  ];

  const crewIds: string[] = [];
  const insertCrew = db.prepare(
    'INSERT INTO crew_members (id, name, labor_code, rate, per_diem_eligible, phone) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const insertJobCrew = db.prepare(
    'INSERT OR IGNORE INTO job_crew (id, job_id, crew_member_id) VALUES (?, ?, ?)'
  );

  const insertLineup = db.prepare(
    'INSERT OR IGNORE INTO lineup_entries (id, job_id, crew_member_id, date, checked_in, clock_in, supervisor_id, lunch_minutes, per_diem) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const c of crewData) {
      const id = uuid();
      crewIds.push(id);
      insertCrew.run(id, c.name, c.labor_code, c.rate, c.per_diem, c.phone);
    }

    // Assign all crew to the sample job
    for (const crewId of crewIds) {
      insertJobCrew.run(uuid(), jobId, crewId);
    }

    // Create today's lineup with everyone checked in
    const supervisorId = crewIds[0]; // Jake Kanoa (PM) is supervisor
    for (let i = 0; i < crewIds.length; i++) {
      insertLineup.run(
        uuid(),
        jobId,
        crewIds[i],
        today,
        1,           // checked_in
        '06:00',     // clock_in
        i === 0 ? null : supervisorId,  // PM doesn't need a supervisor
        30,          // lunch_minutes
        crewData[i].per_diem
      );
    }
  });

  tx();

  return NextResponse.json({
    message: 'Seed data created',
    job_id: jobId,
    job_name: 'Kona Tiki Hotel',
    client: 'SERVPRO Kailua',
    crew_count: crewIds.length,
  }, { status: 201 });
}
