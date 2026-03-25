import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { v4 as uuid } from 'uuid';
import path from 'path';
import fs from 'fs';
import type { CrewSheetTemplate, FieldMappings, FieldMapping } from '@/lib/types';

const TEMPLATES_DIR = path.join(process.cwd(), 'data', 'templates');

// Known crew sheet column headers and their variants
const KNOWN_FIELDS: Record<string, string[]> = {
  'First Name': ['first name', 'first', 'fname', 'f. name', 'employee first'],
  'Last Name': ['last name', 'last', 'lname', 'l. name', 'employee last', 'surname'],
  'Full Name': ['name', 'full name', 'employee name', 'crew member', 'worker'],
  'Labor Code': ['labor code', 'code', 'position', 'title', 'labor', 'role', 'classification', 'class'],
  'Time-In': ['time in', 'time-in', 'clock in', 'clock-in', 'start', 'arrival', 'in time', 'start time', 'in'],
  'Time-Out': ['time out', 'time-out', 'clock out', 'clock-out', 'end', 'departure', 'out time', 'end time', 'out'],
  'Hours': ['hours', 'total hours', 'hrs', 'total', 'hours worked', 'reg hours', 'regular hours'],
  'OT Hours': ['ot hours', 'overtime', 'ot', 'overtime hours', 'o.t.'],
  'Lunch': ['lunch', 'break', 'lunch break', 'meal', 'meal break'],
  'Signature': ['signature', 'sig', 'sign', 'employee signature', 'worker signature'],
  'Date': ['date', 'work date', 'day'],
  'Notes': ['notes', 'comments', 'remarks'],
};

function detectFieldLabel(text: string): string | null {
  const lower = text.toLowerCase().trim();
  for (const [label, variants] of Object.entries(KNOWN_FIELDS)) {
    if (variants.some(v => lower === v || lower.includes(v))) {
      return label;
    }
  }
  return null;
}

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function extractPdfTextPositions(pdfBuffer: Buffer): Promise<{ items: PdfTextItem[]; pageWidth: number; pageHeight: number }> {
  // pdf-parse with custom page render to get positions
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse');

  const items: PdfTextItem[] = [];
  let pageWidth = 612; // default letter
  let pageHeight = 792;

  // Use pdf-parse to get basic text, then use pdf-lib for positions
  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const page = pdfDoc.getPage(0);
  const { width, height } = page.getSize();
  pageWidth = width;
  pageHeight = height;

  // Parse with pdf-parse for text content
  const data = await pdfParse(pdfBuffer, {
    pagerender: function (pageData: { getTextContent: () => Promise<{ items: Array<{ str: string; transform: number[]; width: number; height: number }> }> }) {
      return pageData.getTextContent().then(function (textContent: { items: Array<{ str: string; transform: number[]; width: number; height: number }> }) {
        for (const item of textContent.items) {
          if (item.str.trim()) {
            items.push({
              str: item.str.trim(),
              x: item.transform[4],
              y: item.transform[5],
              width: item.width,
              height: item.height || 12,
            });
          }
        }
        return '';
      });
    },
  });

  return { items, pageWidth, pageHeight };
}

