import React, { useEffect, useState } from 'react';
import { Modal, Form, Input, Select, DatePicker, message, Row, Col, Space, Button } from 'antd';
import dayjs from 'dayjs';
import apiClient from '@services/apiClient';

const { TextArea } = Input;
const { Option } = Select;

const TASK_STATUS_OPTIONS = [
  { value: 'draft', label: 'Borrador' },
  { value: 'published', label: 'Publicada' },
  { value: 'closed', label: 'Cerrada' },
  { value: 'archived', label: 'Archivada' },
];

export interface EditableTask {
  id: string;
  title: string;
  status: string;
  description?: string;
  teachernotes?: string;
  assignedDate: string;
  dueDate: string;
}

interface StudentLite {
  id: string;
  user?: { profile?: { firstName?: string; lastName?: string } };
  classGroup?: { name?: string };
}

interface EditTaskModalProps {
  open: boolean;
  task: EditableTask | null;
  onClose: () => void;
  onSaved: () => void;
}

const studentLabel = (s: StudentLite) => {
  const p = s.user?.profile;
  const name = `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || s.id;
  return s.classGroup?.name ? `${name} (${s.classGroup.name})` : name;
};

const EditTaskModal: React.FC<EditTaskModalProps> = ({ open, task, onClose, onSaved }) => {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [students, setStudents] = useState<StudentLite[]>([]);

  useEffect(() => {
    if (!open || !task) return;
    form.setFieldsValue({
      title: task.title,
      status: task.status,
      description: task.description,
      teacherNotes: task.teachernotes || '',
      assignedDate: dayjs(task.assignedDate),
      dueDate: dayjs(task.dueDate),
    });
    apiClient.get('/subjects/my-students').then((r) => setStudents(r.data || [])).catch(() => setStudents([]));
    apiClient.get(`/tasks/assigned-students/${task.id}`)
      .then((r) => form.setFieldsValue({ targetStudentIds: r.data || [] }))
      .catch(() => form.setFieldsValue({ targetStudentIds: [] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task]);

  const handleSubmit = async () => {
    if (!task) return;
    let values: any;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSubmitting(true);
    try {
      const updateData: Record<string, any> = {
        title: values.title,
        status: values.status,
        description: values.description,
        assignedDate: dayjs(values.assignedDate).toISOString(),
        dueDate: dayjs(values.dueDate).toISOString(),
        targetStudentIds: values.targetStudentIds || [],
      };
      // Igual que en CreateWorkModal: el DTO usa 'teachernotes' (minúsculas).
      if (values.teacherNotes !== undefined) updateData.teachernotes = values.teacherNotes;

      await apiClient.patch(`/tasks/${task.id}`, updateData);
      message.success('Tarea actualizada');
      onSaved();
      onClose();
    } catch (e: any) {
      const detail = e?.response?.data?.message || 'No se pudo actualizar la tarea';
      message.error(Array.isArray(detail) ? detail.join(', ') : detail);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Editar tarea"
      onCancel={onClose}
      footer={null}
      width={640}
      destroyOnClose
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="title" label="Título" rules={[{ required: true, message: 'El título es requerido' }]}>
              <Input placeholder="Título de la tarea" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="status" label="Estado">
              <Select>
                {TASK_STATUS_OPTIONS.map((o) => (
                  <Option key={o.value} value={o.value}>{o.label}</Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="description" label="Descripción (visible para familias)">
          <TextArea rows={3} />
        </Form.Item>

        <Form.Item name="teacherNotes" label="Notas del profesor (solo para profesores)">
          <TextArea rows={2} />
        </Form.Item>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="assignedDate" label="Fecha de asignación">
              <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="dueDate" label="Fecha de entrega">
              <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="targetStudentIds" label="Alumnos asignados (vacío = toda la clase)">
          <Select mode="multiple" allowClear placeholder="Toda la clase" optionFilterProp="children">
            {students.map((s) => (
              <Option key={s.id} value={s.id}>{studentLabel(s)}</Option>
            ))}
          </Select>
        </Form.Item>

        <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
          <Space>
            <Button onClick={onClose}>Cancelar</Button>
            <Button type="primary" loading={submitting} onClick={handleSubmit}>Actualizar tarea</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default EditTaskModal;
