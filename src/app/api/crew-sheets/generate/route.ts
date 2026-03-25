import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import fs from 'fs';
import type { CrewSheetTemplate, FieldMappings, LineupEntryWithCrew } from '@/lib/types';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const HIERARCHY_ORDER = ['SPM', 'PM', 'APM', 'PA', 'RS', 'MM', 'SL', 'GL'];

function formatMilitaryTime(time: string | null): string {
  if (!time) return '';
  // Already in HH:MM format, ensure military
  const [h, m] = time.split(':').map(Number);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

function calcHours(clockIn: string | null, clockOut: string | null, lunchMinutes: number): string {
  if (!clockIn || !clockOut) return '';
  const [inH, inM] = clockIn.split(':').map(Number);
  const [outH, outM] = clockOut.split(':').map(Number);
  const total = Math.max(0, ((outH * 60 + outM) - (inH * 60 + inM) - lunchMinutes) / 60);
  return total.toFixed(1);
}

function formatDateForField(dateStr: string, format: 'slashes' | 'dashes' | 'blank'): string {
  const [y, m, d] = dateStr.split('-');
  if (format === 'slashes') return `${m}/${d}/${y}`;
  if (format === 'dashes') return `${m}-${d}-${y}`;
  return `${m} ${d} ${y}`;
}

function getFieldValue(
  fieldLabel: string,
  entry: LineupEntryWithCrew & { signature_data: string | null },
): string {
  switch (fieldLabel) {
    case 'First Name': {
      const parts = entry.crew_name.split(' ');
      return parts[0] || '';
    }
    case 'Last Name': {
      const parts = entry.crew_name.split(' ');
      return parts.slice(1).join(' ') || '';
    }
    case 'Full Name':
      return entry.crew_name;
    case 'Labor Code':
      return entry.crew_labor_code;
    case 'Time-In':
      return formatMilitaryTime(entry.clock_in);
    case 'Time-Out':
      return formatMilitaryTime(entry.clock_out);
    case 'Hours':
      return calcHours(entry.clock_in, entry.clock_out, entry.lunch_minutes);
    case 'OT Hours':
      return ''; // OT calculated weekly
    case 'Lunch':
      return entry.lunch_minutes > 0 ? `${entry.lunch_minutes}` : '0';
    case 'Signature':
      return entry.signature_data || '';
    case 'Notes':
      return entry.notes || '';
    default:
      return '';
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { template_id, job_id, date } = body;

    if (!template_id || !job_id || !date) {
      return NextResponse.json({ error: 'template_id, job_id, and date required' }, { status: 400 });
    }

    const db = getDb();

    // Get template
    const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(template_id) as CrewSheetTemplate | undefined;
    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Get lineup data
    const entries = db.prepare(`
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
      ORDER BY lc.hierarchy ASC, cm.name ASC
    `).all(job_id, date) as (LineupEntryWithCrew & { signature_data: string | null })[];

    // Sort by hierarchy
    entries.sort((a, b) => {
      const aIdx = HIERARCHY_ORDER.indexOf(a.crew_labor_code);
      const bIdx = HIERARCHY_ORDER.indexOf(b.crew_labor_code);
      return (aIdx === -1 ? 99 : aIdx) - (bIdx === -1 ? 99 : bIdx);
    });

    // Load template PDF
    if (!fs.existsSync(template.file_path)) {
      return NextResponse.json({ error: 'Template PDF file missing' }, { status: 404 });
    }

    const templatePdfBytes = fs.readFileSync(template.file_path);
    const pdfDoc = await PDFDocument.load(templatePdfBytes);
    const pages = pdfDoc.getPages();
    const page = pages[0];
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const mappings: FieldMappings = JSON.parse(template.field_mappings);

    // Place date if detected
    if (mappings.dateField) {
      const dateText = formatDateForField(date, mappings.dateField.format);
      page.drawText(dateText, {
        x: mappings.dateField.x,
        y: mappings.dateField.y,
        size: 10,
        font,
        color: rgb(0, 0, 0),
      });
    }

    // Fill in crew data row by row
    const maxRows = Math.min(entries.length, mappings.rows.length);
    for (let rowIdx = 0; rowIdx < maxRows; rowIdx++) {
      const entry = entries[rowIdx];
      const row = mappings.rows[rowIdx];

      for (const col of mappings.columns) {
        const value = getFieldValue(col.label, entry);
        if (!value) continue;

        const isSignature = col.label === 'Signature';
        const fontSize = isSignature ? 8 : 9;
        const textFont = isSignature ? font : font;

        // Bottom-center align text in cell
        const textWidth = textFont.widthOfTextAtSize(value, fontSize);
        const cellCenterX = col.x + (col.width - textWidth) / 2;
        // Place at bottom of cell with small padding
        const textY = row.y + 3;

        page.drawText(value, {
          x: Math.max(col.x + 2, cellCenterX),
          y: textY,
          size: fontSize,
          font: textFont,
          color: rgb(0, 0, 0),
        });
      }
    }

    // If more entries than rows, add pages
    if (entries.length > mappings.rows.length && mappings.rows.length > 0) {
      let remaining = entries.slice(mappings.rows.length);
      while (remaining.length > 0) {
        const [newPage] = await pdfDoc.copyPages(pdfDoc, [0]);
        pdfDoc.addPage(newPage);
        const batch = remaining.slice(0, mappings.rows.length);
        remaining = remaining.slice(mappings.rows.length);

        for (let rowIdx = 0; rowIdx < batch.length; rowIdx++) {
          const entry = batch[rowIdx];
          const row = mappings.rows[rowIdx];

          for (const col of mappings.columns) {
            const value = getFieldValue(col.label, entry);
            if (!value) continue;

            const fontSize = col.label === 'Signature' ? 8 : 9;
            const textWidth = font.widthOfTextAtSize(value, fontSize);
            const cellCenterX = col.x + (col.width - textWidth) / 2;

            newPage.drawText(value, {
              x: Math.max(col.x + 2, cellCenterX),
              y: row.y + 3,
              size: fontSize,
              font,
              color: rgb(0, 0, 0),
            });
          }
        }

        if (mappings.dateField) {
          const dateText = formatDateForField(date, mappings.dateField.format);
          newPage.drawText(dateText, {
            x: mappings.dateField.x,
            y: mappings.dateField.y,
            size: 10,
            font,
            color: rgb(0, 0, 0),
          });
        }
      }
    }

    const pdfBytes = await pdfDoc.save();
    const responseBuffer = Buffer.from(pdfBytes);

    return new NextResponse(responseBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="crew-sheet-${date}.pdf"`,
      },
    });
  } catch (err) {
    console.error('Generate error:', err);
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 });
  }
}
