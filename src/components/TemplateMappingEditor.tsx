'use client';

import { useState } from 'react';
import type { FieldMappings, FieldMapping } from '@/lib/types';
import { Check, X, ChevronDown } from 'lucide-react';

const FIELD_OPTIONS = [
  'First Name',
  'Last Name',
  'Full Name',
  'Labor Code',
  'Time-In',
  'Time-Out',
  'Hours',
  'OT Hours',
  'Lunch',
  'Signature',
  'Date',
  'Notes',
  '(skip)',
];

interface Props {
  mappings: FieldMappings;
  templateId: string;
  templateName: string;
  onSave: (mappings: FieldMappings, name: string) => void;
  onCancel: () => void;
}

export default function TemplateMappingEditor({ mappings, templateId, templateName, onSave, onCancel }: Props) {
  const [columns, setColumns] = useState<FieldMapping[]>(mappings.columns);
  const [name, setName] = useState(templateName);
  const [dateFormat, setDateFormat] = useState(mappings.dateField?.format || 'slashes');

  const updateColumn = (idx: number, label: string) => {
    const updated = [...columns];
    updated[idx] = { ...updated[idx], label };
    setColumns(updated);
  };

  const handleSave = () => {
    const updatedMappings: FieldMappings = {
      ...mappings,
      columns,
      dateField: mappings.dateField
        ? { ...mappings.dateField, format: dateFormat }
        : undefined,
    };
    onSave(updatedMappings, name);
  };

  return (
    <div className="bg-surface border border-border rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-text">Confirm Field Mapping</h3>
        <button onClick={onCancel} className="text-muted hover:text-text">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div>
        <label className="text-sm font-medium text-muted block mb-1">Template Name</label>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. SERVPRO Schedule A"
          className="w-full bg-surface-alt border border-border rounded-xl px-3 py-2 text-text text-sm focus:border-primary focus:outline-none"
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-muted">Detected Columns</p>
        <p className="text-xs text-muted/70">Review and correct the detected field mappings below.</p>

        <div className="space-y-1.5">
          {columns.map((col, idx) => (
            <div key={idx} className="flex items-center gap-3 bg-surface-alt rounded-lg px-3 py-2">
              <span className="text-xs text-muted w-20 shrink-0">Column {String.fromCharCode(65 + idx)}</span>
              <span className="text-xs text-muted/60 mr-1">=</span>
              <div className="relative flex-1">
                <select
                  value={col.label}
                  onChange={e => updateColumn(idx, e.target.value)}
                  className="w-full appearance-none bg-surface border border-border rounded-lg px-3 py-1.5 text-sm text-text focus:border-primary focus:outline-none pr-8"
                >
                  {FIELD_OPTIONS.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                  {!FIELD_OPTIONS.includes(col.label) && (
                    <option value={col.label}>{col.label} (detected)</option>
                  )}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
              </div>
              <span className="text-[10px] text-muted/50 w-16 text-right">x:{Math.round(col.x)}</span>
            </div>
          ))}
        </div>
      </div>

      {mappings.dateField && (
        <div>
          <label className="text-sm font-medium text-muted block mb-1">Date Format</label>
          <select
            value={dateFormat}
            onChange={e => setDateFormat(e.target.value as 'slashes' | 'dashes' | 'blank')}
            className="bg-surface-alt border border-border rounded-xl px-3 py-2 text-text text-sm focus:border-primary focus:outline-none"
          >
            <option value="slashes">MM/DD/YYYY</option>
            <option value="dashes">MM-DD-YYYY</option>
            <option value="blank">MM DD YYYY</option>
          </select>
        </div>
      )}

      <div className="text-xs text-muted/60 space-y-1">
        <p>Detected {mappings.rows.length} data rows on template</p>
        <p>Page size: {Math.round(mappings.pageWidth)} x {Math.round(mappings.pageHeight)} pts</p>
        {mappings.headerArea && <p>Header area height: {Math.round(mappings.headerArea.height)} pts</p>}
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleSave}
          className="flex-1 inline-flex items-center justify-center gap-2 bg-primary text-white py-2.5 rounded-xl font-medium hover:bg-primary-hover min-h-[48px] active:scale-[0.98] transition-all duration-150"
        >
          <Check className="w-4 h-4" />
          Save Template
        </button>
        <button
          onClick={onCancel}
          className="px-4 py-2.5 bg-surface-alt text-muted border border-border rounded-xl hover:text-text min-h-[48px] active:scale-95 transition-all duration-150"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
