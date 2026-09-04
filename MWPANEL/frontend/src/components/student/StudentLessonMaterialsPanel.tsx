import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Empty, Input, Row, Segmented, Skeleton, Tag, Typography, message } from 'antd';
import { AppstoreOutlined, BookOutlined, EyeOutlined, PlayCircleOutlined } from '@ant-design/icons';
import LessonsResourceViewer from '../lessons/LessonsResourceViewer';
import lessonsApi from '../../services/lessonsApi';
import type { LessonResource } from '../../types/lessons';
import { getResourceVisual, getSubjectTheme, ResourceArtwork } from '../lessons/lessonLibraryVisuals';
import WorkspaceHeaderImage from '../lessons/WorkspaceHeaderImage';
import '../lessons/lesson-library.css';

const { Paragraph, Text } = Typography;
type StudentMaterialFilter = 'all' | 'video' | 'reading' | 'interactive';

const StudentLessonMaterialsPanel: React.FC = () => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StudentMaterialFilter>('all');
  const [selected, setSelected] = useState<LessonResource | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['student-lesson-materials'],
    queryFn: () => lessonsApi.resource.getAll({ isActive: true, page: 1, limit: 100, sortBy: 'createdAt', sortOrder: 'DESC' }),
  });

  const resources = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('es');
    return (data?.data || []).filter((resource) => {
      const visual = getResourceVisual(resource);
      const inFilter = filter === 'all'
        || (filter === 'video' && ['video', 'youtube', 'audio'].includes(visual.kind))
        || (filter === 'reading' && ['pdf', 'text', 'word', 'slides', 'sheet', 'image', 'file'].includes(visual.kind))
        || (filter === 'interactive' && ['interactive', 'link'].includes(visual.kind));
      if (!inFilter) return false;
      if (!needle) return true;
      return [resource.name, resource.description, resource.context?.subjectName, resource.context?.classGroupName, ...(resource.tags || [])]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase('es').includes(needle));
    });
  }, [data?.data, filter, search]);

  const shelves = useMemo(() => {
    const grouped = new Map<string, LessonResource[]>();
    resources.forEach((resource) => {
      const key = resource.context?.subjectName || 'Otros materiales';
      grouped.set(key, [...(grouped.get(key) || []), resource]);
    });
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b, 'es'));
  }, [resources]);

  const openResource = async (resource: LessonResource) => {
    setOpeningId(resource.id);
    try {
      setSelected(await lessonsApi.resource.getById(resource.id));
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo abrir el material');
    } finally {
      setOpeningId(null);
    }
  };

  if (isLoading) return <Skeleton active paragraph={{ rows: 10 }} />;
  if (isError) return <Alert type="error" showIcon message="No se pudieron cargar los materiales de clase" />;

  return (
    <section className="student-library" aria-labelledby="student-library-title">
      <div className="student-library-hero">
        <Text className="mb-1 block text-xs font-bold uppercase tracking-[.12em] text-emerald-700">Tu biblioteca de clase</Text>
        <h2 id="student-library-title">Todo lo que necesitas para aprender</h2>
        <Paragraph className="mb-0 max-w-2xl text-slate-600">
          Encuentra lecturas, vídeos, audios y actividades, ordenados por asignatura para que puedas reconocerlos de un vistazo.
        </Paragraph>
      </div>

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Input.Search
          allowClear
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar un material o una asignatura"
          aria-label="Buscar materiales de clase"
          className="max-w-xl"
          size="large"
        />
        <Segmented
          block
          value={filter}
          onChange={(value) => setFilter(value as StudentMaterialFilter)}
          options={[
            { value: 'all', label: 'Todo', icon: <AppstoreOutlined /> },
            { value: 'video', label: 'Multimedia', icon: <PlayCircleOutlined /> },
            { value: 'reading', label: 'Lecturas', icon: <BookOutlined /> },
            { value: 'interactive', label: 'Actividades', icon: <EyeOutlined /> },
          ]}
          aria-label="Filtrar materiales por formato"
        />
      </div>

      {shelves.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={search || filter !== 'all' ? 'No hay materiales que coincidan con estos filtros' : 'Tus profesores todavía no han compartido materiales'}
        />
      ) : shelves.map(([subjectName, subjectResources]) => {
        const subjectTheme = getSubjectTheme(subjectName);
        const customHeader = subjectResources.find((resource) => resource.context?.hasCustomHeader)?.context;
        return (
          <section
            className="student-library-subject"
            key={subjectName}
            aria-labelledby={`subject-${subjectTheme.family}-${subjectName.length}`}
            style={{
              '--subject-accent': subjectTheme.accent,
              '--subject-accent-dark': subjectTheme.accentDark,
              '--subject-soft': subjectTheme.soft,
            } as React.CSSProperties}
          >
            <div className={`student-library-subject__heading ${customHeader ? 'student-library-subject__heading--custom' : ''}`}>
              {customHeader && <WorkspaceHeaderImage workspaceId={customHeader.workspaceId} alt="" className="student-library-subject__header-image" />}
              <div className="student-library-subject__heading-content">
                <div className="student-library-subject__icon" aria-hidden="true">{subjectTheme.icon}</div>
                <div>
                <h3 id={`subject-${subjectTheme.family}-${subjectName.length}`} className="student-library-subject__title">{subjectName}</h3>
                <div className="student-library-subject__count">{subjectResources.length} material{subjectResources.length === 1 ? '' : 'es'} disponible{subjectResources.length === 1 ? '' : 's'}</div>
                </div>
              </div>
            </div>

            <Row gutter={[15, 15]}>
              {subjectResources.map((resource) => {
                const visual = getResourceVisual(resource);
                return (
                  <Col key={resource.id} xs={24} sm={12} lg={8} xl={6}>
                    <Card
                      hoverable
                      className="student-library-card"
                      onClick={() => openResource(resource)}
                      style={{ '--resource-accent': visual.accent, '--resource-soft': visual.soft } as React.CSSProperties}
                    >
                      <ResourceArtwork resource={resource} />
                      <div className="student-library-card__content">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <Tag bordered={false} style={{ margin: 0, color: visual.accent, background: visual.soft }}>{visual.label}</Tag>
                          {resource.context?.classGroupName && <span className="student-library-card__meta truncate">{resource.context.classGroupName}</span>}
                        </div>
                        <h4 className="student-library-card__title line-clamp-2">{resource.name}</h4>
                        <p className="mb-3 line-clamp-2 min-h-[36px] text-xs leading-[18px] text-slate-500">{resource.description || 'Material preparado para tu clase.'}</p>
                        <Button
                          block
                          type="text"
                          icon={<EyeOutlined />}
                          loading={openingId === resource.id}
                          onClick={(event) => { event.stopPropagation(); openResource(resource); }}
                        >
                          Abrir material
                        </Button>
                      </div>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          </section>
        );
      })}

      {selected && <LessonsResourceViewer resource={selected} visible onClose={() => setSelected(null)} />}
    </section>
  );
};

export default StudentLessonMaterialsPanel;
