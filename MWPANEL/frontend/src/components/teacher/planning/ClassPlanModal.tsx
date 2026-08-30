import { useEffect, useState } from 'react';
import { Modal, Button, Empty, Select, Space, Typography, message, Spin, Tooltip } from 'antd';
import { SettingOutlined, LinkOutlined, FolderOpenOutlined, DeleteOutlined } from '@ant-design/icons';
import NotebookEntryBox from './NotebookEntryBox';
import SectionsManager from './SectionsManager';
import { sectionColor } from '../../../utils/notebookColors';
import { ClassInstance, NotebookSection, EntryValue, NotebookResource, planningNotebookService } from '../../../services/planningNotebookService';
import { NotebookBacking, nativeBacking, afternoonBacking } from '../../../services/notebookBacking';

interface Props {
  open: boolean;
  klass: ClassInstance | null;
  onClose: () => void;
}

export default function ClassPlanModal({ open, klass, onClose }: Props) {
  const [sections, setSections] = useState<NotebookSection[]>([]);
  const [entries, setEntries] = useState<Record<string, EntryValue>>({});
  const [manageOpen, setManageOpen] = useState(false);
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [availableResources, setAvailableResources] = useState<NotebookResource[]>([]);
  const [linkedResources, setLinkedResources] = useState<NotebookResource[]>([]);
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesSaving, setResourcesSaving] = useState(false);

  useEffect(() => {
    if (klass) { setSections(klass.sections || []); setEntries(klass.entries || {}); }
  }, [klass]);

  const loadResources = async () => {
    if (!klass?.subjectAssignmentId) return;
    setResourcesLoading(true);
    try {
      const result = await planningNotebookService.getSessionResources(klass.subjectAssignmentId, klass.date);
      setAvailableResources(result.available);
      setLinkedResources(result.linked);
      setSelectedResourceIds(result.linked.map((resource) => resource.id));
    } catch {
      message.error('No se pudieron cargar los recursos de la sesión');
    } finally {
      setResourcesLoading(false);
    }
  };

  useEffect(() => {
    if (open && klass?.subjectAssignmentId) loadResources();
    if (!open) setResourcePickerOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, klass?.subjectAssignmentId, klass?.date]);

  const saveResources = async () => {
    if (!klass.subjectAssignmentId) return;
    setResourcesSaving(true);
    try {
      await planningNotebookService.saveSessionResources(klass.subjectAssignmentId, klass.date, selectedResourceIds);
      setLinkedResources(availableResources.filter((resource) => selectedResourceIds.includes(resource.id)));
      setResourcePickerOpen(false);
      message.success('Recursos de la sesión actualizados');
    } catch {
      message.error('No se pudieron guardar los recursos');
    } finally {
      setResourcesSaving(false);
    }
  };

  if (!klass) return null;

  const backing: NotebookBacking = klass.source === 'afternoon'
    ? afternoonBacking(klass.groupId || '')
    : nativeBacking(klass.subjectAssignmentId || '');

  const reloadSections = async () => { setSections(await backing.getSections()); };

  const title = `${klass.subjectName} · ${klass.date} · ${klass.startTime}-${klass.endTime}${klass.room ? ' · ' + klass.room : ''}`;
  return (
    <Modal open={open} onCancel={onClose} footer={<Button onClick={onClose}>Cerrar</Button>} width={640} title={title}>
      <div className="notebook-session-toolbar">
        <Tooltip title={!klass.subjectAssignmentId ? 'Los recursos educativos se enlazan en asignaturas del horario lectivo' : undefined}>
          <span>
            <Button
              type="primary"
              icon={<LinkOutlined />}
              disabled={!klass.subjectAssignmentId}
              onClick={() => setResourcePickerOpen(true)}
            >
              Enlazar recursos
            </Button>
          </span>
        </Tooltip>
        <Button icon={<SettingOutlined />} onClick={() => setManageOpen(true)}>Gestionar apartados</Button>
      </div>
      {klass.subjectAssignmentId && (
        <div className="notebook-session-resources notebook-session-resources--top">
          <div className="notebook-session-resources__header">
            <div>
              <Typography.Text strong>Recursos para esta sesión</Typography.Text>
              <Typography.Text type="secondary" className="notebook-session-resources__hint">
                Materiales de esta asignatura que ya has subido a Recursos Educativos.
              </Typography.Text>
            </div>
          </div>
          {resourcesLoading ? <Spin size="small" /> : linkedResources.length === 0 ? (
            <Typography.Text type="secondary">Todavía no hay recursos vinculados. Pulsa «Enlazar recursos» para añadirlos.</Typography.Text>
          ) : (
            <Space direction="vertical" size={6} style={{ width: '100%' }}>
              {linkedResources.map((resource) => (
                <button
                  type="button"
                  key={resource.id}
                  className="notebook-resource-row"
                  onClick={() => resource.url && window.open(resource.url, '_blank', 'noopener,noreferrer')}
                >
                  <FolderOpenOutlined />
                  <span className="notebook-resource-row__title">{resource.title}</span>
                  <span className="notebook-resource-row__type">{resource.type}</span>
                </button>
              ))}
            </Space>
          )}
        </div>
      )}
      {sections.length === 0 ? (
        <Empty description="Sin apartados. Pulsa 'Apartados' para crearlos." />
      ) : (
        sections.map((s) => (
          <NotebookEntryBox
            key={s.id}
            backing={backing}
            section={s}
            date={klass.date}
            initialContent={entries[s.id]?.content || ''}
            initialDone={entries[s.id]?.isDone || false}
            color={sectionColor(s.name)}
          />
        ))
      )}
      <SectionsManager
        open={manageOpen}
        backing={backing}
        sections={sections}
        onClose={() => setManageOpen(false)}
        onChanged={reloadSections}
      />
      <Modal
        open={resourcePickerOpen}
        onCancel={() => setResourcePickerOpen(false)}
        onOk={saveResources}
        confirmLoading={resourcesSaving}
        title="Enlazar recursos a la sesión"
        okText="Guardar enlaces"
        cancelText="Cancelar"
      >
        <Typography.Paragraph type="secondary">
          Sólo se muestran tus recursos de la asignatura de esta sesión.
        </Typography.Paragraph>
        <Select
          mode="multiple"
          allowClear
          showSearch
          optionFilterProp="label"
          loading={resourcesLoading}
          value={selectedResourceIds}
          onChange={setSelectedResourceIds}
          placeholder="Busca y selecciona recursos"
          style={{ width: '100%' }}
          maxTagCount="responsive"
          removeIcon={<DeleteOutlined />}
          options={availableResources.map((resource) => ({
            value: resource.id,
            label: `${resource.title} · ${resource.type}`,
          }))}
        />
        {!resourcesLoading && availableResources.length === 0 && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No tienes recursos subidos para esta asignatura" />
        )}
      </Modal>
    </Modal>
  );
}
