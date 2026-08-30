import { useEffect, useRef, useState } from 'react';
import { Tabs, Button, Modal, Form, Input, message, Popconfirm, Space } from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined, FileAddOutlined } from '@ant-design/icons';
import { gradebookStructureService, CategoryNode } from '../../services/gradebookStructureService';

interface Props {
  tabId: string;
  categories: CategoryNode[];
  activeCategoryId: string | undefined;
  onActiveCategoryChange: (categoryId: string) => void;
  onChanged: () => void;
  onAddItem: (categoryId: string) => void;
  draggingCategoryId: string | null;
  onCategoryDragStart: (categoryId: string) => void;
  onCategoryDragEnd: () => void;
  draggingItemId: string | null;
  onItemDrop: (categoryId: string) => void;
  children: React.ReactNode; // la tabla de la categoría activa
}

export default function GradebookCategoryGroup({
  tabId, categories, activeCategoryId, onActiveCategoryChange, onChanged, onAddItem,
  draggingCategoryId, onCategoryDragStart, onCategoryDragEnd,
  draggingItemId, onItemDrop, children,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<CategoryNode | null>(null);
  const [form] = Form.useForm();
  const [renameForm] = Form.useForm();

  const [overCategoryId, setOverCategoryId] = useState<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const categoryIds = categories.map((c) => c.id);

  const handleCreate = async () => {
    const values = await form.validateFields();
    await gradebookStructureService.createCategory(tabId, values.name);
    message.success('Columna creada');
    form.resetFields();
    setCreateOpen(false);
    onChanged();
  };

  const handleRename = async () => {
    if (!renameTarget) return;
    const values = await renameForm.validateFields();
    await gradebookStructureService.updateCategory(renameTarget.id, { name: values.name });
    message.success('Columna renombrada');
    setRenameTarget(null);
    onChanged();
  };

  const handleDelete = async (categoryId: string) => {
    try {
      await gradebookStructureService.deleteCategory(categoryId);
      message.success('Columna eliminada');
      onChanged();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo eliminar la columna');
    }
  };

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null; }
  };

  // Ensure the pending hover-to-switch-category timer never fires after unmount
  // (e.g. user drags an item over a category tab, then navigates away before the
  // 600ms delay elapses).
  useEffect(() => () => clearHoverTimer(), []);

  const handleCategoryReorderDrop = async (targetId: string) => {
    const draggedId = draggingCategoryId;
    onCategoryDragEnd();
    setOverCategoryId(null);
    if (!draggedId || draggedId === targetId) return;
    const from = categoryIds.indexOf(draggedId);
    const to = categoryIds.indexOf(targetId);
    if (from === -1 || to === -1) return;
    const reordered = [...categoryIds];
    reordered.splice(from, 1);
    reordered.splice(to, 0, draggedId);
    try {
      await gradebookStructureService.reorderCategories(tabId, reordered);
      onChanged();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo reordenar');
    }
  };

  const items = categories.map((cat) => ({
    key: cat.id,
    label: (
      <span
        draggable
        onDragStart={(e) => { e.stopPropagation(); onCategoryDragStart(cat.id); }}
        onDragEnd={() => { onCategoryDragEnd(); setOverCategoryId(null); clearHoverTimer(); }}
        onDragOver={(e) => {
          if (draggingCategoryId && draggingCategoryId !== cat.id) { e.preventDefault(); setOverCategoryId(cat.id); return; }
          if (draggingItemId) {
            // preventDefault() debe llamarse SIEMPRE que este sea un destino válido,
            // incluso si ya es la categoría activa — si no, el navegador deja de
            // permitir el drop en cuanto el hover-activate (abajo) la active, y
            // soltar aquí nunca dispara onDrop.
            e.preventDefault();
            if (cat.id !== activeCategoryId && !hoverTimerRef.current) {
              hoverTimerRef.current = setTimeout(() => { onActiveCategoryChange(cat.id); hoverTimerRef.current = null; }, 600);
            }
          }
        }}
        onDragLeave={() => { clearHoverTimer(); setOverCategoryId((prev) => (prev === cat.id ? null : prev)); }}
        onDrop={(e) => {
          e.preventDefault();
          clearHoverTimer();
          if (draggingCategoryId) { handleCategoryReorderDrop(cat.id); return; }
          if (draggingItemId) { onItemDrop(cat.id); setOverCategoryId(null); }
        }}
        style={{
          opacity: draggingCategoryId === cat.id ? 0.5 : 1,
          borderBottom: overCategoryId === cat.id ? '2px dashed #1677ff' : undefined,
          cursor: 'grab',
        }}
      >
        {cat.name}
        <EditOutlined style={{ marginLeft: 8, fontSize: 11 }} onClick={(e) => { e.stopPropagation(); setRenameTarget(cat); renameForm.setFieldsValue({ name: cat.name }); }} />
        <Popconfirm title="¿Eliminar esta columna?" onConfirm={(e: any) => { e?.stopPropagation?.(); handleDelete(cat.id); }}>
          <DeleteOutlined style={{ marginLeft: 6, fontSize: 11 }} onClick={(e) => e.stopPropagation()} />
        </Popconfirm>
      </span>
    ),
  }));

  return (
    <>
      <Tabs
        type="card"
        size="small"
        activeKey={activeCategoryId}
        onChange={onActiveCategoryChange}
        items={items}
        tabBarExtraContent={<Button size="small" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Nueva columna</Button>}
      />
      {activeCategoryId && (
        <Space style={{ marginBottom: 8 }}>
          <Button size="small" icon={<FileAddOutlined />} onClick={() => onAddItem(activeCategoryId)}>Nuevo ítem</Button>
        </Space>
      )}
      {children}
      <Modal title="Nueva columna" open={createOpen} onCancel={() => { setCreateOpen(false); form.resetFields(); }} onOk={handleCreate} okText="Crear">
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
      <Modal title="Renombrar columna" open={!!renameTarget} onCancel={() => setRenameTarget(null)} onOk={handleRename} okText="Guardar">
        <Form form={renameForm} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
