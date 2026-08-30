import { useEffect, useState } from 'react';
import { Modal, Tabs, Form, InputNumber, Input, Button, Space, Select, message, Empty } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { gradebookSettingsService, ColorRange, TeacherValueTemplate } from '../../services/gradebookSettingsService';
import ValueTemplatesModal from './ValueTemplatesModal';

interface Props {
  open: boolean;
  onClose: () => void;
  columnType: 'activity' | 'task';
  columnId: string;
  columnName: string;
  onSaved?: () => void;
}

export default function ColumnConditionalSettingsModal({ open, onClose, columnType, columnId, columnName, onSaved }: Props) {
  const [colorRanges, setColorRanges] = useState<ColorRange[]>([]);
  const [valueTemplateId, setValueTemplateId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TeacherValueTemplate[]>([]);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const loadTemplates = () => gradebookSettingsService.listTemplates().then(setTemplates);

  useEffect(() => {
    if (!open) return;
    loadTemplates();
    gradebookSettingsService.getForColumns([{ columnType, columnId }]).then((map) => {
      const current = map[`${columnType}:${columnId}`];
      setColorRanges(current?.colorRanges || []);
      setValueTemplateId(current?.valueTemplateId || null);
    });
  }, [open, columnType, columnId]);

  const handleSave = async () => {
    try {
      await gradebookSettingsService.upsertColumnSettings(columnType, columnId, {
        colorRanges: colorRanges.length ? colorRanges : null,
        valueTemplateId,
      });
      message.success('Configuración guardada');
      onSaved?.();
      onClose();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar la configuración de la columna');
    }
  };

  const updateRange = (idx: number, patch: Partial<ColorRange>) =>
    setColorRanges((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  return (
    <Modal title={`Configurar columna: ${columnName}`} open={open} onCancel={onClose} onOk={handleSave} okText="Guardar" width={520}>
      <Tabs
        items={[
          {
            key: 'colors',
            label: 'Colores por rango',
            children: (
              <>
                {colorRanges.length === 0 && <Empty description="Sin colores condicionales (fondo neutro)" style={{ marginBottom: 12 }} />}
                {colorRanges.map((r, idx) => (
                  <Space key={idx} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                    <InputNumber value={r.min} onChange={(v) => updateRange(idx, { min: v ?? 0 })} placeholder="Min %" style={{ width: 80 }} />
                    <InputNumber value={r.max} onChange={(v) => updateRange(idx, { max: v ?? 100 })} placeholder="Max %" style={{ width: 80 }} />
                    <Input type="color" value={r.color} onChange={(e) => updateRange(idx, { color: e.target.value })} style={{ width: 60 }} />
                    <Button danger size="small" onClick={() => setColorRanges((prev) => prev.filter((_, i) => i !== idx))}>Quitar</Button>
                  </Space>
                ))}
                <Button type="dashed" icon={<PlusOutlined />} block
                  onClick={() => setColorRanges((prev) => [...prev, { min: 0, max: 100, color: '#52c41a' }])}>
                  Añadir rango de color
                </Button>
              </>
            ),
          },
          {
            key: 'values',
            label: 'Valor cualitativo',
            children: (
              <Form layout="vertical">
                <Form.Item label="Plantilla">
                  <Select
                    allowClear
                    placeholder="Sin plantilla (mostrar el número)"
                    value={valueTemplateId ?? undefined}
                    onChange={(v) => setValueTemplateId(v ?? null)}
                    options={templates.map((t) => ({ value: t.id, label: t.name }))}
                  />
                </Form.Item>
                <Button onClick={() => setTemplatesModalOpen(true)}>Gestionar plantillas</Button>
              </Form>
            ),
          },
        ]}
      />
      <ValueTemplatesModal open={templatesModalOpen} onClose={() => setTemplatesModalOpen(false)} onChanged={loadTemplates} />
    </Modal>
  );
}
