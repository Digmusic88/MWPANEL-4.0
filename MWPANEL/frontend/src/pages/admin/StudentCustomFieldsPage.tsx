import { useEffect, useState } from 'react';
import { Button, Modal, Form, Input, Select, Switch, InputNumber, Space, message, Popconfirm, Tabs } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ProfileOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';
import { studentExtraDataService, CustomFieldDefinition } from '@services/studentExtraDataService';
import { Page, PageHeader, DataTable } from '@/components/ui';

function DefinitionsTab() {
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomFieldDefinition | null>(null);
  const [form] = Form.useForm();

  const load = async () => {
    setLoading(true);
    try {
      setDefinitions(await studentExtraDataService.listDefinitions());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => { setEditing(null); form.resetFields(); setModalOpen(true); };
  const openEdit = (def: CustomFieldDefinition) => { setEditing(def); form.setFieldsValue(def); setModalOpen(true); };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      await studentExtraDataService.updateDefinition(editing.id, values);
      message.success('Campo actualizado');
    } else {
      await studentExtraDataService.createDefinition(values);
      message.success('Campo creado');
    }
    setModalOpen(false);
    load();
  };

  const handleDelete = async (id: string) => {
    await studentExtraDataService.deleteDefinition(id);
    message.success('Campo eliminado');
    load();
  };

  return (
    <>
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Nuevo campo</Button>
      </div>
      <DataTable
        rowKey="id"
        loading={loading}
        dataSource={definitions}
        showMobileCards={false}
        emptyTitle="Sin campos personalizados"
        emptyDescription="Crea el primer campo personalizado para empezar a usarlo en las fichas de alumno."
        columns={[
          { title: 'Nombre', dataIndex: 'name' },
          { title: 'Clave', dataIndex: 'key' },
          { title: 'Tipo', dataIndex: 'dataType' },
          { title: 'Sensible', dataIndex: 'isSensitive', render: (v) => (v ? 'Sí' : 'No') },
          { title: 'Orden', dataIndex: 'sortOrder' },
          { title: 'Activo', dataIndex: 'isActive', render: (v) => (v ? 'Sí' : 'No') },
          {
            title: 'Acciones',
            render: (_, record) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
                <Popconfirm title="¿Eliminar este campo? Se perderán los valores guardados." onConfirm={() => handleDelete(record.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        title={editing ? 'Editar campo personalizado' : 'Nuevo campo personalizado'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          {!editing && (
            <Form.Item name="key" label="Clave interna" rules={[{ required: true }]}>
              <Input placeholder="ej. altas_capacidades" />
            </Form.Item>
          )}
          <Form.Item name="name" label="Nombre visible" rules={[{ required: true }]}>
            <Input placeholder="ej. Altas capacidades" />
          </Form.Item>
          <Form.Item name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="dataType" label="Tipo de dato" initialValue="text">
            <Select options={[
              { value: 'text', label: 'Texto' },
              { value: 'number', label: 'Número' },
              { value: 'boolean', label: 'Sí/No' },
              { value: 'date', label: 'Fecha' },
              { value: 'select', label: 'Lista de opciones' },
            ]} />
          </Form.Item>
          <Form.Item name="sortOrder" label="Orden" initialValue={0}><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="isSensitive" label="Dato sensible" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function ValuesByClassGroupTab() {
  const [classGroups, setClassGroups] = useState<{ id: string; name: string }[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>();
  const [data, setData] = useState<{ students: any[]; definitions: CustomFieldDefinition[]; valuesByStudent: Record<string, Record<string, string | null>> } | null>(null);
  const [edited, setEdited] = useState<Record<string, Record<string, string | null>>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiClient.get('/class-groups').then((r) => setClassGroups(r.data?.data ?? r.data ?? []));
  }, []);

  const loadGroup = async (classGroupId: string) => {
    setSelectedGroup(classGroupId);
    setLoading(true);
    try {
      const result = await studentExtraDataService.getClassGroupFieldValues(classGroupId);
      setData(result);
      setEdited({});
    } finally {
      setLoading(false);
    }
  };

  const setCell = (studentId: string, fieldId: string, value: string) => {
    setEdited((prev) => ({ ...prev, [studentId]: { ...prev[studentId], [fieldId]: value } }));
  };

  const cellValue = (studentId: string, fieldId: string) =>
    edited[studentId]?.[fieldId] ?? data?.valuesByStudent[studentId]?.[fieldId] ?? '';

  const handleSaveAll = async () => {
    const entries = Object.entries(edited);
    for (const [studentId, fields] of entries) {
      const values = Object.entries(fields).map(([fieldDefinitionId, value]) => ({ fieldDefinitionId, value }));
      if (values.length) await studentExtraDataService.saveStudentFieldValues(studentId, values);
    }
    message.success('Valores guardados');
    setEdited({});
    if (selectedGroup) loadGroup(selectedGroup);
  };

  return (
    <>
      <Space style={{ marginBottom: 16 }}>
        <Select
          placeholder="Selecciona un grupo/clase"
          style={{ width: 280 }}
          options={classGroups.map((g) => ({ value: g.id, label: g.name }))}
          onChange={loadGroup}
          value={selectedGroup}
        />
        <Button type="primary" disabled={!Object.keys(edited).length} onClick={handleSaveAll}>Guardar cambios</Button>
      </Space>
      {data && (
        <DataTable
          rowKey="id"
          loading={loading}
          dataSource={data.students}
          pagination={false}
          showMobileCards={false}
          emptyTitle="Sin alumnos en este grupo"
          columns={[
            { title: 'Alumno', dataIndex: 'fullName', fixed: 'left' },
            ...data.definitions.map((def) => ({
              title: def.name,
              key: def.id,
              render: (_: any, student: any) => (
                <Input
                  size="small"
                  value={cellValue(student.id, def.id)}
                  onChange={(e) => setCell(student.id, def.id, e.target.value)}
                />
              ),
            })),
          ]}
        />
      )}
    </>
  );
}

export default function StudentCustomFieldsPage() {
  return (
    <Page>
      <PageHeader icon={<ProfileOutlined />} title="Campos personalizados del alumno" />
      <Tabs
        defaultActiveKey="definitions"
        items={[
          { key: 'definitions', label: 'Definiciones', children: <DefinitionsTab /> },
          { key: 'values', label: 'Valores por grupo', children: <ValuesByClassGroupTab /> },
        ]}
      />
    </Page>
  );
}
