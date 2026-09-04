import React from 'react';
import { Button, Card, Dropdown, Tag, Tooltip } from 'antd';
import {
  EditOutlined,
  EyeOutlined,
  FileOutlined,
  GoogleOutlined,
  MoreOutlined,
  InboxOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { motion } from 'framer-motion';
import type { MenuProps } from 'antd';
import type { LessonsFolderCardProps } from '../../types/lessons';
import { getSubjectTheme } from './lessonLibraryVisuals';
import './lesson-library.css';

const LessonsFolderCard: React.FC<LessonsFolderCardProps> = ({
  folder,
  subjectName,
  onSelect,
  onEdit,
  onDelete,
  selected = false,
}) => {
  const subjectTheme = getSubjectTheme(subjectName);
  const typeCount = Object.keys(folder.stats?.resourcesByType || {}).length;

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation();
    if (key === 'edit') onEdit?.(folder);
    if (key === 'delete') onDelete?.(folder);
  };

  const menuItems: MenuProps['items'] = [
    { key: 'edit', label: 'Editar lección', icon: <EditOutlined /> },
    { key: 'delete', label: 'Borrar lección', icon: <DeleteOutlined />, danger: true },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      whileHover={{ y: -2 }}
      className="h-full"
    >
      <Card
        className={`lesson-folder-card cursor-pointer ${selected ? 'ring-2 ring-emerald-600 ring-offset-2' : ''}`}
        onClick={() => onSelect?.(folder)}
        style={{
          '--subject-accent': subjectTheme.accent,
          '--subject-accent-dark': subjectTheme.accentDark,
          '--subject-soft': subjectTheme.soft,
        } as React.CSSProperties}
      >
        <div className="flex h-full items-start gap-4">
          <div className="lesson-folder-card__index relative" aria-hidden="true">
            {String(folder.orderIndex || 1).padStart(2, '0')}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <Tag bordered={false} style={{ margin: 0, color: subjectTheme.accentDark, background: subjectTheme.soft }}>
                    Lección
                  </Tag>
                  {folder.driveFolderId && <Tooltip title="Guardada en el almacenamiento del centro"><GoogleOutlined className="text-green-700" /></Tooltip>}
                </div>
                <Tooltip title={folder.name}>
                  <h3 className="m-0 line-clamp-2 text-base font-semibold text-slate-800">{folder.name}</h3>
                </Tooltip>
              </div>
              <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}>
                <Button
                  type="text"
                  shape="circle"
                  icon={<MoreOutlined />}
                  aria-label={`Más opciones para ${folder.name}`}
                  onClick={(event) => event.stopPropagation()}
                />
              </Dropdown>
            </div>

            <p className="mb-4 mt-2 line-clamp-2 min-h-[38px] text-xs leading-5 text-slate-500">
              {folder.description || 'Una colección preparada para reunir materiales de esta unidad.'}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span><FileOutlined /> <strong className="text-slate-700">{folder.stats?.totalResources || 0}</strong> materiales{typeCount > 1 ? ` · ${typeCount} formatos` : ''}</span>
              <span><EyeOutlined /> {folder.stats?.totalViews || 0} vistas</span>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
};

export default LessonsFolderCard;
