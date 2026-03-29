'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { FieldMappings, FieldMapping } from '@/lib/types';
import { ArrowLeft, Lock, Move, ArrowUp, ArrowDown, ArrowLeftIcon, ArrowRight, ZoomIn, ZoomOut, RotateCcw, Loader2, List, X } from 'lucide-react';

interface EditorField {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  value: string;
  row?: number;
  col?: number;
}

interface TemplateEditorProps {
  templateId: string;
  templateName: string;
  onSave: (mappings: FieldMappings) => void;
  onBack: () => void;
}

export default function TemplateEditor({ templateId, templateName, onSave, onBack }: TemplateEditorProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fields, setFields] = useState<EditorField[]>([]);
  const [mappings, setMappings] = useState<FieldMappings | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showFieldList, setShowFieldList] = useState(false);
  const [saving, setSaving] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{
    fieldId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Load preview
  useEffect(() => {
    loadPreview();
  }, [templateId]);

  const loadPreview = async (customMappings?: FieldMappings) => {
    setLoading(true);
    setError(null);
    try {
      const body = customMappings ? { field_mappings: customMappings } : {};
      const res = await fetch(`/api/crew-sheets/templates/${templateId}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to load preview');
      }

      const data = await res.json();
      setImageUrl(data.image);
      setMappings(data.mappings);

      // Convert fields to editor fields with IDs
      const editorFields: EditorField[] = data.fields.map((f: EditorField, i: number) => ({
        ...f,
        id: `field-${i}`,
      }));
      setFields(editorFields);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load preview');
    } finally {
      setLoading(false);
    }
  };

  // Get image dimensions for coordinate scaling
  const getScale = useCallback(() => {
    if (!imageRef.current || !mappings) return { scaleX: 1, scaleY: 1 };
    const rect = imageRef.current.getBoundingClientRect();
    const scaleX = rect.width / mappings.pageWidth;
    const scaleY = rect.height / mappings.pageHeight;
    return { scaleX, scaleY };
  }, [mappings]);

  // Drag handlers
  const handlePointerDown = useCallback((e: React.PointerEvent, fieldId: string) => {
    e.preventDefault();
    e.stopPropagation();

    const field = fields.find(f => f.id === fieldId);
    if (!field) return;

    setSelectedFieldId(fieldId);

    dragRef.current = {
      fieldId,
      startX: e.clientX,
      startY: e.clientY,
      origX: field.x,
      origY: field.y,
    };

    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [fields]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    e.preventDefault();

    const { scaleX, scaleY } = getScale();
    if (scaleX === 0 || scaleY === 0) return;

    const dx = (e.clientX - dragRef.current.startX) / scaleX / zoom;
    const dy = (e.clientY - dragRef.current.startY) / scaleY / zoom;

    setFields(prev => prev.map(f =>
      f.id === dragRef.current!.fieldId
        ? { ...f, x: Math.round(dragRef.current!.origX + dx), y: Math.round(dragRef.current!.origY + dy) }
        : f
    ));
  }, [getScale, zoom]);

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  // Nudge selected field
  const nudge = useCallback((dx: number, dy: number) => {
    if (!selectedFieldId) return;
    setFields(prev => prev.map(f =>
      f.id === selectedFieldId
        ? { ...f, x: f.x + dx, y: f.y + dy }
        : f
    ));
  }, [selectedFieldId]);

  // Resize selected field
  const resize = useCallback((dw: number, dh: number) => {
    if (!selectedFieldId) return;
    setFields(prev => prev.map(f =>
      f.id === selectedFieldId
        ? { ...f, width: Math.max(10, f.width + dw), height: Math.max(6, f.height + dh) }
        : f
    ));
  }, [selectedFieldId]);

  // Keyboard nudge
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!selectedFieldId) return;
      switch (e.key) {
        case 'ArrowLeft': e.preventDefault(); nudge(-1, 0); break;
        case 'ArrowRight': e.preventDefault(); nudge(1, 0); break;
        case 'ArrowUp': e.preventDefault(); nudge(0, -1); break;
        case 'ArrowDown': e.preventDefault(); nudge(0, 1); break;
        case 'Escape': setSelectedFieldId(null); break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedFieldId, nudge]);

  // Build updated mappings from field positions
  const buildUpdatedMappings = useCallback((): FieldMappings | null => {
    if (!mappings) return null;

    const updated = { ...mappings };

    // Update column positions from fields
    const colUpdates = new Map<number, { x: number; width: number; height: number }>();
    const rowUpdates = new Map<number, { y: number; height: number }>();

    for (const field of fields) {
      if (field.col !== undefined) {
        // Use the first row's field positions to update column x/width
        if (field.row === 0) {
          colUpdates.set(field.col, { x: field.x, width: field.width, height: field.height });
        }
        // Update row Y from any column
        if (field.row !== undefined) {
          rowUpdates.set(field.row, { y: field.y, height: field.height });
        }
      }
    }

    updated.columns = updated.columns.map((col, i) => {
      const upd = colUpdates.get(i);
      if (upd) {
        return { ...col, x: upd.x, width: upd.width, height: upd.height };
      }
      return col;
    });

    updated.rows = updated.rows.map((row, i) => {
      const upd = rowUpdates.get(i);
      if (upd) {
        return { y: upd.y, height: upd.height };
      }
      return row;
    });

    // Update date field
    const dateField = fields.find(f => f.label === 'Date');
    if (dateField && updated.dateField) {
      updated.dateField = { ...updated.dateField, x: dateField.x, y: dateField.y };
    }

    return updated;
  }, [mappings, fields]);

  const handleSave = async () => {
    const updated = buildUpdatedMappings();
    if (!updated) return;

    setSaving(true);
    try {
      onSave(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshPreview = async () => {
    const updated = buildUpdatedMappings();
    if (updated) {
      await loadPreview(updated);
    }
  };

  const selectedField = fields.find(f => f.id === selectedFieldId);

  if (loading) {
    return (
      <div style={{ backgroundColor: '#0F1419', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#22C55E', margin: '0 auto 12px' }} />
          <p style={{ color: '#94A3B8', fontSize: '14px' }}>Generating preview...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ backgroundColor: '#0F1419', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#EF4444', fontSize: '14px', marginBottom: '12px' }}>{error}</p>
          <button
            onClick={() => loadPreview()}
            style={{ backgroundColor: '#22C55E', color: 'white', padding: '8px 16px', borderRadius: '8px', border: 'none', fontSize: '14px', cursor: 'pointer' }}
          >
            Retry
          </button>
          <button
            onClick={onBack}
            style={{ color: '#94A3B8', padding: '8px 16px', border: 'none', background: 'none', fontSize: '14px', cursor: 'pointer', marginLeft: '8px' }}
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ backgroundColor: '#0F1419', minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative' }}>
      {/* Top bar */}
      <div style={{
        backgroundColor: '#1C2530',
        borderBottom: '1px solid #2A3544',
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={onBack}
            style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '4px', display: 'flex' }}
          >
            <ArrowLeft size={20} />
          </button>
          <span style={{ color: '#F1F5F9', fontSize: '14px', fontWeight: 600 }}>{templateName}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setShowFieldList(!showFieldList)}
            style={{
              background: showFieldList ? '#22C55E' : '#2A3544',
              border: 'none',
              color: showFieldList ? 'white' : '#94A3B8',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
            }}
          >
            <List size={18} />
          </button>
          <button
            onClick={handleRefreshPreview}
            style={{
              background: '#2A3544',
              border: 'none',
              color: '#94A3B8',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
            }}
            title="Refresh preview with current positions"
          >
            <RotateCcw size={18} />
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              backgroundColor: '#22C55E',
              color: 'white',
              border: 'none',
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              opacity: saving ? 0.6 : 1,
            }}
          >
            <Lock size={14} />
            {saving ? 'Saving...' : 'Lock Template'}
          </button>
        </div>
      </div>

      {/* Zoom controls */}
      <div style={{
        position: 'fixed',
        bottom: '80px',
        right: '12px',
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}>
        <button
          onClick={() => setZoom(z => Math.min(3, z + 0.25))}
          style={{
            backgroundColor: '#1C2530',
            border: '1px solid #2A3544',
            color: '#F1F5F9',
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ZoomIn size={18} />
        </button>
        <div style={{
          backgroundColor: '#1C2530',
          border: '1px solid #2A3544',
          color: '#94A3B8',
          width: '40px',
          height: '28px',
          borderRadius: '6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '11px',
        }}>
          {Math.round(zoom * 100)}%
        </div>
        <button
          onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}
          style={{
            backgroundColor: '#1C2530',
            border: '1px solid #2A3544',
            color: '#F1F5F9',
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ZoomOut size={18} />
        </button>
      </div>

      {/* Nudge controls (shown when field selected) */}
      {selectedField && (
        <div style={{
          position: 'fixed',
          bottom: '80px',
          left: '12px',
          zIndex: 40,
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          alignItems: 'center',
        }}>
          <div style={{
            backgroundColor: '#1C2530',
            border: '1px solid #22C55E',
            borderRadius: '8px',
            padding: '6px 8px',
            marginBottom: '4px',
            maxWidth: '120px',
          }}>
            <p style={{ color: '#22C55E', fontSize: '10px', fontWeight: 600, textAlign: 'center', margin: 0 }}>
              {selectedField.label}
            </p>
            <p style={{ color: '#94A3B8', fontSize: '9px', textAlign: 'center', margin: '2px 0 0' }}>
              {selectedField.x}, {selectedField.y}
            </p>
          </div>
          {/* Arrow pad */}
          <button onClick={() => nudge(0, -1)} style={nudgeBtnStyle}><ArrowUp size={16} /></button>
          <div style={{ display: 'flex', gap: '2px' }}>
            <button onClick={() => nudge(-1, 0)} style={nudgeBtnStyle}><ArrowLeftIcon size={16} /></button>
            <button onClick={() => nudge(0, 1)} style={nudgeBtnStyle}><ArrowDown size={16} /></button>
            <button onClick={() => nudge(1, 0)} style={nudgeBtnStyle}><ArrowRight size={16} /></button>
          </div>
          {/* Size controls */}
          <div style={{ display: 'flex', gap: '2px', marginTop: '4px' }}>
            <button onClick={() => resize(-2, 0)} style={{ ...nudgeBtnStyle, fontSize: '10px' }} title="Narrower">W-</button>
            <button onClick={() => resize(2, 0)} style={{ ...nudgeBtnStyle, fontSize: '10px' }} title="Wider">W+</button>
          </div>
        </div>
      )}

      {/* Field list panel */}
      {showFieldList && (
        <div style={{
          position: 'fixed',
          top: '50px',
          right: 0,
          bottom: 0,
          width: '260px',
          backgroundColor: '#1C2530',
          borderLeft: '1px solid #2A3544',
          zIndex: 45,
          overflowY: 'auto',
          padding: '8px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <p style={{ color: '#F1F5F9', fontSize: '13px', fontWeight: 600, margin: 0 }}>Fields ({fields.length})</p>
            <button onClick={() => setShowFieldList(false)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
          {fields.map(f => (
            <button
              key={f.id}
              onClick={() => { setSelectedFieldId(f.id); setShowFieldList(false); }}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '6px 8px',
                marginBottom: '2px',
                borderRadius: '6px',
                border: f.id === selectedFieldId ? '1px solid #22C55E' : '1px solid transparent',
                backgroundColor: f.id === selectedFieldId ? 'rgba(34,197,94,0.1)' : 'transparent',
                color: '#F1F5F9',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              <span style={{ fontWeight: 500 }}>{f.label}</span>
              {f.row !== undefined && <span style={{ color: '#94A3B8' }}> R{f.row + 1}</span>}
              <span style={{ color: '#FF6B2B', marginLeft: '4px' }}>{f.value}</span>
              <br />
              <span style={{ color: '#94A3B8', fontSize: '10px' }}>
                x:{f.x} y:{f.y} w:{f.width} h:{f.height}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Main canvas area */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '12px',
          display: 'flex',
          justifyContent: 'center',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget || e.target === containerRef.current) {
            setSelectedFieldId(null);
          }
        }}
      >
        <div
          style={{
            position: 'relative',
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
            transition: 'transform 0.15s ease',
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {imageUrl && (
            <img
              ref={imageRef}
              src={imageUrl}
              alt="PDF Preview"
              style={{
                display: 'block',
                maxWidth: '100%',
                height: 'auto',
                borderRadius: '4px',
                boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
              }}
              draggable={false}
            />
          )}

          {/* Field overlays */}
          {imageRef.current && mappings && fields.map(field => {
            const { scaleX, scaleY } = getScale();
            const isSelected = field.id === selectedFieldId;

            return (
              <div
                key={field.id}
                onPointerDown={(e) => handlePointerDown(e, field.id)}
                style={{
                  position: 'absolute',
                  left: `${field.x * scaleX}px`,
                  top: `${field.y * scaleY}px`,
                  width: `${field.width * scaleX}px`,
                  height: `${Math.max(field.height, 14) * scaleY}px`,
                  backgroundColor: isSelected ? 'rgba(34,197,94,0.25)' : 'rgba(255,107,43,0.15)',
                  border: isSelected ? '2px solid #22C55E' : '1px solid rgba(255,107,43,0.5)',
                  borderRadius: '2px',
                  cursor: 'move',
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 2px',
                  touchAction: 'none',
                  userSelect: 'none',
                  zIndex: isSelected ? 20 : 10,
                  boxSizing: 'border-box',
                  transition: 'border-color 0.1s, background-color 0.1s',
                }}
              >
                <span style={{
                  fontSize: `${Math.max(8, 9 * scaleY)}px`,
                  color: isSelected ? '#22C55E' : '#FF6B2B',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                  pointerEvents: 'none',
                }}>
                  {field.value}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const nudgeBtnStyle: React.CSSProperties = {
  backgroundColor: '#1C2530',
  border: '1px solid #2A3544',
  color: '#F1F5F9',
  width: '36px',
  height: '36px',
  borderRadius: '8px',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
