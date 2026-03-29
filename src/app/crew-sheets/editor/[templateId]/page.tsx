'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import TemplateEditor from '@/components/TemplateEditor';
import type { CrewSheetTemplate, FieldMappings } from '@/lib/types';

export default function EditorPage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = use(params);
  const router = useRouter();
  const [template, setTemplate] = useState<CrewSheetTemplate | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/crew-sheets/templates')
      .then(r => r.json())
      .then((templates: CrewSheetTemplate[]) => {
        const t = templates.find(t => t.id === templateId);
        setTemplate(t || null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [templateId]);

  const handleSave = async (mappings: FieldMappings) => {
    await fetch('/api/crew-sheets/templates', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: templateId,
        field_mappings: mappings,
      }),
    });
    router.push('/crew-sheets');
  };

  const handleBack = () => {
    router.push('/crew-sheets');
  };

  if (loading) {
    return (
      <div style={{
        backgroundColor: '#0F1419',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#94A3B8',
        fontSize: '14px',
      }}>
        Loading template...
      </div>
    );
  }

  if (!template) {
    return (
      <div style={{
        backgroundColor: '#0F1419',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '12px',
      }}>
        <p style={{ color: '#EF4444', fontSize: '14px' }}>Template not found</p>
        <button
          onClick={handleBack}
          style={{
            backgroundColor: '#2A3544',
            color: '#F1F5F9',
            border: 'none',
            padding: '8px 16px',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          Back to Crew Sheets
        </button>
      </div>
    );
  }

  return (
    <TemplateEditor
      templateId={templateId}
      templateName={template.name}
      onSave={handleSave}
      onBack={handleBack}
    />
  );
}