function detectFieldMappings(items: PdfTextItem[], pageWidth: number, pageHeight: number): FieldMappings {
  // Sort items by Y position (top to bottom), then X (left to right)
  // PDF coordinates: Y=0 is bottom, so higher Y = higher on page
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);

  // Find header row: row with most recognized field labels
  const yGroups = new Map<number, PdfTextItem[]>();
  const Y_TOLERANCE = 5;

  for (const item of sorted) {
    let foundGroup = false;
    for (const [y] of yGroups) {
      if (Math.abs(item.y - y) < Y_TOLERANCE) {
        yGroups.get(y)!.push(item);
        foundGroup = true;
        break;
      }
    }
    if (!foundGroup) {
      yGroups.set(item.y, [item]);
    }
  }

  // Score each row by how many recognized headers it contains
  let bestHeaderY = 0;
  let bestScore = 0;
  const headerItems: PdfTextItem[] = [];

  for (const [y, groupItems] of yGroups) {
    let score = 0;
    for (const item of groupItems) {
      if (detectFieldLabel(item.str)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestHeaderY = y;
      headerItems.length = 0;
      headerItems.push(...groupItems);
    }
  }

  // Build column mappings from header row
  const columns: FieldMapping[] = [];
  const sortedHeaders = headerItems.sort((a, b) => a.x - b.x);

  for (let i = 0; i < sortedHeaders.length; i++) {
    const item = sortedHeaders[i];
    const label = detectFieldLabel(item.str) || item.str;
    const nextX = i < sortedHeaders.length - 1 ? sortedHeaders[i + 1].x : pageWidth - 20;
    const colWidth = nextX - item.x;

    columns.push({
      label,
      column: i,
      x: item.x,
      y: bestHeaderY,
      width: colWidth,
      height: item.height,
    });
  }

  // Detect data rows below header
  const rows: { y: number; height: number }[] = [];
  const dataYs = [...yGroups.keys()]
    .filter(y => y < bestHeaderY - Y_TOLERANCE)
    .sort((a, b) => b - a); // top to bottom (descending Y)

  // Estimate row height from spacing
  const rowHeight = dataYs.length >= 2 ? Math.abs(dataYs[0] - dataYs[1]) : 20;

  for (const y of dataYs) {
    // Skip rows that are too close to bottom (likely footer)
    if (y < 50) continue;
    rows.push({ y, height: rowHeight });
  }

  // Detect date field
  let dateField: FieldMappings['dateField'] = undefined;
  for (const item of sorted) {
    const lower = item.str.toLowerCase();
    if (lower.includes('date') && item.y > bestHeaderY) {
      // Date is above header (in the title/header area)
      const format = item.str.includes('/') ? 'slashes' : item.str.includes('-') ? 'dashes' : 'blank';
      dateField = { x: item.x + item.width + 5, y: item.y, format };
      break;
    }
  }

  // Header area is everything above the column headers
  const headerArea = { y: bestHeaderY + 20, height: pageHeight - bestHeaderY - 20 };

  return {
    columns,
    rows,
    dateField,
    headerArea,
    pageWidth,
    pageHeight,
  };
}

// GET: list all templates
export async function GET() {
  const db = getDb();
  const templates = db.prepare('SELECT * FROM crew_sheet_templates ORDER BY created_at DESC').all();
  return NextResponse.json(templates);
}

// POST: upload template PDF + detect fields
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const name = formData.get('name') as string | null;

    if (!file) {
      return NextResponse.json({ error: 'PDF file required' }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({ error: 'Only PDF files accepted' }, { status: 400 });
    }

    // Save file
    if (!fs.existsSync(TEMPLATES_DIR)) {
      fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
    }

    const id = uuid();
    const fileName = `${id}.pdf`;
    const filePath = path.join(TEMPLATES_DIR, fileName);
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(filePath, buffer);

    // Extract text positions and detect fields
    const { items, pageWidth, pageHeight } = await extractPdfTextPositions(buffer);
    const mappings = detectFieldMappings(items, pageWidth, pageHeight);

    // Save to DB with detected mappings (user can edit later)
    const db = getDb();
    const templateName = name || file.name.replace(/\.pdf$/i, '');
    db.prepare(
      'INSERT INTO crew_sheet_templates (id, name, file_path, field_mappings) VALUES (?, ?, ?, ?)'
    ).run(id, templateName, filePath, JSON.stringify(mappings));

    const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(id) as CrewSheetTemplate;

    return NextResponse.json({
      template,
      detected: mappings,
      rawItems: items.slice(0, 100), // Send first 100 text items for debugging
    });
  } catch (err) {
    console.error('Template upload error:', err);
    return NextResponse.json({ error: 'Failed to process PDF' }, { status: 500 });
  }
}

// PUT: update template name or field mappings
export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, name, field_mappings } = body;

  if (!id) return NextResponse.json({ error: 'Template ID required' }, { status: 400 });

  const db = getDb();
  const updates: string[] = [];
  const values: (string)[] = [];

  if (name) {
    updates.push('name = ?');
    values.push(name);
  }
  if (field_mappings) {
    updates.push('field_mappings = ?');
    values.push(typeof field_mappings === 'string' ? field_mappings : JSON.stringify(field_mappings));
  }

  if (updates.length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }

  values.push(id);
  db.prepare(`UPDATE crew_sheet_templates SET ${updates.join(', ')} WHERE id = ?`).run(...values);

  const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(id);
  return NextResponse.json(template);
}

// DELETE: remove template
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) return NextResponse.json({ error: 'Template ID required' }, { status: 400 });

  const db = getDb();
  const template = db.prepare('SELECT * FROM crew_sheet_templates WHERE id = ?').get(id) as CrewSheetTemplate | undefined;

  if (template) {
    // Delete PDF file
    try { fs.unlinkSync(template.file_path); } catch { /* ignore */ }
    db.prepare('DELETE FROM crew_sheet_templates WHERE id = ?').run(id);
  }

  return NextResponse.json({ success: true });
}
