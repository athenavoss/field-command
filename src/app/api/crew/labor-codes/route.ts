import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function GET() {
  const db = getDb();
  const codes = db.prepare('SELECT * FROM labor_codes ORDER BY hierarchy ASC').all();
  return NextResponse.json(codes);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { code, title, default_rate, hierarchy } = body;

  if (!code || !title) {
    return NextResponse.json({ error: 'Code and title required' }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    'INSERT OR REPLACE INTO labor_codes (code, title, default_rate, hierarchy) VALUES (?, ?, ?, ?)'
  ).run(code, title, default_rate || 0, hierarchy || 99);

  return NextResponse.json({ success: true }, { status: 201 });
}
