import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import type { CrewSheetTemplate, FieldMappings } from '@/lib/types';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const FAKE_CREW = [
  { firstName: 'Marcus', lastName: 'Wilson', code: 'RS', timeIn: '0600', timeOut: '1700' },
  { firstName: 'Tony', lastName: 'Brooks', code: 'GL', timeIn: '0600', timeOut: '1630' },
  { firstName: 'James', lastName: 'Reid', code: 'GL', timeIn: '0630', timeOut: '1630' },
  { firstName: 'DeShawn', lastName: 'Carter', code: 'SL', timeIn: '0600', timeOut: '1700' },
  { firstName: 'Andre', lastName: 'Phillips', code: 'GL', timeIn: '0600', timeOut: '1600' },
];

function buildFieldsFromMappings(mappings: FieldMappings): Array<{
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  value: string;
  row?: number;
  col?: number;
}> {
  const fields: Array<{
    label: string;
    x: number;
    y: number;
    width: number;
    height: number;
    value: string;
    row?: number;
    col?: number;
  }> = [];

  // Header fields
  if (mappings.dateField) {
    fields.push({
      label: 'Date',
      x: mappings.dateField.x,
      y: mappings.dateField.y,
      width: 80,
      height: 12,
      value: '03/25/2026',
    });
  }

  // Data rows
  const rowCount = Math.min(FAKE_CREW.length, mappings.rows.length);
  for (let r = 0; r < rowCount; r++) {
    const crew = FAKE_CREW[r];
    const row = mappings.rows[r];

    for (const col of mappings.columns) {
      let value = '';
      switch (col.label) {
        case 'First Name': value = crew.firstName; break;
        case 'Last Name': value = crew.lastName; break;
        case 'Full Name': value = `${crew.firstName} ${crew.lastName}`; break;
        case 'Labor Code': value = crew.code; break;
        case 'Time-In': value = crew.timeIn; break;
        case 'Time-Out': value = crew.timeOut; break;
        case 'Hours': {
          const inH = parseInt(crew.timeIn.slice(0, 2)) + parseInt(crew.timeIn.slice(2)) / 60;
          const outH = parseInt(crew.timeOut.slice(0, 2)) + parseInt(crew.timeOut.slice(2)) / 60;
          const total = outH - inH - 0.5; // minus lunch
          value = total.toFixed(1);
          break;
        }
        case 'Signature': value = '— signed —'; break;
        default: continue;
      }

      if (value) {
        fields.push({
          label: col.label,
          x: col.x,
          y: row.y,
          width: col.width,
          height: row.height || col.height,
          value,
          row: r,
          col: col.column,
        });
      }
    }
  }

  return fields;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const db = getDb();
    const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(id) as CrewSheetTemplate | undefined;

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    if (!fs.existsSync(template.file_path)) {
      return NextResponse.json({ error: 'Template PDF file not found' }, { status: 404 });
    }

    // Parse existing mappings or use provided overrides
    let body: { field_mappings?: FieldMappings } = {};
    try {
      body = await req.json();
    } catch {
      // No body is fine
    }

    const mappings: FieldMappings = body.field_mappings || JSON.parse(template.field_mappings);
    const fields = buildFieldsFromMappings(mappings);

    // Write fields JSON to temp file
    const fieldsPath = path.join('/tmp', `preview-fields-${Date.now()}.json`);
    const outputPath = path.join('/tmp', `preview-output-${Date.now()}.jpg`);
    const scriptPath = path.join(process.cwd(), 'data', 'scripts', 'preview-template.py');

    fs.writeFileSync(fieldsPath, JSON.stringify({
      fields,
      pageWidth: mappings.pageWidth,
      pageHeight: mappings.pageHeight,
    }));

    try {
      execSync(
        `python3 "${scriptPath}" "${template.file_path}" "${fieldsPath}" "${outputPath}"`,
        { encoding: 'utf-8', timeout: 30000 }
      );

      if (!fs.existsSync(outputPath)) {
        return NextResponse.json({ error: 'Failed to generate preview image' }, { status: 500 });
      }

      const imageBuffer = fs.readFileSync(outputPath);
      const base64 = imageBuffer.toString('base64');

      return NextResponse.json({
        image: `data:image/jpeg;base64,${base64}`,
        fields,
        mappings,
      });
    } finally {
      try { fs.unlinkSync(fieldsPath); } catch { /* */ }
      try { fs.unlinkSync(outputPath); } catch { /* */ }
    }
  } catch (err) {
    console.error('Preview generation error:', err);
    return NextResponse.json({ error: 'Failed to generate preview' }, { status: 500 });
  }
}
