import { useEffect, useState } from 'react';
import { Modal, Input, Button, List, Popconfirm, message } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { NotebookSection } from '../../../services/planningNotebookService';
import { NotebookBacking } from '../../../services/notebookBacking';

interface Props {
  open: boolean;
  backing: NotebookBacking;
  sections: NotebookSection[];
  onClose: () => void;
  onChanged: () => void;
}

export default function SectionsManager({ open, backing, sections, onClose, onChanged }: Props) {
  const [items, setItems] = useState<NotebookSection[]>(sections);
  const [newName, setNewName] = useState('');
  useEffect(() => setItems(sections), [sections, open]);

  const add = async () => {
    const name = newName.trim(); if (!name) return;
    try { await backing.addSection(name); setNewName(''); onChanged(); }
    catch { message.error('No se pudo añadir el apartado'); }
  };
  const rename = async (id: string, name: string) => {
    try { await backing.patchSection(id, { name }); onChanged(); }
    catch { message.error('No se pudo renombrar el apartado'); }
  };
  const remove = async (id: string) => {
    try { await backing.deleteSection(id); onChanged(); }
    catch { message.error('No se pudo borrar el apartado'); }
  };

  return (
    <Modal open={open} onCancel={onClose} onOk={onClose} title="Apartados de la clase" footer={null}>
      <List
        dataSource={items}
        locale={{ emptyText: 'Aún no hay apartados' }}
        renderItem={(s) => (
          <List.Item
            key={s.id}
            actions={[
              <Popconfirm key="d" title="¿Borrar apartado y su contenido?" onConfirm={() => remove(s.id)} okText="Borrar" cancelText="Cancelar">
                <Button danger type="text" icon={<DeleteOutlined />} />
              </Popconfirm>,
            ]}
          >
            <Input
              defaultValue={s.name}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.name) rename(s.id, v); }}
            />
          </List.Item>
        )}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nuevo apartado (p.ej. Reading)" onPressEnter={add} />
        <Button type="primary" icon={<PlusOutlined />} onClick={add}>Añadir</Button>
      </div>
    </Modal>
  );
}
