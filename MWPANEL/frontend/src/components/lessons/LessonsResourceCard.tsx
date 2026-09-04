import React from 'react';
import { Button, Card, Dropdown, Tag, Tooltip } from 'antd';
import {
  ClockCircleOutlined,
  EditOutlined,
  EyeOutlined,
  FormOutlined,
  GoogleOutlined,
  InboxOutlined,
  DeleteOutlined,
  LockOutlined,
  MoreOutlined,
  ShareAltOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { motion } from 'framer-motion';
import type { MenuProps } from 'antd';
import type { LessonsResourceCardProps } from '../../types/lessons';
import { getResourceVisual, ResourceArtwork } from './lessonLibraryVisuals';
import { lessonsUtils } from '../../services/lessonsApi';
import './lesson-library.css';

const LessonsResourceCard: React.FC<LessonsResourceCardProps> = ({
  resource,
  onPreview,
  onEdit,
  onDelete,
  onShare,
  onCreateTask,
  selected = false,
  viewMode = 'grid',
}) => {
  const visual = getResourceVisual(resource);
  const audienceLabel = resource.audienceMode === 'SELECTED'
    ? `${resource.shareCount || 0} alumno${resource.shareCount === 1 ? '' : 's'}`
    : resource.audienceMode === 'GROUP'
      ? 'Todo el grupo'
      : 'Solo yo';
  const audienceIcon = resource.audienceMode === 'PRIVATE' || !resource.audienceMode
    ? <LockOutlined />
    : <TeamOutlined />;

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation();
    if (key === 'preview') onPreview?.(resource);
    if (key === 'edit') onEdit?.(resource);
    if (key === 'share') onShare?.(resource);
    if (key === 'task') onCreateTask?.(resource);
    if (key === 'delete') onDelete?.(resource);
  };

  const menuItems: MenuProps['items'] = [
    { key: 'preview', label: 'Abrir material', icon: <EyeOutlined /> },
    { key: 'edit', label: 'Editar información', icon: <EditOutlined /> },
    { key: 'share', label: 'Cambiar destinatarios', icon: <ShareAltOutlined /> },
    { key: 'task', label: 'Crear tarea con este material', icon: <FormOutlined /> },
    { type: 'divider' },
    { key: 'delete', label: 'Borrar material', icon: <DeleteOutlined />, danger: true },
  ];

  const formattedDate = new Date(resource.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const fileSize = resource.fileSize ? lessonsUtils.formatFileSize(resource.fileSize) : '';
  const cardStyle = {
    '--resource-accent': visual.accent,
    '--resource-soft': visual.soft,
  } as React.CSSProperties;

  if (viewMode === 'list') {
    return (
      <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
        <div
          className={`lesson-resource-list-row flex cursor-pointer items-center gap-3 p-3.5 ${selected ? 'ring-2 ring-emerald-600 ring-offset-1' : ''}`}
          style={cardStyle}
          onClick={() => onPreview?.(resource)}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') onPreview?.(resource);
          }}
        >
          <div className="lesson-resource-list-row__icon" aria-hidden="true">{visual.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="m-0 truncate text-sm font-semibold text-slate-800">{resource.name}</h4>
              <Tag bordered={false} style={{ margin: 0, color: visual.accent, background: visual.soft }}>{visual.label}</Tag>
            </div>
            <p className="m-0 mt-1 truncate text-xs text-slate-500">{resource.description || resource.originalFileName || 'Material de clase'}</p>
          </div>
          <div className="hidden items-center gap-4 text-xs text-slate-500 sm:flex">
            <span>{audienceIcon} {audienceLabel}</span>
            {fileSize && <span>{fileSize}</span>}
            <span><ClockCircleOutlined /> {formattedDate}</span>
          </div>
          <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}>
            <Button type="text" shape="circle" icon={<MoreOutlined />} aria-label={`Más opciones para ${resource.name}`} onClick={(event) => event.stopPropagation()} />
          </Dropdown>
        </div>
      </motion.div>
    );
  }

  const cover = resource.type === 'YOUTUBE_LINK' && resource.youtubeVideoId ? (
    <div className="relative h-36 overflow-hidden bg-slate-900">
      <img
        src={lessonsUtils.getYouTubeThumbnail(resource.youtubeVideoId, 'high')}
        alt=""
        className="h-full w-full object-cover opacity-85 transition duration-300 hover:scale-[1.02]"
      />
      <div className="absolute inset-0 grid place-items-center bg-gradient-to-t from-black/40 via-transparent to-transparent">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-xl text-red-600 shadow-lg">{visual.icon}</span>
      </div>
    </div>
  ) : <ResourceArtwork resource={resource} />;

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }} whileHover={{ y: -3 }} className="h-full">
      <Card
        className={`lesson-resource-card cursor-pointer ${selected ? 'ring-2 ring-emerald-600 ring-offset-2' : ''}`}
        style={cardStyle}
        onClick={() => onPreview?.(resource)}
        cover={<div className="relative">{cover}<div className="absolute right-2.5 top-2.5 flex gap-1.5">{resource.driveFileId && <Tooltip title="Guardado en el almacenamiento del centro"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/90 text-green-700 shadow-sm"><GoogleOutlined /></span></Tooltip>}</div></div>}
        actions={[
          <Tooltip key="preview" title="Abrir"><Button type="text" icon={<EyeOutlined />} aria-label="Abrir material" onClick={(event) => { event.stopPropagation(); onPreview?.(resource); }} /></Tooltip>,
          <Tooltip key="share" title="Compartir"><Button type="text" icon={<ShareAltOutlined />} aria-label="Cambiar destinatarios" onClick={(event) => { event.stopPropagation(); onShare?.(resource); }} /></Tooltip>,
          <Tooltip key="task" title="Crear tarea"><Button type="text" icon={<FormOutlined />} aria-label="Crear tarea" onClick={(event) => { event.stopPropagation(); onCreateTask?.(resource); }} /></Tooltip>,
          <Dropdown key="more" menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}><Button type="text" icon={<MoreOutlined />} aria-label="Más opciones" onClick={(event) => event.stopPropagation()} /></Dropdown>,
        ]}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <Tag bordered={false} style={{ margin: 0, color: visual.accent, background: visual.soft }}>{visual.label}</Tag>
          <span className="text-[11px] text-slate-400"><ClockCircleOutlined /> {formattedDate}</span>
        </div>
        <Tooltip title={resource.name}><h3 className="lesson-resource-card__title line-clamp-2">{resource.name}</h3></Tooltip>
        <p className="lesson-resource-card__description mt-1 line-clamp-2">{resource.description || resource.originalFileName || 'Material preparado para esta lección.'}</p>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <span>{audienceIcon} {audienceLabel}</span>
          {fileSize && <span>{fileSize}</span>}
        </div>
      </Card>
    </motion.div>
  );
};

export default LessonsResourceCard;
