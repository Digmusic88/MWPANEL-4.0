/**
 * Página de Gestión de Rúbricas con Sistema de Carpetas Integrado
 * Versión mejorada que combina la funcionalidad existente con organización por carpetas
 */

import React, { useState, useEffect } from 'react';
import { DndProvider, useDrag } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import {
  Card,
  Button,
  Space,
  Typography,
  Tag,
  Dropdown,
  Modal,
  Drawer,
  message,
  Select,
  Row,
  Col,
  Empty,
  Tooltip,
  Tabs,
  Switch,
  Breadcrumb,
  Spin
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  EditOutlined,
  DeleteOutlined,
  EyeOutlined,
  CopyOutlined,
  ShareAltOutlined,
  MoreOutlined,
  SearchOutlined,
  FilterOutlined,
  PercentageOutlined,
  FolderOutlined,
  UnorderedListOutlined,
  HomeOutlined,
  AppstoreOutlined,
  DragOutlined,
  FilePdfOutlined
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { Rubric, useRubrics } from '../../hooks/useRubrics';
import RubricEditor from '../../components/rubrics/RubricEditor';
import RubricImporter from '../../components/rubrics/RubricImporter';
import RubricPdfImportModal from '../../components/rubrics/RubricPdfImportModal';
import RubricGrid from '../../components/rubrics/RubricGrid';
import RubricSharingModal from '../../components/rubrics/RubricSharingModal';
import RubricWeightEditor from '../../components/rubrics/RubricWeightEditor';
import FolderManager from '../../components/rubrics/FolderManager';
import FolderTree from '../../components/rubrics/FolderTree';
import FoldersErrorBoundary from '../../components/common/FoldersErrorBoundary';
import apiClient from '@services/apiClient';
import { RubricFoldersApiService } from '../../services/rubricFoldersApi';
import { Page, PageHeader, StatCard, DataTable, FilterBar, SectionCard } from '@/components/ui';
import { useResponsive } from '../../hooks/useResponsive';

const { Text } = Typography;
const { Option } = Select;
const { TabPane } = Tabs;

// Tipos para drag & drop
const ItemTypes = {
  RUBRIC: 'rubric',
};

interface RubricsPageWithFoldersProps {}

const RubricsPageWithFolders: React.FC<RubricsPageWithFoldersProps> = () => {
  const { isMobile, isTablet } = useResponsive();

  // Componente de fila de rúbrica draggable
  const DraggableRubricRow: React.FC<{ children: React.ReactNode; rubric?: Rubric }> = ({ children, rubric }) => {
    const [{ isDragging }, drag] = useDrag({
      type: ItemTypes.RUBRIC,
      item: { type: ItemTypes.RUBRIC, id: rubric?.id || '', rubricId: rubric?.id || '' },
      canDrag: !!rubric, // Only allow drag if rubric exists
      collect: (monitor) => ({
        isDragging: monitor.isDragging(),
      }),
    });

    return (
      <tr
        ref={drag}
        style={{
          opacity: isDragging ? 0.5 : 1,
          cursor: isDragging ? 'grabbing' : 'grab',
          backgroundColor: isDragging ? '#f0f8ff' : 'transparent',
        }}
      >
        {children}
      </tr>
    );
  };

  const {
    rubrics,
    loading,
    error,
    fetchRubrics,
    deleteRubric,
    publishRubric,
    updateRubric
  } = useRubrics();

  // Estados de filtrado y vista
  const [filteredRubrics, setFilteredRubrics] = useState<Rubric[]>([]);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [templateFilter, setTemplateFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'folders'>('folders');
  const [showFoldersPanel, setShowFoldersPanel] = useState(true);
  
  // Estados de datos
  const [subjectAssignments, setSubjectAssignments] = useState<Array<{ id: string; subject: { id: string; name: string; code: string } }>>([]);
  const [modalFolders, setModalFolders] = useState<Array<any>>([]);
  const [modalFoldersLoading, setModalFoldersLoading] = useState(false);
  
  // Modals
  const [editorVisible, setEditorVisible] = useState(false);
  const [importerVisible, setImporterVisible] = useState(false);
  const [pdfModalVisible, setPdfModalVisible] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [sharingVisible, setSharingVisible] = useState(false);
  const [weightEditorVisible, setWeightEditorVisible] = useState(false);
  const [moveRubricVisible, setMoveRubricVisible] = useState(false);
  
  // Estados de edición
  const [editingRubric, setEditingRubric] = useState<Rubric | null>(null);
  const [viewingRubric, setViewingRubric] = useState<Rubric | null>(null);
  const [sharingRubric, setSharingRubric] = useState<Rubric | null>(null);
  const [weightEditingRubric, setWeightEditingRubric] = useState<Rubric | null>(null);
  const [movingRubric, setMovingRubric] = useState<Rubric | null>(null);
  const [currentTeacherId, setCurrentTeacherId] = useState<string | null>(null);

  // Cargar datos iniciales
  useEffect(() => {
    fetchRubrics(true);
    fetchCurrentTeacherId();
    fetchSubjectAssignments();
  }, []);

  // Obtener ID del profesor actual
  const fetchCurrentTeacherId = async () => {
    try {
      const userResponse = await apiClient.get('/auth/me');
      const currentUser = userResponse.data;
      
      if (currentUser.role !== 'teacher' && currentUser.role !== 'admin') {
        console.error('Acceso denegado: Solo profesores y administradores pueden acceder a este panel');
        return;
      }
      
      const teachersResponse = await apiClient.get('/teachers');
      const teachers = teachersResponse.data;
      const currentTeacher = teachers.find((teacher: any) => teacher.user?.id === currentUser?.id);
      
      if (currentTeacher && currentTeacher.id) {
        setCurrentTeacherId(currentTeacher.id);
      } else {
        console.error('No se encontró el perfil de profesor para este usuario');
      }
    } catch (error) {
      console.error('Error al obtener ID del profesor:', error);
    }
  };

  // Obtener asignaturas del profesor
  const fetchSubjectAssignments = async () => {
    try {
      const response = await apiClient.get('/activities/teacher/subject-assignments');
      setSubjectAssignments(response.data);
    } catch (error: any) {
      console.error('Error fetching subject assignments:', error);
    }
  };

  // Filtrar rúbricas
  useEffect(() => {
    // CRITICAL: Prevent execution during loading to avoid race conditions
    if (loading) {
      return;
    }
    
    
    let filtered = [...rubrics];

    // Filtro por carpeta seleccionada
    if (selectedFolderId) {
      
      filtered = filtered.filter(rubric => {
        if (!rubric) {
          console.warn('⚠️ Invalid rubric in folder filter:', rubric);
          return false;
        }
        // Filtrar por folderId - incluir rúbricas que pertenecen a la carpeta seleccionada
        const matches = rubric.folderId === selectedFolderId;
        
        if (matches) {
        }
        return matches;
      });
    } else {
      // Si no hay carpeta seleccionada, mostrar solo rúbricas sin carpeta (carpeta raíz)
      
      filtered = filtered.filter(rubric => {
        if (!rubric) {
          console.warn('⚠️ Invalid rubric in root filter:', rubric);
          return false;
        }
        // Mostrar rúbricas que no tienen carpeta asignada (null o undefined)
        const isRoot = !rubric.folderId;
        
        if (isRoot) {
        }
        return isRoot;
      });
    }

    // Filtro por texto
    if (searchText) {
      filtered = filtered.filter(rubric => {
        if (!rubric || !rubric.name) {
          console.warn('⚠️ Invalid rubric in text filter:', rubric);
          return false;
        }
        return rubric.name.toLowerCase().includes(searchText.toLowerCase()) ||
               rubric.description?.toLowerCase().includes(searchText.toLowerCase());
      });
    }

    // Filtro académico por asignatura. Para registros antiguos sin relación
    // se mantiene una opción específica, evitando ocultarlos o reasignarlos
    // automáticamente.
    if (subjectFilter !== 'all') {
      filtered = filtered.filter(rubric => {
        if (subjectFilter === 'unassigned') return !rubric.subjectAssignmentId;
        return rubric.subjectAssignment?.subject?.id === subjectFilter;
      });
    }

    // Filtro por estado
    if (statusFilter !== 'all') {
      filtered = filtered.filter(rubric => {
        if (!rubric) {
          console.warn('⚠️ Invalid rubric in status filter:', rubric);
          return false;
        }
        return rubric.status === statusFilter;
      });
    }

    // Filtro por template
    if (templateFilter !== 'all') {
      const isTemplate = templateFilter === 'template';
      filtered = filtered.filter(rubric => {
        if (!rubric) {
          console.warn('⚠️ Invalid rubric in template filter:', rubric);
          return false;
        }
        return rubric.isTemplate === isTemplate;
      });
    }

    setFilteredRubrics(filtered);
  }, [rubrics, searchText, statusFilter, templateFilter, subjectFilter, selectedFolderId, loading]);

  // Estadísticas calculadas
  const stats = {
    total: filteredRubrics.length,
    active: filteredRubrics.filter(r => r.status === 'active').length,
    drafts: filteredRubrics.filter(r => r.status === 'draft').length,
    templates: filteredRubrics.filter(r => r.isTemplate).length
  };

  // Handlers para operaciones CRUD
  const handleNewRubric = () => {
    setEditingRubric(null);
    setEditorVisible(true);
  };

  const handleEditRubric = (rubric: Rubric) => {
    setEditingRubric(rubric);
    setEditorVisible(true);
  };

  const handleViewRubric = (rubric: Rubric) => {
    setViewingRubric(rubric);
    setViewerVisible(true);
  };

  const handleDeleteRubric = async (rubric: Rubric) => {
    Modal.confirm({
      title: '¿Eliminar rúbrica?',
      content: `¿Estás seguro de que quieres eliminar "${rubric.name}"?`,
      okText: 'Eliminar',
      okType: 'danger',
      cancelText: 'Cancelar',
      onOk: async () => {
        try {
          await deleteRubric(rubric.id);
          message.success('Rúbrica eliminada exitosamente');
        } catch (error) {
          message.error('Error al eliminar la rúbrica');
        }
      }
    });
  };

  const handleShareRubric = (rubric: Rubric) => {
    setSharingRubric(rubric);
    setSharingVisible(true);
  };

  const handleEditWeights = (rubric: Rubric) => {
    setWeightEditingRubric(rubric);
    setWeightEditorVisible(true);
  };

  const handleMoveRubric = async (rubric: Rubric) => {
    setMovingRubric(rubric);
    setMoveRubricVisible(true);
    
    // Cargar carpetas para el modal
    try {
      setModalFoldersLoading(true);
      const foldersData = await RubricFoldersApiService.getFolders(true);
      const validFolders = Array.isArray(foldersData) 
        ? foldersData.filter(folder => folder && folder.id && folder.name)
        : [];
      setModalFolders(validFolders);
    } catch (error) {
      console.error('Error loading folders for modal:', error);
      setModalFolders([]);
    } finally {
      setModalFoldersLoading(false);
    }
  };

  const handleImportRubric = () => {
    setImporterVisible(true);
  };

  const handleOperationSuccess = () => {
    setEditorVisible(false);
    setImporterVisible(false);
    fetchRubrics(true);
  };

  const handleCloseSharingModal = () => {
    setSharingVisible(false);
    setSharingRubric(null);
  };

  const handleCloseWeightEditor = () => {
    setWeightEditorVisible(false);
    setWeightEditingRubric(null);
    fetchRubrics(true);
  };

  const handleMoveRubricConfirm = async (folderId: string | null) => {
    if (!movingRubric) return;

    try {
      await RubricFoldersApiService.moveRubric({
        rubricId: movingRubric.id,
        folderId: folderId || undefined
      });
      message.success('Rúbrica movida exitosamente');
      setMoveRubricVisible(false);
      setMovingRubric(null);
      // Refrescar rúbricas para mostrar cambios inmediatamente
      await fetchRubrics(true);
    } catch (error) {
      console.error('Error moving rubric:', error);
      message.error('Error al mover la rúbrica');
    }
  };

  // Nueva función para activar/desactivar rúbricas
  const handleToggleRubricStatus = async (rubric: Rubric) => {
    const newStatus = rubric.status === 'draft' ? 'active' : 'draft';
    const actionText = newStatus === 'active' ? 'activar' : 'poner en borrador';
    
    try {
      if (newStatus === 'active') {
        // Usar el endpoint de publish para activar
        await publishRubric(rubric.id);
        message.success('Rúbrica activada exitosamente');
      } else {
        // Usar update para cambiar a borrador
        await updateRubric(rubric.id, { status: 'draft' });
        message.success('Rúbrica puesta en borrador');
      }
      // Refrescar la lista
      await fetchRubrics(true);
    } catch (error) {
      console.error(`Error trying to ${actionText} rubric:`, error);
      message.error(`Error al ${actionText} la rúbrica`);
    }
  };

  // Menu de acciones para cada rúbrica
  const getActionMenu = (rubric: Rubric) => ({
    items: [
      {
        key: 'share',
        label: 'Compartir',
        icon: <ShareAltOutlined />,
        onClick: () => handleShareRubric(rubric)
      },
      {
        key: 'weights',
        label: 'Editar Pesos',
        icon: <PercentageOutlined />,
        onClick: () => handleEditWeights(rubric)
      },
      {
        key: 'move',
        label: 'Mover a Carpeta',
        icon: <DragOutlined />,
        onClick: () => handleMoveRubric(rubric)
      },
      {
        key: 'toggle-status',
        label: rubric.status === 'draft' ? 'Activar Rúbrica' : 'Poner en Borrador',
        icon: rubric.status === 'draft' ? <EyeOutlined /> : <EditOutlined />,
        onClick: () => handleToggleRubricStatus(rubric)
      },
      {
        type: 'divider'
      },
      {
        key: 'delete',
        label: 'Eliminar',
        icon: <DeleteOutlined />,
        danger: true,
        onClick: () => handleDeleteRubric(rubric)
      }
    ]
  });

  // Columnas de la tabla
  const columns: ColumnsType<Rubric> = [
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (text: string, rubric: Rubric) => (
        <div>
          <Text strong style={{ color: '#1890ff', cursor: 'pointer' }} onClick={() => handleViewRubric(rubric)}>
            {text}
          </Text>
          {rubric.description && (
            <div>
              <Text type="secondary" style={{ fontSize: '12px' }}>
                {rubric.description}
              </Text>
            </div>
          )}
        </div>
      )
    },
    {
      title: 'Asignatura',
      key: 'subject',
      width: 190,
      render: (_, rubric: Rubric) =>
        rubric.subjectAssignment?.subject ? (
          <Tag color="geekblue">{rubric.subjectAssignment.subject.name}</Tag>
        ) : (
          <Text type="secondary">Sin asignatura</Text>
        ),
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      filters: [
        { text: 'Borrador', value: 'draft' },
        { text: 'Activo', value: 'active' },
        { text: 'Archivado', value: 'archived' }
      ],
      onFilter: (value, record) => record.status === value,
      render: (status: string, rubric: Rubric) => {
        const statusConfig = {
          draft: { color: 'orange', text: 'Borrador' },
          active: { color: 'green', text: 'Activo' },
          archived: { color: 'red', text: 'Archivado' }
        };
        const config = statusConfig[status as keyof typeof statusConfig] || { color: 'default', text: status };
        
        return (
          <Tooltip title={status === 'draft' ? 'Click para activar' : status === 'active' ? 'Click para poner en borrador' : 'Archivada'}>
            <Tag 
              color={config.color} 
              style={{ cursor: status !== 'archived' ? 'pointer' : 'default' }}
              onClick={() => status !== 'archived' && handleToggleRubricStatus(rubric)}
            >
              {config.text}
            </Tag>
          </Tooltip>
        );
      }
    },
    {
      title: 'Tipo',
      key: 'type',
      width: 120,
      render: (_, rubric: Rubric) => (
        <Space direction="vertical" size={2}>
          {rubric.isTemplate && (
            <Tag color="blue" style={{ margin: 0 }}>
              Plantilla
            </Tag>
          )}
          {rubric.sharedWith && rubric.sharedWith.length > 0 && (
            <Tag color="green" style={{ margin: 0 }}>
              Compartida
            </Tag>
          )}
          {rubric.isVisibleToFamilies && (
            <Tag color="cyan" style={{ margin: 0 }}>
              Familias
            </Tag>
          )}
        </Space>
      )
    },
    {
      title: 'Modificado',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 120,
      sorter: (a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime(),
      render: (date: string) => (
        <Text type="secondary" style={{ fontSize: '12px' }}>
          {new Date(date).toLocaleDateString()}
        </Text>
      )
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 120,
      render: (_, rubric: Rubric) => (
        <Space>
          <Tooltip title="Ver rúbrica">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => handleViewRubric(rubric)}
            />
          </Tooltip>
          <Tooltip title="Editar">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => handleEditRubric(rubric)}
            />
          </Tooltip>
          <Dropdown menu={getActionMenu(rubric)} trigger={['click']}>
            <Button type="text" size="small" icon={<MoreOutlined />} />
          </Dropdown>
        </Space>
      )
    }
  ];

  const renderBreadcrumb = () => {
    if (!selectedFolderId) {
      return (
        <Breadcrumb>
          <Breadcrumb.Item>
            <HomeOutlined />
            <span>Carpeta Raíz</span>
          </Breadcrumb.Item>
        </Breadcrumb>
      );
    }
    
    return (
      <Breadcrumb>
        <Breadcrumb.Item>
          <Button
            type="text"
            size="small"
            icon={<HomeOutlined />}
            onClick={() => setSelectedFolderId(null)}
          >
            Carpeta Raíz
          </Button>
        </Breadcrumb.Item>
        <Breadcrumb.Item>
          <FolderOutlined />
          <span>Carpeta seleccionada</span>
        </Breadcrumb.Item>
      </Breadcrumb>
    );
  };

  return (
    <DndProvider backend={HTML5Backend}>
      <Page>
      <PageHeader
        title="Gestión de Rúbricas"
        subtitle="Organiza y gestiona tus rúbricas con el nuevo sistema de carpetas"
        actions={
          <Space wrap>
            <Switch
              checkedChildren={<FolderOutlined />}
              unCheckedChildren={<UnorderedListOutlined />}
              checked={showFoldersPanel}
              onChange={setShowFoldersPanel}
            />
            <Tooltip title={isMobile ? 'Nueva Rúbrica' : ''}>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={handleNewRubric}
              >
                {isMobile ? null : 'Nueva Rúbrica'}
              </Button>
            </Tooltip>
            <Tooltip title={isMobile ? 'Importar desde ChatGPT' : ''}>
              <Button
                icon={<ImportOutlined />}
                onClick={handleImportRubric}
              >
                {isMobile ? null : 'Importar desde ChatGPT'}
              </Button>
            </Tooltip>
            <Tooltip title={isMobile ? 'Crear desde PDF' : ''}>
              <Button
                icon={<FilePdfOutlined />}
                onClick={() => setPdfModalVisible(true)}
              >
                {isMobile ? null : 'Crear desde PDF'}
              </Button>
            </Tooltip>
          </Space>
        }
      />

      {/* Estadísticas */}
      <Row gutter={16} style={{ marginBottom: '16px' }}>
        <Col xs={12} md={6}>
          <StatCard title="Total" value={stats.total} tone="blue" />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Activas" value={stats.active} tone="green" />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Borradores" value={stats.drafts} tone="amber" />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Plantillas" value={stats.templates} tone="blue" />
        </Col>
      </Row>

      {/* Breadcrumb */}
      <Card size="small" style={{ marginBottom: '16px' }}>
        {renderBreadcrumb()}
      </Card>

      {/* Panel de carpetas (opcional) - Bloque independiente */}
      {showFoldersPanel && (
        <div style={{ marginBottom: '32px' }}>
          <FoldersErrorBoundary fallbackTitle="Error en Sistema de Carpetas">
            <FolderManager
              onRubricsFolderChange={setSelectedFolderId}
              initialFolderId={selectedFolderId || undefined}
              rubrics={rubrics}
              onViewRubric={handleViewRubric}
              onEditRubric={handleEditRubric}
              onDeleteRubric={handleDeleteRubric}
            />
          </FoldersErrorBoundary>
        </div>
      )}
      
      {/* Lista de rúbricas - Bloque independiente completamente separado */}
      <div style={{ marginTop: showFoldersPanel ? '24px' : '0', marginBottom: '40px' }}>
          <SectionCard
            title="Rúbricas"
            style={{ width: '100%' }}
            bodyStyle={{ overflow: 'visible' }}
            extra={
              <FilterBar
                search={{
                  value: searchText,
                  onChange: setSearchText,
                  placeholder: 'Buscar rúbricas...',
                }}
              >
                <Select
                  aria-label="Filtrar rúbricas por asignatura"
                  placeholder="Asignatura"
                  value={subjectFilter}
                  onChange={setSubjectFilter}
                  showSearch
                  optionFilterProp="label"
                  style={{ minWidth: 190 }}
                  options={[
                    { value: 'all', label: 'Todas las asignaturas' },
                    ...Array.from(
                      new Map(
                        [
                          ...subjectAssignments.map(assignment => assignment.subject),
                          ...rubrics
                            .map(rubric => rubric.subjectAssignment?.subject)
                            .filter(Boolean),
                        ].map(subject => [
                          subject!.id,
                          {
                            value: subject!.id,
                            label: subject!.name,
                          },
                        ]),
                      ).values(),
                    ).sort((a, b) => a.label.localeCompare(b.label, 'es')),
                    { value: 'unassigned', label: 'Sin asignatura' },
                  ]}
                />
                <Select
                  placeholder="Estado"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  style={{ width: 120 }}
                >
                  <Option value="all">Todos</Option>
                  <Option value="draft">Borrador</Option>
                  <Option value="active">Activo</Option>
                  <Option value="archived">Archivado</Option>
                </Select>
                <Select
                  placeholder="Tipo"
                  value={templateFilter}
                  onChange={setTemplateFilter}
                  style={{ width: 120 }}
                >
                  <Option value="all">Todos</Option>
                  <Option value="template">Plantillas</Option>
                  <Option value="rubric">Rúbricas</Option>
                </Select>
              </FilterBar>
            }
          >
            {error ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Text type="danger">Error al cargar las rúbricas: {error}</Text>
                <br />
                <Button onClick={() => fetchRubrics(true)} style={{ marginTop: '16px' }}>
                  Reintentar
                </Button>
              </div>
            ) : (() => {
              return filteredRubrics.length === 0 && !loading;
            })() ? (
              <Empty
                description={selectedFolderId ? "No hay rúbricas en esta carpeta" : "No se encontraron rúbricas"}
                image={selectedFolderId ? <FolderOutlined style={{ fontSize: 48, color: '#d9d9d9' }} /> : Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button type="primary" icon={<PlusOutlined />} onClick={handleNewRubric}>
                  {selectedFolderId ? "Crear Rúbrica en Carpeta" : "Crear Primera Rúbrica"}
                </Button>
              </Empty>
            ) : (() => {
              return (
                <DataTable
                  columns={columns}
                  dataSource={filteredRubrics}
                  rowKey="id"
                  loading={loading}
                  components={{
                    body: {
                      row: (props: any) => {
                        const rubric = filteredRubrics.find(r => r?.id === props['data-row-key']);
                        if (!rubric) {
                          // Fallback for when rubric is not found during loading
                          return <tr {...props}>{props.children}</tr>;
                        }
                        return <DraggableRubricRow rubric={rubric} {...props} />;
                      }
                    }
                  }}
                  pagination={{
                    pageSize: 10,
                    showSizeChanger: true,
                    showQuickJumper: true,
                    showTotal: (total, range) => `${range[0]}-${range[1]} de ${total} rúbricas`
                  }}
                  mobileCardRender={(rubric: Rubric, index: number) => {
                    const statusConfig = {
                      draft: { color: 'orange', text: 'Borrador' },
                      active: { color: 'green', text: 'Activo' },
                      archived: { color: 'red', text: 'Archivado' }
                    };
                    const config = statusConfig[rubric.status as keyof typeof statusConfig] || { color: 'default', text: rubric.status };

                    return (
                      <Card key={rubric.id || index} size="small" className="mb-3">
                        <Space direction="vertical" size="small" className="w-full" style={{ width: '100%' }}>
                          <div>
                            <Text
                              strong
                              style={{ color: '#1890ff', cursor: 'pointer' }}
                              onClick={() => handleViewRubric(rubric)}
                            >
                              {rubric.name}
                            </Text>
                            {rubric.description && (
                              <div>
                                <Text type="secondary" style={{ fontSize: '12px' }}>
                                  {rubric.description}
                                </Text>
                              </div>
                            )}
                            <div style={{ marginTop: 6 }}>
                              {rubric.subjectAssignment?.subject ? (
                                <Tag color="geekblue">
                                  {rubric.subjectAssignment.subject.name}
                                </Tag>
                              ) : (
                                <Tag>Sin asignatura</Tag>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Tag
                              color={config.color}
                              style={{ cursor: rubric.status !== 'archived' ? 'pointer' : 'default', margin: 0 }}
                              onClick={() => rubric.status !== 'archived' && handleToggleRubricStatus(rubric)}
                            >
                              {config.text}
                            </Tag>
                            <Space size={2}>
                              {rubric.isTemplate && <Tag color="blue" style={{ margin: 0 }}>Plantilla</Tag>}
                              {rubric.sharedWith && rubric.sharedWith.length > 0 && (
                                <Tag color="green" style={{ margin: 0 }}>Compartida</Tag>
                              )}
                              {rubric.isVisibleToFamilies && <Tag color="cyan" style={{ margin: 0 }}>Familias</Tag>}
                            </Space>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, paddingTop: 8, borderTop: '1px solid #f0f0f0' }}>
                            <Tooltip title="Ver rúbrica">
                              <Button
                                type="text"
                                size="small"
                                icon={<EyeOutlined />}
                                onClick={() => handleViewRubric(rubric)}
                              />
                            </Tooltip>
                            <Tooltip title="Editar">
                              <Button
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => handleEditRubric(rubric)}
                              />
                            </Tooltip>
                            <Dropdown menu={getActionMenu(rubric)} trigger={['click']}>
                              <Button type="text" size="small" icon={<MoreOutlined />} />
                            </Dropdown>
                          </div>
                        </Space>
                      </Card>
                    );
                  }}
                />
              );
            })()}
          </SectionCard>
        </div>

      {/* Modals */}
      <RubricEditor
        visible={editorVisible}
        onCancel={() => setEditorVisible(false)}
        onSuccess={handleOperationSuccess}
        editingRubric={editingRubric}
        subjectAssignments={subjectAssignments}
      />

      <RubricImporter
        visible={importerVisible}
        onClose={() => setImporterVisible(false)}
        onSuccess={handleOperationSuccess}
      />

      <RubricPdfImportModal
        visible={pdfModalVisible}
        onClose={() => setPdfModalVisible(false)}
        onSuccess={handleOperationSuccess}
        subjectAssignments={subjectAssignments}
      />

      {isMobile ? (
        <Drawer
          title={viewingRubric?.name || 'Rúbrica'}
          open={viewerVisible}
          onClose={() => setViewerVisible(false)}
          placement="bottom"
          height="90vh"
          styles={{ body: { padding: 12, overflow: 'auto' } }}
          footer={
            <div className="flex gap-2">
              <Button block onClick={() => setViewerVisible(false)}>
                Cerrar
              </Button>
              <Button
                block
                type="primary"
                icon={<EditOutlined />}
                onClick={() => {
                  if (viewingRubric) {
                    setViewerVisible(false);
                    handleEditRubric(viewingRubric);
                  }
                }}
              >
                Editar
              </Button>
            </div>
          }
        >
          {viewingRubric && (
            <div className="overflow-auto">
              <RubricGrid
                rubric={viewingRubric}
                editable={false}
                viewMode="view"
              />
            </div>
          )}
        </Drawer>
      ) : (
        <Modal
          title={viewingRubric?.name}
          open={viewerVisible}
          onCancel={() => setViewerVisible(false)}
          width={isTablet ? '95%' : Math.min(window.innerWidth - 32, 1600)}
          centered
          footer={[
            <Button key="close" onClick={() => setViewerVisible(false)}>
              Cerrar
            </Button>,
            <Button
              key="edit"
              type="primary"
              icon={<EditOutlined />}
              onClick={() => {
                if (viewingRubric) {
                  setViewerVisible(false);
                  handleEditRubric(viewingRubric);
                }
              }}
            >
              Editar
            </Button>
          ]}
        >
          {viewingRubric && (
            <div style={{ overflowX: 'auto' }}>
              <RubricGrid
                rubric={viewingRubric}
                editable={false}
                viewMode="view"
              />
            </div>
          )}
        </Modal>
      )}

      <RubricSharingModal
        visible={sharingVisible}
        onCancel={handleCloseSharingModal}
        rubric={sharingRubric}
        currentTeacherId={currentTeacherId || ''}
      />

      <RubricWeightEditor
        visible={weightEditorVisible}
        onCancel={handleCloseWeightEditor}
        rubric={weightEditingRubric}
        onSuccess={handleCloseWeightEditor}
      />

      {/* Modal para mover rúbrica - Layout mejorado */}
      <Modal
        title="Mover Rúbrica a Carpeta"
        open={moveRubricVisible}
        onCancel={() => setMoveRubricVisible(false)}
        onOk={() => handleMoveRubricConfirm(selectedFolderId)}
        okText="Mover"
        cancelText="Cancelar"
        width={isMobile ? '95%' : 600}
        styles={{
          body: { padding: '20px 0' }
        }}
      >
        <div style={{ marginBottom: '20px' }}>
          <Text>¿Dónde quieres mover la rúbrica "<strong>{movingRubric?.name}</strong>"?</Text>
        </div>
        
        <div style={{ 
          maxHeight: '400px', 
          overflow: 'auto',
          border: '1px solid #d9d9d9',
          borderRadius: '6px',
          padding: '16px',
          backgroundColor: '#fafafa'
        }}>
          {modalFoldersLoading ? (
            <div style={{ textAlign: 'center', padding: '40px' }}>
              <Spin size="large" />
              <div style={{ marginTop: 16 }}>
                <Text type="secondary">Cargando carpetas...</Text>
              </div>
            </div>
          ) : modalFolders.length === 0 ? (
            <Empty 
              description="No hay carpetas disponibles"
              image={<FolderOutlined style={{ fontSize: 48, color: '#d9d9d9' }} />}
            />
          ) : (
            <FolderTree
              folders={modalFolders}
              onFolderSelect={(folder) => setSelectedFolderId(folder?.id || null)}
              onCreateFolder={() => {}} // No permitir crear en el modal
              onEditFolder={() => {}} // No permitir editar en el modal  
              onDeleteFolder={() => {}} // No permitir eliminar en el modal
              selectedFolderId={selectedFolderId}
              loading={false}
              allowDragDrop={false} // Sin drag & drop en el modal
            />
          )}
        </div>
      </Modal>
      </Page>
    </DndProvider>
  );
};

export default RubricsPageWithFolders;
