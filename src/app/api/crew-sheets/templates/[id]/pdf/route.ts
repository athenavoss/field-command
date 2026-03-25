import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import fs from 'fs';
import type { CrewSheetTemplate } from '@/lib/types';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(id) as CrewSheetTemplate | undefined;

  if (!template || !fs.existsSync(template.file_path)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const pdfBytes = fs.readFileSync(template.file_path);
  return new NextResponse(pdfBytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${template.name}.pdf"`,
    },
  });
}
