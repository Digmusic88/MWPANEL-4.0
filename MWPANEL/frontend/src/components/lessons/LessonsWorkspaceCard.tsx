import React from 'react';
import { Button, Card, Dropdown, Tag, Tooltip } from 'antd';
import {
  BookOutlined,
  CopyOutlined,
  EditOutlined,
  FileOutlined,
  GoogleOutlined,
  InboxOutlined,
  DeleteOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import { motion } from 'framer-motion';
import type { MenuProps } from 'antd';
import type { LessonsWorkspaceCardProps } from '../../types/lessons';
import { getSubjectTheme, SubjectArtwork } from './lessonLibraryVisuals';
import WorkspaceHeaderImage from './WorkspaceHeaderImage';
import './lesson-library.css';

const LessonsWorkspaceCard: React.FC<LessonsWorkspaceCardProps> = ({
  workspace,
  onSelect,
  onEdit,
  onDelete,
  onArchive,
  onUnarchive,
  onClone,
  selected = false,
}) => {
  const subjectName = workspace.subject?.name || 'Asignatura';
  const workspaceName = workspace.name?.trim() || subjectName;
  const subjectTheme = getSubjectTheme(subjectName);

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation();
    if (key === 'archive') onArchive?.(workspace);
    if (key === 'unarchive') onUnarchive?.(workspace);
    if (key === 'clone') onClone?.(workspace);
    if (key === 'edit') onEdit?.(workspace);
    if (key === 'delete') onDelete?.(workspace);
  };

  const menuItems: MenuProps['items'] = [
    { key: 'edit', label: 'Editar biblioteca', icon: <EditOutlined /> },
    workspace.isArchived
      ? { key: 'unarchive', label: 'Restaurar espacio', icon: <InboxOutlined /> }
      : { key: 'archive', label: 'Archivar espacio', icon: <InboxOutlined /> },
    ...(!workspace.isHistorical
      ? [{ key: 'clone', label: 'Duplicar estructura', icon: <CopyOutlined /> }]
      : []),
    { type: 'divider' },
    { key: 'delete', label: 'Borrar y empezar de cero', icon: <DeleteOutlined />, danger: true },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      whileHover={{ y: -3 }}
      className="h-full"
    >
      <Card
        className={`lesson-workspace-card cursor-pointer ${selected ? 'ring-2 ring-emerald-600 ring-offset-2' : ''}`}
        onClick={() => onSelect?.(workspace)}
        style={{
          '--subject-accent': subjectTheme.accent,
          '--subject-accent-dark': subjectTheme.accentDark,
          '--subject-soft': subjectTheme.soft,
        } as React.CSSProperties}
      >
        <div className="lesson-workspace-card__art">
          {workspace.headerDriveFileId ? (
            <WorkspaceHeaderImage
              workspaceId={workspace.id}
              alt={`Cabecera de ${workspaceName}`}
              className="lesson-workspace-card__custom-header"
            />
          ) : <SubjectArtwork subjectName={subjectName} />}
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <Tag bordered={false} style={{ margin: 0, color: subjectTheme.accentDark, background: 'rgba(255,255,255,.82)' }}>
              {subjectTheme.label}
            </Tag>
            {workspace.driveFolderId && (
              <Tooltip title="Sincronizado con el almacenamiento del centro">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-white/80 text-green-700"><GoogleOutlined /></span>
              </Tooltip>
            )}
          </div>
          <div className="absolute bottom-3 left-3">
            <Tag bordered={false} color={workspace.isActive ? 'green' : 'default'} style={{ margin: 0 }}>
            {workspace.isActive ? 'Biblioteca activa' : 'Inactiva'}
            </Tag>
          </div>
        </div>

        <div className="lesson-workspace-card__body">
          <h3 className="lesson-workspace-card__title">{workspaceName}</h3>
          {workspaceName !== subjectName && <div className="lesson-workspace-card__meta">{subjectName}</div>}
          <div className="lesson-workspace-card__meta">
            {workspace.isHistorical ? 'Archivo histórico' : (workspace.classGroup?.name || 'Grupo sin nombre')}
            {workspace.classGroup?.academicYear ? ` · ${workspace.classGroup.academicYear}` : ''}
          </div>
          {workspace.teacher?.name && <div className="lesson-workspace-card__meta mt-1">{workspace.teacher.name}</div>}

          <div className="lesson-workspace-card__footer">
            <div className="lesson-workspace-card__counts" aria-label="Contenido del espacio">
              <span className="lesson-workspace-card__count"><strong>{workspace.stats?.totalFolders || 0}</strong> <BookOutlined /> lecciones</span>
              <span className="lesson-workspace-card__count"><strong>{workspace.stats?.totalResources || 0}</strong> <FileOutlined /> materiales</span>
            </div>
            <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}>
              <Button
                type="text"
                shape="circle"
                aria-label={`Más opciones para ${workspaceName}`}
                icon={<MoreOutlined />}
                onClick={(event) => event.stopPropagation()}
              />
            </Dropdown>
          </div>
        </div>
      </Card>
    </motion.div>
  );
};

export default LessonsWorkspaceCard;
