import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Space,
  Tabs,
  Badge,
  message,
  Row,
  Col,
  Modal,
  Form,
  Select,
  List,
  Avatar,
  Spin,
} from 'antd';
import { UserOutlined } from '@ant-design/icons';
import {
  PlusOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  FolderOutlined,
  FileTextOutlined,
  VideoCameraOutlined,
  PictureOutlined,
  CloudUploadOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import { motion } from 'framer-motion';
import ResourceGrid from '@components/recursos/ResourceGrid';
import ResourceList from '@components/recursos/ResourceList';
import ResourceFilters from '@components/recursos/ResourceFilters';
import ResourceViewer from '@components/recursos/ResourceViewer';
import ResourceUploader from '@components/recursos/ResourceUploader';
import ResourceFolderView from '@components/recursos/ResourceFolderView';
import educationalResourcesService, {
  EducationalResource,
  ResourceFolder,
  ResourceFilters as Filters,
} from '../../services/educationalResourcesService';
import { useAuth } from '../../hooks/useAuth';
import AcademicYearSelector from '../../components/common/AcademicYearSelector';
import { Page, PageHeader, StatCard } from '@/components/ui';

const { TabPane } = Tabs;

const EducationalResourcesPage: React.FC = () => {
  const { user } = useAuth();
  const isTeacherOrAdmin = user?.role === 'teacher' || user?.role === 'admin';
  const queryClient = useQueryClient();
  const scheduleContext = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      subjectId: params.get('subjectId') || undefined,
      academicYearId: params.get('academicYearId') || undefined,
    };
  }, []);
  const [filters, setFilters] = useState<Filters>({
    subjectId: scheduleContext.subjectId,
    page: 1,
    limit: 20,
    sortBy: 'createdAt',
    sortOrder: 'DESC',
  });
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'folders'>(
    'folders'
  );
  const [selectedResource, setSelectedResource] = useState<string | null>(null);
  const [showUploader, setShowUploader] = useState(false);
  const [activeTab, setActiveTab] = useState<
    'all' | 'my' | 'public' | 'assigned'
  >('my');
  const [viewersModalOpen, setViewersModalOpen] = useState(false);
  const [viewersList, setViewersList] = useState<
    Array<{
      userId: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      viewedAt: string;
      viewCount: number;
    }>
  >([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersResourceTitle, setViewersResourceTitle] = useState('');
  const [selectedYearId, setSelectedYearId] = useState<string | undefined>(
    scheduleContext.academicYearId
  );
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [cloneSourceFolder, setCloneSourceFolder] =
    useState<ResourceFolder | null>(null);
  const [cloneForm] = Form.useForm();
  const cloneScope = Form.useWatch('scope', cloneForm);
  const cloneSubjectId = Form.useWatch('subjectId', cloneForm);

  const { data: resourceMetadata } = useQuery({
    queryKey: ['resource-metadata-clone'],
    queryFn: () => educationalResourcesService.getResourceMetadata(),
    enabled: isTeacherOrAdmin || cloneModalOpen,
    staleTime: 5 * 60 * 1000,
  });

  const { data: cloneFolders = [], isLoading: cloneFoldersLoading } = useQuery({
    queryKey: ['resource-folders-clone', cloneSubjectId],
    queryFn: () => educationalResourcesService.getFolders(cloneSubjectId),
    enabled: cloneModalOpen && cloneScope === 'folder' && !!cloneSubjectId,
  });

  // Fetch resources
  const { data, isLoading, error } = useQuery({
    queryKey: ['resources', filters, activeTab, viewMode, selectedYearId],
    queryFn: async () => {
      let queryFilters = { ...filters, academicYearId: selectedYearId };

      // En modo carpetas, cargar TODOS los recursos (sin paginación)
      // para poder organizarlos correctamente por carpetas
      if (viewMode === 'folders') {
        queryFilters.limit = 500; // Cargar muchos más recursos para vista de carpetas
        queryFilters.page = 1;
      }

      switch (activeTab) {
        case 'my':
          // Para profesores, filtrar por su user ID ya que el authorId es el user.id
          queryFilters.authorId = user?.id;
          break;
        case 'public':
          queryFilters.isPublic = true;
          break;
        case 'assigned':
          return {
            resources:
              await educationalResourcesService.getAssignedResources(
                selectedYearId
              ),
            total: 0,
            page: 1,
            totalPages: 1,
          };
      }

      const result =
        await educationalResourcesService.getResources(queryFilters);
      return result;
    },
  });

  const visibleCloneSubjects = useMemo(() => {
    const subjects = new Map<string, { value: string; label: string }>();
    for (const resource of data?.resources || []) {
      const subjectId = resource.subject?.id || resource.subjectId;
      if (!subjectId) continue;
      const metadataSubject = resourceMetadata?.subjects?.find(
        (subject: any) => subject.id === subjectId
      );
      subjects.set(subjectId, {
        value: subjectId,
        label:
          metadataSubject?.displayName ||
          `${resource.subject?.name || 'Asignatura'} · ${resource.gradeLevel}`,
      });
    }
    return Array.from(subjects.values());
  }, [data?.resources, resourceMetadata?.subjects]);

  // Toggle favorite mutation
  const toggleFavoriteMutation = useMutation({
    mutationFn: (resourceId: string) =>
      educationalResourcesService.toggleFavorite(resourceId),
    onSuccess: (result, resourceId) => {
      queryClient.invalidateQueries({ queryKey: ['resources'] });
      message.success(
        result.isFavorite ? 'Añadido a favoritos' : 'Eliminado de favoritos'
      );
    },
    onError: () => {
      message.error('Error al actualizar favoritos');
    },
  });

  // Delete resource mutation
  const deleteResourceMutation = useMutation({
    mutationFn: (resourceId: string) =>
      educationalResourcesService.deleteResource(resourceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['resources'] });
      message.success('Recurso eliminado correctamente');
    },
    onError: (error: any) => {
      console.error('Error deleting resource:', error);
      message.error(
        error?.response?.data?.message || 'Error al eliminar el recurso'
      );
    },
  });

  const handleFiltersChange = (newFilters: Filters) => {
    setFilters({
      ...newFilters,
      page: 1,
      limit: 20,
    });
  };

  const handlePageChange = (page: number, pageSize?: number) => {
    setFilters({
      ...filters,
      page,
      limit: pageSize || filters.limit,
    });
  };

  const handleResourceClick = (resource: EducationalResource) => {
    setSelectedResource(resource.id);
  };

  const handleToggleFavorite = (resource: EducationalResource) => {
    toggleFavoriteMutation.mutate(resource.id);
  };

  const handleDeleteResource = async (resource: EducationalResource) => {
    return deleteResourceMutation.mutateAsync(resource.id);
  };

  const handleResourcesUpdate = () => {
    // Invalidar query para refrescar datos sin reload
    queryClient.invalidateQueries({ queryKey: ['resources'] });
  };

  const formatViewedAt = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const hoursAgo = (now.getTime() - date.getTime()) / (1000 * 60 * 60);
    if (hoursAgo < 1) {
      const minutesAgo = Math.floor(hoursAgo * 60);
      return minutesAgo <= 1 ? 'hace un momento' : `hace ${minutesAgo} minutos`;
    }
    if (hoursAgo < 24) {
      return `hace ${Math.floor(hoursAgo)} hora${Math.floor(hoursAgo) !== 1 ? 's' : ''}`;
    }
    return date.toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleViewersClick = async (
    resourceId: string,
    resourceTitle: string
  ) => {
    setViewersResourceTitle(resourceTitle);
    setViewersList([]);
    setViewersLoading(true);
    setViewersModalOpen(true);
    try {
      const viewers =
        await educationalResourcesService.getResourceViewers(resourceId);
      setViewersList(viewers);
    } catch (err) {
      message.error('Error al cargar la lista de visualizaciones');
      setViewersModalOpen(false);
    } finally {
      setViewersLoading(false);
    }
  };

  const handleUploadSuccess = () => {
    setShowUploader(false);
    queryClient.invalidateQueries({ queryKey: ['resources'] });
    message.success('Recurso subido exitosamente');
  };

  const openFolderClone = (folder: ResourceFolder) => {
    setCloneSourceFolder(folder);
    cloneForm.setFieldsValue({
      scope: 'folder',
      subjectId: folder.subjectId,
      folderId: folder.id,
    });
    setCloneModalOpen(true);
  };

  const cloneMutation = useMutation({
    mutationFn: (values: any) =>
      educationalResourcesService.cloneToAcademicYear({
        targetAcademicYearId: values.targetAcademicYearId,
        targetGradeLevel: values.targetGradeLevel,
        ...(values.scope === 'resources'
          ? { resourceIds: values.resourceIds }
          : {}),
        ...(values.scope === 'folder' ? { folderId: values.folderId } : {}),
        ...(values.scope === 'subject' ? { subjectId: values.subjectId } : {}),
      }),
    onSuccess: result => {
      message.success(
        `${result.cloned} recurso(s) repetidos en el curso de destino`
      );
      setCloneModalOpen(false);
      setCloneSourceFolder(null);
      cloneForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ['resources'] });
    },
    onError: (error: any) =>
      message.error(
        error?.response?.data?.message || 'No se pudieron repetir los recursos'
      ),
  });

  // Calculate statistics
  const stats = {
    total: data?.total || 0,
    pdf: data?.resources?.filter(r => r.type === 'PDF').length || 0,
    video: data?.resources?.filter(r => r.type === 'VIDEO').length || 0,
    image: data?.resources?.filter(r => r.type === 'IMAGE').length || 0,
  };

  return (
    <Page>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className='mb-6'>
          <PageHeader
            title='Recursos Educativos'
            actions={
              <Space>
                <AcademicYearSelector
                  value={selectedYearId}
                  onChange={setSelectedYearId}
                />
                <Button.Group>
                  <Button
                    icon={<AppstoreOutlined />}
                    type={viewMode === 'grid' ? 'primary' : 'default'}
                    onClick={() => setViewMode('grid')}
                  />
                  <Button
                    icon={<UnorderedListOutlined />}
                    type={viewMode === 'list' ? 'primary' : 'default'}
                    onClick={() => setViewMode('list')}
                  />
                  <Button
                    icon={<FolderOutlined />}
                    type={viewMode === 'folders' ? 'primary' : 'default'}
                    onClick={() => setViewMode('folders')}
                    title='Vista por carpetas de asignaturas'
                  />
                </Button.Group>
                {isTeacherOrAdmin && (
                  <Button
                    icon={<CopyOutlined />}
                    onClick={() => {
                      setCloneSourceFolder(null);
                      cloneForm.resetFields();
                      cloneForm.setFieldValue('scope', 'subject');
                      setCloneModalOpen(true);
                    }}
                  >
                    Repetir recursos
                  </Button>
                )}
                {isTeacherOrAdmin && (
                  <Button
                    type='primary'
                    icon={<PlusOutlined />}
                    onClick={() => setShowUploader(true)}
                  >
                    Subir Recurso
                  </Button>
                )}
              </Space>
            }
          />

          {/* Statistics Cards */}
          <Row gutter={16} className='mt-4 mb-6'>
            <Col xs={24} sm={6}>
              <StatCard
                title='Total Recursos'
                value={stats.total}
                icon={<CloudUploadOutlined />}
                tone='blue'
              />
            </Col>
            <Col xs={24} sm={6}>
              <StatCard
                title='PDFs'
                value={stats.pdf}
                icon={<FileTextOutlined />}
                tone='red'
              />
            </Col>
            <Col xs={24} sm={6}>
              <StatCard
                title='Videos'
                value={stats.video}
                icon={<VideoCameraOutlined />}
                tone='green'
              />
            </Col>
            <Col xs={24} sm={6}>
              <StatCard
                title='Imágenes'
                value={stats.image}
                icon={<PictureOutlined />}
                tone='teal'
              />
            </Col>
          </Row>
        </div>

        <Tabs
          activeKey={activeTab}
          onChange={key => setActiveTab(key as any)}
          className='mb-4'
        >
          <TabPane tab='Todos los Recursos' key='all' />
          {isTeacherOrAdmin && (
            <TabPane
              tab={
                <Badge
                  count={activeTab === 'my' && data?.total ? data.total : 0}
                  showZero={false}
                >
                  <span>Mis Recursos</span>
                </Badge>
              }
              key='my'
            />
          )}
          <TabPane tab='Recursos Públicos' key='public' />
          {user?.role === 'student' && (
            <TabPane tab='Recursos Asignados' key='assigned' />
          )}
        </Tabs>

        <Modal
          title='Repetir recursos en otro curso académico'
          open={cloneModalOpen}
          onCancel={() => {
            setCloneModalOpen(false);
            setCloneSourceFolder(null);
            cloneForm.resetFields();
          }}
          onOk={() => cloneForm.submit()}
          okText='Clonar recursos'
          confirmLoading={cloneMutation.isPending}
          destroyOnClose
        >
          <Form
            form={cloneForm}
            layout='vertical'
            initialValues={{ scope: 'subject' }}
            onFinish={values => cloneMutation.mutate(values)}
          >
            {cloneSourceFolder && (
              <div
                style={{
                  marginBottom: 16,
                  padding: 12,
                  borderRadius: 8,
                  background: '#f6ffed',
                  border: '1px solid #b7eb8f',
                }}
              >
                <strong>Carpeta seleccionada:</strong> {cloneSourceFolder.name}
              </div>
            )}

            {!cloneSourceFolder && (
              <Form.Item
                name='scope'
                label='Qué quieres repetir'
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    { value: 'subject', label: 'Toda la asignatura' },
                    { value: 'folder', label: 'Una carpeta o tema completo' },
                    { value: 'resources', label: 'Recursos concretos' },
                  ]}
                />
              </Form.Item>
            )}

            {!cloneSourceFolder && cloneScope !== 'resources' && (
              <Form.Item
                name='subjectId'
                label='Asignatura'
                rules={[
                  { required: true, message: 'Selecciona una asignatura' },
                ]}
              >
                <Select
                  showSearch
                  optionFilterProp='label'
                  placeholder='Busca una asignatura'
                  onChange={() =>
                    cloneForm.setFieldValue('folderId', undefined)
                  }
                  options={visibleCloneSubjects}
                />
              </Form.Item>
            )}

            {!cloneSourceFolder && cloneScope === 'folder' && (
              <Form.Item
                name='folderId'
                label='Carpeta o tema'
                rules={[{ required: true, message: 'Selecciona una carpeta' }]}
              >
                <Select
                  showSearch
                  optionFilterProp='label'
                  loading={cloneFoldersLoading}
                  placeholder='Busca una carpeta'
                  options={cloneFolders.map((folder: any) => ({
                    value: folder.id,
                    label: folder.name,
                  }))}
                />
              </Form.Item>
            )}

            {cloneScope === 'resources' && (
              <Form.Item
                name='resourceIds'
                label='Recursos'
                rules={[
                  { required: true, message: 'Selecciona al menos un recurso' },
                ]}
              >
                <Select
                  mode='multiple'
                  showSearch
                  optionFilterProp='label'
                  maxTagCount='responsive'
                  placeholder='Busca y selecciona recursos'
                  options={(data?.resources || []).map(resource => ({
                    value: resource.id,
                    label: resource.title,
                  }))}
                />
              </Form.Item>
            )}

            <Form.Item
              name='targetAcademicYearId'
              label='Curso académico de destino'
              rules={[
                { required: true, message: 'Selecciona el curso de destino' },
              ]}
            >
              <Select
                showSearch
                optionFilterProp='label'
                placeholder='Selecciona el curso siguiente'
                options={(resourceMetadata?.academicYears || [])
                  .filter((year: any) => year.id !== selectedYearId)
                  .map((year: any) => ({ value: year.id, label: year.name }))}
              />
            </Form.Item>

            <Form.Item
              name='targetGradeLevel'
              label='Cambiar curso/nivel (opcional)'
            >
              <Select
                allowClear
                showSearch
                optionFilterProp='label'
                placeholder='Mantener el curso actual'
                options={(resourceMetadata?.levels || []).flatMap(
                  (level: any) =>
                    (level.grades || []).map((grade: string) => ({
                      value: grade,
                      label: `${grade} · ${level.name}`,
                    }))
                )}
              />
            </Form.Item>
          </Form>
        </Modal>

        <Row gutter={[16, 16]}>
          <Col xs={24} lg={6}>
            <ResourceFilters
              onFiltersChange={handleFiltersChange}
              defaultFilters={filters}
              academicYearId={selectedYearId}
            />
          </Col>
          <Col xs={24} lg={18}>
            {viewMode === 'grid' ? (
              <ResourceGrid
                resources={data?.resources || []}
                loading={isLoading}
                onResourceClick={handleResourceClick}
                onToggleFavorite={handleToggleFavorite}
                onDelete={handleDeleteResource}
                onViewersClick={
                  isTeacherOrAdmin
                    ? id => {
                        const r = data?.resources?.find(x => x.id === id);
                        handleViewersClick(id, r?.title || '');
                      }
                    : undefined
                }
                canDelete={activeTab === 'my' && isTeacherOrAdmin}
                showAssignmentInfo={activeTab === 'assigned'}
                pagination={
                  data && {
                    current: data.page,
                    total: data.total,
                    pageSize: filters.limit || 20,
                    onChange: handlePageChange,
                  }
                }
              />
            ) : viewMode === 'list' ? (
              <ResourceList
                resources={data?.resources || []}
                loading={isLoading}
                onResourceClick={handleResourceClick}
                onToggleFavorite={handleToggleFavorite}
                onDelete={handleDeleteResource}
                onViewersClick={
                  isTeacherOrAdmin
                    ? id => {
                        const r = data?.resources?.find(x => x.id === id);
                        handleViewersClick(id, r?.title || '');
                      }
                    : undefined
                }
                canDelete={activeTab === 'my' && isTeacherOrAdmin}
                showAssignmentInfo={activeTab === 'assigned'}
                pagination={
                  data && {
                    current: data.page,
                    total: data.total,
                    pageSize: filters.limit || 20,
                    onChange: handlePageChange,
                  }
                }
              />
            ) : (
              <ResourceFolderView
                resources={data?.resources || []}
                loading={isLoading}
                onResourceClick={handleResourceClick}
                onToggleFavorite={handleToggleFavorite}
                onDelete={handleDeleteResource}
                onResourcesUpdate={handleResourcesUpdate}
                onViewersClick={
                  isTeacherOrAdmin
                    ? id => {
                        const r = data?.resources?.find(x => x.id === id);
                        handleViewersClick(id, r?.title || '');
                      }
                    : undefined
                }
                canDelete={activeTab === 'my' && isTeacherOrAdmin}
                canManageFolders={isTeacherOrAdmin}
                onCloneFolder={isTeacherOrAdmin ? openFolderClone : undefined}
                showAssignmentInfo={activeTab === 'assigned'}
                showAuthorInfo={true}
                pagination={
                  data && {
                    current: data.page,
                    total: data.total,
                    pageSize: filters.limit || 20,
                    onChange: handlePageChange,
                  }
                }
              />
            )}
          </Col>
        </Row>

        {/* Resource Viewer Modal */}
        {selectedResource && (
          <ResourceViewer
            resourceId={selectedResource}
            visible={!!selectedResource}
            onClose={() => setSelectedResource(null)}
            canEdit={
              isTeacherOrAdmin &&
              data?.resources.find(r => r.id === selectedResource)?.authorId ===
                user?.id
            }
          />
        )}

        {/* Viewers Modal */}
        <Modal
          title={
            viewersResourceTitle
              ? `Visto por — ${viewersResourceTitle}`
              : 'Quién ha visto este recurso'
          }
          open={viewersModalOpen}
          onCancel={() => setViewersModalOpen(false)}
          footer={null}
          width={480}
          centered
        >
          {viewersLoading ? (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <Spin tip='Cargando...' />
            </div>
          ) : viewersList.length === 0 ? (
            <div
              style={{ textAlign: 'center', padding: '32px 0', color: '#999' }}
            >
              Nadie ha visto este recurso todavía
            </div>
          ) : (
            <List
              dataSource={viewersList}
              renderItem={viewer => {
                const name =
                  [viewer.firstName, viewer.lastName]
                    .filter(Boolean)
                    .join(' ') ||
                  viewer.email ||
                  'Usuario';
                const initials = name.slice(0, 2).toUpperCase();
                const date = new Date(viewer.viewedAt);
                const now = new Date();
                const hoursAgo = (now.getTime() - date.getTime()) / 3600000;
                const timeStr =
                  hoursAgo < 24
                    ? date.toLocaleTimeString('es-ES', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : date.toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                const count = viewer.viewCount ?? 1;
                return (
                  <List.Item>
                    <List.Item.Meta
                      avatar={
                        <Avatar icon={<UserOutlined />}>{initials}</Avatar>
                      }
                      title={name}
                      description={`Última vez: ${timeStr} · ${count} ${count === 1 ? 'vez' : 'veces'}`}
                    />
                  </List.Item>
                );
              }}
            />
          )}
        </Modal>

        {/* Resource Uploader Modal */}
        <Modal
          title='Subir Recurso Educativo'
          open={showUploader}
          onCancel={() => setShowUploader(false)}
          footer={null}
          width={800}
          centered
          destroyOnClose
        >
          {showUploader && (
            <ResourceUploader
              onSuccess={handleUploadSuccess}
              onCancel={() => setShowUploader(false)}
            />
          )}
        </Modal>
      </motion.div>
    </Page>
  );
};

export default EducationalResourcesPage;
