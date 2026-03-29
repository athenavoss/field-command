export interface Job {
  id: string;
  client_name: string;
  job_site_address: string;
  project_type: string;
  project_id: string;
  is_active: number;
  template_id: string | null;
  created_at: string;
}

export interface TransferRequest {
  id: string;
  job_id: string;
  crew_member_id: string;
  from_supervisor_id: string;
  to_supervisor_id: string;
  requested_by: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
  crew_member_name?: string;
  crew_member_code?: string;
  from_supervisor_name?: string;
  to_supervisor_name?: string;
}

export const ABOVE_THE_LINE = ['SPM', 'PM', 'APM', 'PA', 'RS'];
export const BELOW_THE_LINE = ['MM', 'SL', 'GL'];

export interface CrewMember {
  id: string;
  name: string;
  labor_code: string;
  rate: number | null;
  per_diem_eligible: number;
  signature_data: string | null;
  phone: string | null;
  is_active: number;
  created_at: string;
}

export interface LaborCode {
  code: string;
  title: string;
  default_rate: number;
  hierarchy: number;
}

export interface LineupEntry {
  id: string;
  job_id: string;
  crew_member_id: string;
  date: string;
  checked_in: number;
  clock_in: string | null;
  clock_out: string | null;
  supervisor_id: string | null;
  lunch_minutes: number;
  per_diem: number;
  per_diem_amount: number | null;
  override_on_time: number;
  notes: string | null;
  created_at: string;
}

export interface LineupEntryWithCrew extends LineupEntry {
  crew_name: string;
  crew_labor_code: string;
  crew_rate: number | null;
  supervisor_name: string | null;
  code_hierarchy: number;
  code_default_rate: number;
}

export interface Invoice {
  id: string;
  job_id: string;
  invoice_number: string;
  date_from: string;
  date_to: string;
  subtotal: number;
  total: number;
  notes: string | null;
  status: string;
  created_at: string;
}

export interface InvoiceLineItem {
  id: string;
  invoice_id: string;
  crew_member_id: string;
  description: string;
  regular_hours: number;
  overtime_hours: number;
  rate: number;
  ot_rate: number;
  per_diem_days: number;
  per_diem_rate: number;
  lunch_deductions: number;
  line_total: number;
}

export interface CrewSheetTemplate {
  id: string;
  name: string;
  file_path: string;
  field_mappings: string; // JSON string of FieldMappings
  created_at: string;
}

export interface FieldMapping {
  label: string;       // e.g. 'First Name', 'Last Name', 'Labor Code'
  column: number;      // column index (0-based)
  x: number;           // x coordinate on PDF
  y: number;           // y coordinate on PDF
  width: number;       // cell width
  height: number;      // cell height
}

export interface FieldMappings {
  columns: FieldMapping[];
  rows: { y: number; height: number }[];
  dateField?: { x: number; y: number; format: 'slashes' | 'dashes' | 'blank' };
  headerArea?: { y: number; height: number };
  pageWidth: number;
  pageHeight: number;
}

export type TimeSlot = string; // "06:00", "06:30", etc.

export const TIME_SLOTS: TimeSlot[] = Array.from({ length: 49 }, (_, i) => {
  const hour = Math.floor(i / 2);
  const min = i % 2 === 0 ? '00' : '30';
  return `${hour.toString().padStart(2, '0')}:${min}`;
});

export const HIERARCHY_ORDER = ['SPM', 'PM', 'APM', 'PA', 'RS', 'MM', 'SL', 'GL'];
