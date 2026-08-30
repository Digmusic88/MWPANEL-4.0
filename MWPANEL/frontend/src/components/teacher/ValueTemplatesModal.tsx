import { useEffect, useState } from 'react';
import { Modal, List, Button, Form, Input, InputNumber, Space, Popconfirm, message, Divider } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { gradebookSettingsService, TeacherValueTemplate, ValueRange } from '../../services/gradebookSettingsService';

interface Props {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

export default function ValueTemplatesModal({ open, onClose, onChanged }: Props) {
  const [templates, setTemplates] = useState<TeacherValueTemplate[]>([]);
  const [form] = Form.useForm();

  const load = () => gradebookSettingsService.listTemplates().then(setTemplates).catch(() => message.error('No se pudieron cargar las plantillas'));

  useEffect(() => { if (open) { load(); form.resetFields(); } }, [open]);

  const handleCreate = async () => {
    const values = await form.validateFields();
    const ranges: ValueRange[] = values.ranges || [];
    if (ranges.length === 0) { message.warning('Añade al menos un rango'); return; }
    try {
      await gradebookSettingsService.createTemplate({ name: values.name, ranges });
      message.success('Plantilla creada');
      form.resetFields();
      load();
      onChanged?.();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo crear la plantilla');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await gradebookSettingsService.deleteTemplate(id);
      message.success('Plantilla eliminada');
      load();
      onChanged?.();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo eliminar la plantilla');
    }
  };

  return (
    <Modal title="Plantillas de valores cualitativos" open={open} onCancel={onClose} footer={null} width={560}>
      <List
        dataSource={templates}
        locale={{ emptyText: 'Aún no tienes plantillas' }}
        renderItem={(t) => (
          <List.Item actions={[
            <Popconfirm key="del" title="¿Eliminar esta plantilla?" onConfirm={() => handleDelete(t.id)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>,
          ]}>
            <List.Item.Meta
              title={t.name}
              description={t.ranges.map((r) => `${r.min}-${r.max}: ${r.label}`).join(' · ')}
            />
          </List.Item>
        )}
      />
      <Divider>Nueva plantilla</Divider>
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
          <Input placeholder="ej. Cualitativo básico" />
        </Form.Item>
        <Form.List name="ranges">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Space key={field.key} align="baseline" style={{ display: 'flex', marginBottom: 8 }}>
                  <Form.Item name={[field.name, 'min']} rules={[{ required: true }]} noStyle>
                    <InputNumber placeholder="Min %" style={{ width: 80 }} />
                  </Form.Item>
                  <Form.Item name={[field.name, 'max']} rules={[{ required: true }]} noStyle>
                    <InputNumber placeholder="Max %" style={{ width: 80 }} />
                  </Form.Item>
                  <Form.Item name={[field.name, 'label']} rules={[{ required: true }]} noStyle>
                    <Input placeholder="Etiqueta (ej. Bien hecho)" style={{ width: 220 }} />
                  </Form.Item>
                  <Button danger size="small" onClick={() => remove(field.name)}>Quitar</Button>
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} block>Añadir rango</Button>
            </>
          )}
        </Form.List>
        <Button type="primary" style={{ marginTop: 12 }} onClick={handleCreate} block>Guardar plantilla</Button>
      </Form>
    </Modal>
  );
}
