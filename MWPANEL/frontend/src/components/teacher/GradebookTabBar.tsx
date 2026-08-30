import { useEffect, useRef, useState } from 'react';
import { Tabs, Button, Modal, Form, Input, message, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { gradebookStructureService, TabNode } from '../../services/gradebookStructureService';

interface Props {
  subjectAssignmentId: string;
  tabs: TabNode[];
  activeTabId: string | undefined;
  onActiveTabChange: (tabId: string) => void;
  onChanged: () => void;
  draggingCategoryId?: string | null;
  onCategoryDrop?: (categoryId: string, targetTabId: string) => void;
}

export default function GradebookTabBar({
  subjectAssignmentId, tabs, activeTabId, onActiveTabChange, onChanged,
  draggingCategoryId, onCategoryDrop,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<TabNode | null>(null);
  const [form] = Form.useForm();
  const [renameForm] = Form.useForm();

  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [overTabId, setOverTabId] = useState<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null; }
  };

  // Ensure the pending hover-to-switch-tab timer never fires after unmount
  // (e.g. user drags a category over a tab, then navigates away before the
  // 600ms delay elapses).
  useEffect(() => () => clearHoverTimer(), []);

  const handleCreate = async () => {
    const values = await form.validateFields();
    await gradebookStructureService.createTab(subjectAssignmentId, values.name);
    message.success('Pestaña creada');
    form.resetFields();
    setCreateOpen(false);
    onChanged();
  };

  const handleRename = async () => {
    if (!renameTarget) return;
    const values = await renameForm.validateFields();
    await gradebookStructureService.updateTab(renameTarget.id, { name: values.name });
    message.success('Pestaña renombrada');
    setRenameTarget(null);
    onChanged();
  };

  const handleDelete = async (tabId: string) => {
    try {
      await gradebookStructureService.deleteTab(tabId);
      message.success('Pestaña eliminada');
      onChanged();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo eliminar la pestaña');
    }
  };

  const evaluationTabIds = tabs.filter((t) => t.type === 'evaluation').map((t) => t.id);

  const handleTabReorderDrop = async (targetId: string) => {
    const draggedId = dragTabId;
    setDragTabId(null);
    setOverTabId(null);
    if (!draggedId || draggedId === targetId) return;
    const from = evaluationTabIds.indexOf(draggedId);
    const to = evaluationTabIds.indexOf(targetId);
    if (from === -1 || to === -1) return;
    const reordered = [...evaluationTabIds];
    reordered.splice(from, 1);
    reordered.splice(to, 0, draggedId);
    try {
      await gradebookStructureService.reorderTabs(subjectAssignmentId, reordered);
      onChanged();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo reordenar');
    }
  };

  const items = tabs.map((tab) => ({
    key: tab.id,
    label: (
      <span
        draggable={tab.type === 'evaluation'}
        onDragStart={(e) => { e.stopPropagation(); setDragTabId(tab.id); }}
        onDragEnd={() => { setDragTabId(null); setOverTabId(null); clearHoverTimer(); }}
        onDragOver={(e) => {
          if (tab.type !== 'evaluation') return;
          if (dragTabId) { e.preventDefault(); setOverTabId(tab.id); return; }
          if (draggingCategoryId) {
            // preventDefault() debe llamarse SIEMPRE que este sea un destino válido,
            // incluso si ya es la pestaña activa — si no, el navegador deja de
            // permitir el drop en cuanto el hover-activate (abajo) la active, y
            // soltar aquí nunca dispara onDrop.
            e.preventDefault();
            if (tab.id !== activeTabId && !hoverTimerRef.current) {
              hoverTimerRef.current = setTimeout(() => { onActiveTabChange(tab.id); hoverTimerRef.current = null; }, 600);
            }
          }
        }}
        onDragLeave={() => { clearHoverTimer(); setOverTabId((prev) => (prev === tab.id ? null : prev)); }}
        onDrop={(e) => {
          e.preventDefault();
          clearHoverTimer();
          if (dragTabId) { handleTabReorderDrop(tab.id); return; }
          if (draggingCategoryId && onCategoryDrop && tab.type === 'evaluation') {
            onCategoryDrop(draggingCategoryId, tab.id);
          }
          setOverTabId(null);
        }}
        style={{
          opacity: dragTabId === tab.id ? 0.5 : 1,
          borderBottom: overTabId === tab.id ? '2px dashed #1677ff' : undefined,
          cursor: tab.type === 'evaluation' ? 'grab' : undefined,
        }}
      >
        {tab.name}
        {tab.isDeletable && (
          <>
            <EditOutlined style={{ marginLeft: 8, fontSize: 11 }} onClick={(e) => { e.stopPropagation(); setRenameTarget(tab); renameForm.setFieldsValue({ name: tab.name }); }} />
            <Popconfirm title="¿Eliminar esta pestaña?" onConfirm={(e: any) => { e?.stopPropagation?.(); handleDelete(tab.id); }}>
              <DeleteOutlined style={{ marginLeft: 6, fontSize: 11 }} onClick={(e) => e.stopPropagation()} />
            </Popconfirm>
          </>
        )}
      </span>
    ),
  }));

  return (
    <>
      <Tabs
        type="card"
        activeKey={activeTabId}
        onChange={onActiveTabChange}
        items={items}
        tabBarExtraContent={<Button size="small" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Nueva pestaña</Button>}
      />
      <Modal title="Nueva pestaña" open={createOpen} onCancel={() => { setCreateOpen(false); form.resetFields(); }} onOk={handleCreate} okText="Crear">
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input placeholder="ej. 1er Trimestre, Exámenes..." />
          </Form.Item>
        </Form>
      </Modal>
      <Modal title="Renombrar pestaña" open={!!renameTarget} onCancel={() => setRenameTarget(null)} onOk={handleRename} okText="Guardar">
        <Form form={renameForm} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
