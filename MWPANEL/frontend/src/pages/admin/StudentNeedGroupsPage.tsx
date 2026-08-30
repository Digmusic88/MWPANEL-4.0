import { useEffect, useState } from 'react';
import { Button, Modal, Form, Input, Select, Space, message, Popconfirm, Drawer, Transfer } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, TeamOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';
import { studentExtraDataService, NeedGroup } from '@services/studentExtraDataService';
import { Page, PageHeader, DataTable } from '@/components/ui';

export default function StudentNeedGroupsPage() {
  const [groups, setGroups] = useState<NeedGroup[]>([]);
  const [academicYears, setAcademicYears] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<NeedGroup | null>(null);
  const [form] = Form.useForm();

  const [membersDrawerGroup, setMembersDrawerGroup] = useState<NeedGroup | null>(null);
  const [allStudents, setAllStudents] = useState<{ key: string; title: string }[]>([]);
  const [memberKeys, setMemberKeys] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      setGroups(await studentExtraDataService.listNeedGroups());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    apiClient.get('/academic-years').then((r) => setAcademicYears(r.data?.data ?? r.data ?? []));
    apiClient.get('/students').then((r) => {
      const list = r.data?.data ?? r.data ?? [];
      setAllStudents(list.map((s: any) => ({ key: s.id, title: s.user?.profile?.fullName ?? s.enrollmentNumber })));
    });
  }, []);

  const openCreate = () => { setEditing(null); form.resetFields(); setModalOpen(true); };
  const openEdit = (group: NeedGroup) => { setEditing(group); form.setFieldsValue(group); setModalOpen(true); };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      await studentExtraDataService.updateNeedGroup(editing.id, values);
      message.success('Subgrupo actualizado');
    } else {
      await studentExtraDataService.createNeedGroup(values);
      message.success('Subgrupo creado');
    }
    setModalOpen(false);
    load();
  };

  const handleDelete = async (id: string) => {
    await studentExtraDataService.deleteNeedGroup(id);
    message.success('Subgrupo eliminado');
    load();
  };

  const openMembers = async (group: NeedGroup) => {
    setMembersDrawerGroup(group);
    const members = await studentExtraDataService.listNeedGroupMembers(group.id);
    setMemberKeys(members.map((m: any) => m.studentId));
  };

  const handleMembersChange = async (targetKeys: string[], direction: 'left' | 'right', moved: string[]) => {
    if (!membersDrawerGroup) return;
    if (direction === 'right') await studentExtraDataService.addNeedGroupMembers(membersDrawerGroup.id, moved);
    else for (const studentId of moved) await studentExtraDataService.removeNeedGroupMember(membersDrawerGroup.id, studentId);
    setMemberKeys(targetKeys);
  };

  return (
    <Page>
      <PageHeader icon={<TeamOutlined />} title="Subgrupos de alumnos por necesidad educativa" />
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Nuevo subgrupo</Button>
      </div>
      <DataTable
        rowKey="id"
        loading={loading}
        dataSource={groups}
        showMobileCards={false}
        emptyTitle="Sin subgrupos"
        emptyDescription="Crea un subgrupo (ej. TDAH) para agrupar alumnos con la misma necesidad educativa."
        columns={[
          { title: 'Nombre', dataIndex: 'name' },
          { title: 'Descripción', dataIndex: 'description' },
          { title: 'Activo', dataIndex: 'isActive', render: (v) => (v ? 'Sí' : 'No') },
          {
            title: 'Acciones',
            render: (_, record) => (
              <Space>
                <Button size="small" icon={<TeamOutlined />} onClick={() => openMembers(record)}>Alumnos</Button>
                <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
                <Popconfirm title="¿Eliminar este subgrupo?" onConfirm={() => handleDelete(record.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />

      <Modal title={editing ? 'Editar subgrupo' : 'Nuevo subgrupo'} open={modalOpen} onCancel={() => setModalOpen(false)} onOk={handleSubmit} destroyOnClose>
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input placeholder="ej. TDAH" /></Form.Item>
          <Form.Item name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item>
          {!editing && (
            <Form.Item name="academicYearId" label="Año académico" rules={[{ required: true }]}>
              <Select options={academicYears.map((y) => ({ value: y.id, label: y.name }))} />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Drawer
        title={`Alumnos en "${membersDrawerGroup?.name ?? ''}"`}
        open={!!membersDrawerGroup}
        onClose={() => setMembersDrawerGroup(null)}
        width={640}
      >
        <Transfer
          dataSource={allStudents}
          titles={['Disponibles', 'En el subgrupo']}
          targetKeys={memberKeys}
          onChange={handleMembersChange as any}
          showSearch
          listStyle={{ width: 280, height: 400 }}
          render={(item) => item.title}
        />
      </Drawer>
    </Page>
  );
}
