import React, { useState, useEffect, useMemo } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import {
  Layout,
  Breadcrumb,
  Button,
  Space,
  Input,
  Select,
  Row,
  Col,
  Tabs,
  Card,
  Empty,
  Spin,
  Modal,
  message,
  Dropdown,
  Badge,
  Typography,
  Divider,
  Tag,
  Form,
  Upload,
  Alert,
  Radio,
  Checkbox,
  List,
  Progress
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  FilterOutlined,
  AppstoreOutlined,
  BarsOutlined,
  FolderOutlined,
  FileOutlined,
  HomeOutlined,
  MoreOutlined,
  ReloadOutlined,
  SettingOutlined,
  EditOutlined,
  UploadOutlined,
  FileTextOutlined,
  CodeOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  ShareAltOutlined,
  FormOutlined,
  InboxOutlined,
  TeamOutlined,
  UserOutlined,
  LockOutlined,
  BookOutlined,
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../hooks/useAuth';
import { useCurrentAcademicYear } from '../../hooks/useCurrentAcademicYear';
import { useLessonsWorkspace, useLessonsFolder, useLessonsResource } from '../../hooks/useLessons';
import useSubjects from '../../hooks/useSubjects';
import LessonsWorkspaceCard from '../../components/lessons/LessonsWorkspaceCard';
import LessonsFolderCard from '../../components/lessons/LessonsFolderCard';
import LessonsResourceCard from '../../components/lessons/LessonsResourceCard';
import LessonsResourceViewer from '../../components/lessons/LessonsResourceViewer';
import TsxArtifactViewer from '../../components/lessons/TsxArtifactViewer';
import SortableResourceCard from '../../components/lessons/SortableResourceCard';
import TsxTemplateHelper from '../../components/lessons/TsxTemplateHelper';
import type {
  LessonWorkspace,
  LessonFolder,
  LessonResource,
  LessonResourceType,
  LessonResourceVisibility,
  LessonsViewMode,
  LessonResourceFilters,
  CreateLessonWorkspaceRequest,
  CreateLessonFolderRequest,
  CreateLessonResourceRequest
} from '../../types/lessons';
import type { LessonResourceAudienceMode, LessonWorkspaceStudent } from '../../types/lessons';
import { Page, PageHeader, FilterBar } from '@/components/ui';
import apiClient from '@/services/apiClient';
import lessonsApi, { lessonsUtils } from '../../services/lessonsApi';
import CreateWorkModal from '../../components/teacher/CreateWorkModal';
import '../../components/lessons/lesson-library.css';

const { Content, Sider } = Layout;
const { Option } = Select;
const { Text } = Typography;
const { TabPane } = Tabs;

interface NavigationState {
  currentWorkspace: LessonWorkspace | null;
  currentFolder: LessonFolder | null;
  breadcrumbs: Array<{ title: string; key: string; onClick?: () => void }>;
}

interface AcademicYearOption {
  id: string;
  name: string;
  isArchived: boolean;
}

const LessonsMainPage: React.FC = () => {
  const { user } = useAuth();
  const [navigation, setNavigation] = useState<NavigationState>({
    currentWorkspace: null,
    currentFolder: null,
    breadcrumbs: [{ title: 'Biblioteca docente', key: 'home' }]
  });

  const [viewMode, setViewMode] = useState<LessonsViewMode>({
    view: 'list',
    sortBy: 'orderIndex',
    sortOrder: 'asc'
  });

  const [filters, setFilters] = useState<LessonResourceFilters>({
    search: '',
    type: 'all',
    visibility: 'all',
    tags: [],
    isActive: true,
    includeShared: false,
    ownOnly: false
  });

  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState<'workspace' | 'folder' | 'resource'>('workspace');
  const [createLoading, setCreateLoading] = useState(false);
  const [editingResource, setEditingResource] = useState<LessonResource | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTsxEditModal, setShowTsxEditModal] = useState(false);
  const [previewingResource, setPreviewingResource] = useState<LessonResource | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [selectedResourceType, setSelectedResourceType] = useState<string>('');
  const [uploadedTsxFile, setUploadedTsxFile] = useState<File | null>(null);
  const [uploadedResourceFile, setUploadedResourceFile] = useState<File | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [workspaceStudents, setWorkspaceStudents] = useState<LessonWorkspaceStudent[]>([]);
  const [sharingResource, setSharingResource] = useState<LessonResource | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [taskResource, setTaskResource] = useState<LessonResource | null>(null);
  const [taskInitialValues, setTaskInitialValues] = useState<any>(null);
  const [showTsxTemplateHelper, setShowTsxTemplateHelper] = useState(false);
  const [workspaceToClone, setWorkspaceToClone] = useState<LessonWorkspace | null>(null);
  const [editingWorkspace, setEditingWorkspace] = useState<LessonWorkspace | null>(null);
  const [workspaceHeaderFile, setWorkspaceHeaderFile] = useState<File | null>(null);
  const [workspaceHeaderPreview, setWorkspaceHeaderPreview] = useState<string>();
  const [removeWorkspaceHeader, setRemoveWorkspaceHeader] = useState(false);
  const [editingFolder, setEditingFolder] = useState<LessonFolder | null>(null);
  const [cloneAcademicYears, setCloneAcademicYears] = useState<AcademicYearOption[]>([]);
  const [cloneTargetYearId, setCloneTargetYearId] = useState<string>();
  const [cloneLoading, setCloneLoading] = useState(false);
  const [workspaceYear, setWorkspaceYear] = useState<string>('current');
  const [workspaceSearch, setWorkspaceSearch] = useState('');
  
  // Form instances
  const [workspaceForm] = Form.useForm();
  const [workspaceEditForm] = Form.useForm();
  const [folderForm] = Form.useForm();
  const [folderEditForm] = Form.useForm();
  const [resourceForm] = Form.useForm();
  const [editResourceForm] = Form.useForm();
  const [shareForm] = Form.useForm();
  const selectedAudienceMode = Form.useWatch('audienceMode', resourceForm);
  const editAudienceMode = Form.useWatch('mode', shareForm);
  const editedWorkspaceAssignmentId = Form.useWatch('subjectAssignmentId', workspaceEditForm);

  const workspaceAcademicYear = (workspace: LessonWorkspace): string | undefined => {
    if (typeof workspace.academicYear === 'string') return workspace.academicYear;
    return workspace.academicYear?.name
      || workspace.historicalAcademicYear?.name
      || workspace.classGroup?.academicYear;
  };

  const { currentAcademicYear } = useCurrentAcademicYear();

  // Drag and Drop sensors - simplified to avoid initialization issues
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px of movement required before drag starts
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // API Hooks
  const {
    workspaces,
    loading: workspacesLoading,
    error: workspacesError,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    archiveWorkspace,
    unarchiveWorkspace,
    cloneWorkspace,
    refetch: refetchWorkspaces
  } = useLessonsWorkspace({
    includeStats: true,
    includeFolders: false,
    isActive: true,
  });

  const workspaceYears = useMemo(
    () => Array.from(new Set(workspaces.map(workspaceAcademicYear).filter(Boolean) as string[])).sort().reverse(),
    [workspaces],
  );
  const visibleWorkspaces = useMemo(() => {
    const query = workspaceSearch.trim().toLocaleLowerCase('es');
    return workspaces.filter((workspace) => {
      const selectedAcademicYear = workspaceYear === 'current'
        ? currentAcademicYear?.name
        : workspaceYear;
      if (selectedAcademicYear && selectedAcademicYear !== 'all' && workspaceAcademicYear(workspace) !== selectedAcademicYear) return false;
      if (!query) return true;
      return [workspace.name, workspace.subject?.name, workspace.classGroup?.name, workspaceAcademicYear(workspace)]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase('es').includes(query));
    });
  }, [currentAcademicYear?.name, workspaceSearch, workspaceYear, workspaces]);

  const {
    folders,
    loading: foldersLoading,
    error: foldersError,
    createFolder,
    updateFolder,
    deleteFolder,
    reorderFolders,
    refetch: refetchFolders
  } = useLessonsFolder({
    workspaceId: navigation.currentWorkspace?.id,
    isActive: true,
    includeStats: true,
    sortBy: viewMode.sortBy === 'orderIndex' ? 'orderIndex' : viewMode.sortBy,
    sortOrder: viewMode.sortOrder === 'asc' ? 'ASC' : 'DESC'
  });

  const {
    resources,
    pagination,
    loading: resourcesLoading,
    error: resourcesError,
    createResource,
    updateResource,
    deleteResource,
    shareResource,
    reorderResources,
    refetch: refetchResources
  } = useLessonsResource({
    folderId: navigation.currentFolder?.id,
    search: filters.search || undefined,
    type: filters.type !== 'all' ? filters.type as LessonResourceType : undefined,
    visibility: filters.visibility !== 'all' ? filters.visibility as LessonResourceVisibility : undefined,
    isActive: filters.isActive,
    includeShared: filters.includeShared,
    ownOnly: filters.ownOnly,
    page: 1,
    limit: 20,
    sortBy: viewMode.sortBy,
    sortOrder: viewMode.sortOrder === 'asc' ? 'ASC' : 'DESC'
  });

  // Filter resources to prevent undefined errors - MOVED after resources hook
  const validResources = resources.filter(resource => resource && resource.id);

  // Subjects Hook for workspace creation
  const {
    teacherSubjects,
    loading: subjectsLoading,
    fetchTeacherSubjects
  } = useSubjects();

  const teachingAssignmentOptions = useMemo(() => teacherSubjects.map((assignment) => {
    const subjectName = assignment.subject?.name?.trim() || 'Asignatura sin nombre';
    const groupName = assignment.classGroup?.name?.trim() || 'Grupo sin nombre';
    return {
      value: assignment.id,
      label: `${subjectName} · ${groupName}`,
    };
  }), [teacherSubjects]);

  // Fetch teacher subjects when user is available
  useEffect(() => {
    if (user?.teacherId) {
      fetchTeacherSubjects(user.teacherId);
    }
  }, [user?.teacherId]);

  // Navigation handlers
  const handleWorkspaceSelect = (workspace: LessonWorkspace) => {
    const workspaceTitle = workspace.name?.trim() || workspace.subject?.name || 'Biblioteca';
    setNavigation({
      currentWorkspace: workspace,
      currentFolder: null,
      breadcrumbs: [
        { title: 'Biblioteca docente', key: 'home', onClick: () => navigateToHome() },
        { title: workspaceTitle, key: workspace.id }
      ]
    });
    setSelectedItems(new Set());
  };

  const handleFolderSelect = (folder: LessonFolder) => {
    setNavigation(prev => ({
      ...prev,
      currentFolder: folder,
      breadcrumbs: [
        { title: 'Biblioteca docente', key: 'home', onClick: () => navigateToHome() },
        { 
          title: prev.currentWorkspace?.name?.trim() || prev.currentWorkspace?.subject?.name || 'Biblioteca',
          key: prev.currentWorkspace?.id || 'workspace',
          onClick: () => navigateToWorkspace()
        },
        { title: folder.name, key: folder.id }
      ]
    }));
    setSelectedItems(new Set());
  };

  const navigateToHome = () => {
    setNavigation({
      currentWorkspace: null,
      currentFolder: null,
      breadcrumbs: [{ title: 'Biblioteca docente', key: 'home' }]
    });
    setSelectedItems(new Set());
  };

  const navigateToWorkspace = () => {
    if (navigation.currentWorkspace) {
      setNavigation(prev => ({
        ...prev,
        currentFolder: null,
        breadcrumbs: [
          { title: 'Biblioteca docente', key: 'home', onClick: () => navigateToHome() },
          { title: prev.currentWorkspace?.name?.trim() || prev.currentWorkspace?.subject?.name || 'Biblioteca', key: prev.currentWorkspace?.id || 'workspace' }
        ]
      }));
      setSelectedItems(new Set());
    }
  };

  // Filter handlers
  const handleSearchChange = (value: string) => {
    setFilters(prev => ({ ...prev, search: value }));
  };

  const handleFilterChange = (key: keyof LessonResourceFilters, value: any) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  // Create handlers
  const handleCreateClick = (type: 'workspace' | 'folder' | 'resource') => {
    setCreateType(type);
    if (type === 'resource') {
      resourceForm.setFieldsValue({ audienceMode: 'PRIVATE', studentIds: [] });
      if (navigation.currentWorkspace) {
        lessonsApi.resource.getWorkspaceStudents(navigation.currentWorkspace.id)
          .then(setWorkspaceStudents)
          .catch(() => setWorkspaceStudents([]));
      }
    }
    setShowCreateModal(true);
  };

  // Form submission handlers
  const handleWorkspaceSubmit = async (values: any) => {
    try {
      setCreateLoading(true);
      const workspaceData: CreateLessonWorkspaceRequest = {
        subjectAssignmentId: values.subjectAssignmentId,
        name: values.name?.trim() || undefined,
        description: values.description?.trim() || undefined,
        isActive: true
      };
      
      const newWorkspace = await createWorkspace(workspaceData);
      setShowCreateModal(false);
      workspaceForm.resetFields();
      refetchWorkspaces();
      
      message.success('Workspace creado exitosamente');
      
      // Navigate to the new workspace
      handleWorkspaceSelect(newWorkspace);
    } catch (error: any) {
      console.error('Error creating workspace:', error);
      message.error('Error al crear workspace: ' + (error.response?.data?.message || error.message));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleFolderSubmit = async (values: any) => {
    if (!navigation.currentWorkspace) return;
    
    try {
      setCreateLoading(true);
      const folderData: CreateLessonFolderRequest = {
        name: values.name,
        description: values.description,
        isActive: true
      };
      
      const newFolder = await createFolder(navigation.currentWorkspace.id, folderData);
      setShowCreateModal(false);
      folderForm.resetFields();
      refetchFolders();
      
      message.success('Lección creada exitosamente');
    } catch (error: any) {
      console.error('Error creating folder:', error);
      message.error('Error al crear lección: ' + (error.response?.data?.message || error.message));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleResourceSubmit = async (values: any) => {
    if (!navigation.currentFolder) return;
    
    try {
      setCreateLoading(true);
      
      const resourceData: any = {
        name: values.name,
        description: values.description,
        type: values.type,
        visibility: 'PRIVATE',
        tags: values.tags || [],
        isActive: true
      };

      // If it's a TSX resource and we have an uploaded file, read the content
      if (values.type === 'TSX_ARTIFACT' && uploadedTsxFile) {
        try {
          message.loading('🔧 Aplicando auto-correcciones y validando archivo TSX...', 0);
          const { validateTsxCode, sanitizeTsxCode } = await import('../../utils/tsxValidator');
          const { autoFixTsxCode } = await import('../../utils/tsxAutoFixer');
          
          const tsxContent = await readTsxFileContent(uploadedTsxFile);
          
          // STEP 1: Apply auto-fixes FIRST
          const autoFixResult = autoFixTsxCode(tsxContent);
          const codeToValidate = autoFixResult.wasFixed ? autoFixResult.fixedCode! : tsxContent;
          
          // STEP 2: Then validate the auto-fixed code
          const validation = validateTsxCode(codeToValidate);
          if (!validation.isValid) {
            message.destroy();
            
            // Show detailed error with remaining issues after auto-fix
            const errorDetails = [
              ...validation.errors,
              ...(autoFixResult.remainingIssues || [])
            ];
            
            message.error({
              content: `TSX contiene errores que no pudieron corregirse automáticamente: ${errorDetails.slice(0, 3).join(', ')}${errorDetails.length > 3 ? ` y ${errorDetails.length - 3} más...` : ''}`,
              duration: 8
            });
            setCreateLoading(false);
            return;
          }

          // Use auto-fixed and validated code
          const finalCode = validation.sanitizedCode || sanitizeTsxCode(codeToValidate);
          
          // Store the auto-fixed and sanitized code
          resourceData.sourceCode = finalCode;
          
          message.destroy();
          
          if (autoFixResult.wasFixed) {
            message.success(`✅ TSX procesado exitosamente. ${autoFixResult.fixesApplied.length} correcciones aplicadas automáticamente.`);
          } else {
            message.success('✅ Archivo TSX validado y procesado correctamente');
          }
        } catch (tsxError: any) {
          message.destroy();
          message.error(`Error al procesar el archivo TSX: ${tsxError.message}`);
          setCreateLoading(false);
          return;
        }
      }
      
      let createdResource: LessonResource;
      if (values.type === 'FILE' || values.type === 'PRESENTATION') {
        if (!uploadedResourceFile) {
          message.error(values.type === 'PRESENTATION' ? 'Selecciona una presentación' : 'Selecciona un archivo');
          return;
        }
        const formData = new FormData();
        formData.append('file', uploadedResourceFile);
        formData.append('name', values.name);
        formData.append('description', values.description || '');
        formData.append('type', values.type);
        formData.append('visibility', 'PRIVATE');
        setUploadPercent(20);
        createdResource = await lessonsApi.resource.createFile(navigation.currentFolder.id, formData);
        setUploadPercent(100);
      } else if (values.type === 'YOUTUBE_LINK') {
        const videoId = lessonsUtils.extractYouTubeId(values.youtubeUrl || '');
        if (!videoId) throw new Error('La dirección de YouTube no es válida');
        createdResource = await lessonsApi.resource.createYouTube(navigation.currentFolder.id, {
          ...resourceData,
          youtubeUrl: values.youtubeUrl,
          youtubeVideoId: videoId,
        });
      } else if (values.type === 'WEB_LINK') {
        createdResource = await lessonsApi.resource.createWebLink(navigation.currentFolder.id, {
          ...resourceData,
          webUrl: values.webUrl,
        });
      } else if (values.type === 'INTERNAL_DOC') {
        createdResource = await lessonsApi.resource.createDocument(navigation.currentFolder.id, {
          ...resourceData,
          htmlContent: values.htmlContent,
        });
      } else if (values.type === 'TSX_ARTIFACT') {
        if (!resourceData.sourceCode) throw new Error('Selecciona un archivo TSX o una plantilla');
        createdResource = await lessonsApi.resource.createTsxArtifact(navigation.currentFolder.id, resourceData);
      } else {
        createdResource = await createResource(navigation.currentFolder.id, resourceData);
      }

      await lessonsApi.resource.setAudience(
        createdResource.id,
        (values.audienceMode || 'PRIVATE') as LessonResourceAudienceMode,
        values.studentIds || [],
      );
      setShowCreateModal(false);
      resourceForm.resetFields();
      setSelectedResourceType(null);
      setUploadedTsxFile(null);
      setUploadedResourceFile(null);
      setUploadPercent(0);
      refetchResources();
      
      message.success('Recurso creado exitosamente');
    } catch (error: any) {
      console.error('Error creating resource:', error);
      message.error('Error al crear recurso: ' + (error.response?.data?.message || error.message));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleModalCancel = () => {
    setShowCreateModal(false);
    workspaceForm.resetFields();
    folderForm.resetFields();
    resourceForm.resetFields();
    setSelectedResourceType('');
    setUploadedTsxFile(null);
    setUploadedResourceFile(null);
    setUploadPercent(0);
  };

  // TSX file upload handlers
  const handleTsxFileUpload = async (file: File) => {
    // Import validators and auto-fixer
    const { validateTsxFile, validateTsxCode } = await import('../../utils/tsxValidator');
    const { autoFixTsxCode } = await import('../../utils/tsxAutoFixer');
    
    // Validate file first
    const fileValidation = validateTsxFile(file);
    if (!fileValidation.isValid) {
      message.error(`Archivo no válido: ${fileValidation.errors.join(', ')}`);
      return false;
    }

    try {
      // Read file content
      const content = await readTsxFileContent(file);
      // Try to auto-fix the code
      const autoFixResult = autoFixTsxCode(content);
      
      if (autoFixResult.wasFixed) {
        // Show auto-correction confirmation modal
        Modal.confirm({
          title: '🔧 Código TSX Auto-Corregido',
          width: 900,
          content: (
            <div>
              <div style={{ marginBottom: 16 }}>
                <Text>Se han aplicado las siguientes correcciones automáticas:</Text>
              </div>
              
              <div style={{ 
                maxHeight: 200, 
                overflowY: 'auto', 
                marginBottom: 16,
                padding: 12,
                backgroundColor: '#f6ffed',
                border: '1px solid #b7eb8f',
                borderRadius: 6
              }}>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {autoFixResult.fixesApplied.map((fix, index) => (
                    <li key={index} style={{ color: '#52c41a', marginBottom: 4 }}>
                      ✅ {fix}
                    </li>
                  ))}
                </ul>
              </div>
              
              {autoFixResult.remainingIssues.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <Text type="warning" style={{ fontWeight: 'bold' }}>Problemas restantes:</Text>
                  <div style={{ 
                    maxHeight: 120, 
                    overflowY: 'auto', 
                    marginTop: 8,
                    padding: 12,
                    backgroundColor: '#fffbe6',
                    border: '1px solid #ffe58f',
                    borderRadius: 6
                  }}>
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                      {autoFixResult.remainingIssues.map((issue, index) => (
                        <li key={index} style={{ color: '#fa8c16', marginBottom: 4 }}>
                          ⚠️ {issue}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              
              <div style={{ 
                maxHeight: 250,
                overflow: 'auto',
                backgroundColor: '#f6f8fa', 
                padding: 12, 
                borderRadius: 4,
                fontFamily: 'monospace',
                fontSize: 12,
                border: '1px solid #e1e4e8'
              }}>
                <Text strong>Vista previa del código corregido:</Text>
                <pre style={{ margin: '8px 0 0 0', whiteSpace: 'pre-wrap' }}>
                  {autoFixResult.fixedCode?.substring(0, 800)}
                  {autoFixResult.fixedCode && autoFixResult.fixedCode.length > 800 && '\n\n... (código completo se usará)'}
                </pre>
              </div>
            </div>
          ),
          okText: '✅ Usar Código Corregido',
          cancelText: '📋 Ver Plantillas Seguras',
          onOk: () => {
            // Create a new file with the corrected code
            const correctedBlob = new Blob([autoFixResult.fixedCode || content], { type: 'text/plain' });
            const correctedFile = new File([correctedBlob], file.name, { type: file.type });
            setUploadedTsxFile(correctedFile);
            
            message.success(`✅ Archivo ${file.name} auto-corregido y listo para usar`);
          },
          onCancel: () => {
            // Show template helper instead
            setShowTsxTemplateHelper(true);
          }
        });
        
        return false;
      }
      
      // If no fixes were needed, validate normally
      const codeValidation = validateTsxCode(content);
      
      if (!codeValidation.isValid) {
        console.error('❌ TSX validation failed:', codeValidation.errors);
        
        // Show error with options for templates
        Modal.error({
          title: '❌ Código TSX con Problemas Críticos',
          width: 800,
          content: (
            <div>
              <div style={{ marginBottom: 16 }}>
                <Text>Se encontraron problemas críticos que no pudieron ser corregidos automáticamente:</Text>
              </div>
              
              <div style={{ 
                maxHeight: 200, 
                overflowY: 'auto', 
                marginBottom: 16,
                padding: 12,
                backgroundColor: '#fff2f0',
                border: '1px solid #ffccc7',
                borderRadius: 6
              }}>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {codeValidation.errors.map((error, index) => (
                    <li key={index} style={{ color: '#ff4d4f', marginBottom: 4 }}>
                      ❌ {error}
                    </li>
                  ))}
                </ul>
              </div>
              
              <div style={{ 
                padding: 16, 
                backgroundColor: '#e6f7ff', 
                border: '1px solid #91d5ff',
                borderRadius: 6,
                marginBottom: 16
              }}>
                <Text style={{ color: '#1890ff' }}>
                  💡 <strong>Opciones disponibles:</strong>
                </Text>
                <ul style={{ marginTop: 8, marginBottom: 0 }}>
                  <li>✨ <strong>Ver Plantillas Seguras:</strong> Usa plantillas pre-validadas</li>
                  <li>🔧 <strong>Generar Componente Seguro:</strong> Crear componente básico con tu contenido</li>
                </ul>
              </div>
            </div>
          ),
          okText: '📋 Ver Plantillas Seguras',
          onOk: () => {
            setShowTsxTemplateHelper(true);
          }
        });
        
        return false;
      }
      
      // Show warnings if any (but allow upload)
      if (codeValidation.warnings.length > 0) {
        Modal.warning({
          title: '⚠️ Advertencias en el código TSX',
          content: (
            <div>
              <p>Se detectaron patrones que podrían mejorarse:</p>
              <ul>
                {codeValidation.warnings.map((warning, index) => (
                  <li key={index} style={{ color: '#fa8c16', marginBottom: 4 }}>
                    ⚠️ {warning}
                  </li>
                ))}
              </ul>
              <p style={{ marginTop: 16, color: '#52c41a' }}>
                ✅ El archivo se cargará correctamente, pero considera revisar estos elementos.
              </p>
            </div>
          )
        });
      }

      setUploadedTsxFile(file);
      message.success(`✅ Archivo ${file.name} validado y cargado correctamente`);
      return false; // Prevent auto upload
      
    } catch (error: any) {
      console.error('❌ Error processing TSX file:', error);
      
      // Show error with template option
      Modal.error({
        title: '❌ Error al Procesar Archivo TSX',
        content: (
          <div>
            <p>No se pudo procesar el archivo TSX:</p>
            <p style={{ color: '#ff4d4f', fontFamily: 'monospace', backgroundColor: '#fff2f0', padding: 8, borderRadius: 4 }}>
              {error.message}
            </p>
            <div style={{ 
              marginTop: 16, 
              padding: 12, 
              backgroundColor: '#e6f7ff', 
              border: '1px solid #91d5ff',
              borderRadius: 4
            }}>
              <Text style={{ color: '#1890ff' }}>
                💡 <strong>Solución recomendada:</strong> Usa las plantillas TSX seguras para evitar errores de sintaxis y seguridad.
              </Text>
            </div>
          </div>
        ),
        okText: '📋 Ver Plantillas Seguras',
        onOk: () => {
          setShowTsxTemplateHelper(true);
        }
      });
      
      return false;
    }
  };

  const readTsxFileContent = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        resolve(content);
      };
      reader.onerror = () => reject(new Error('Error al leer el archivo'));
      reader.readAsText(file);
    });
  };

  // Resource editing handlers
  const handleResourceEdit = (resource: LessonResource) => {
    // Set editing resource first
    setEditingResource(resource);
    
    // For TSX components, open code editor instead of metadata editor
    if (resource.type === 'TSX_ARTIFACT') {
      setShowTsxEditModal(true);
    } else {
      setShowEditModal(true);
      // Pre-fill form with resource data
      editResourceForm.setFieldsValue({
        name: resource.name,
        description: resource.description,
        type: resource.type,
        tags: resource.tags || []
      });
    }
  };

  const handleResourceEditSubmit = async (values: any) => {
    if (!editingResource) return;
    
    try {
      setCreateLoading(true);
      const updateData = {
        name: values.name,
        description: values.description,
        tags: values.tags || []
      };
      
      await updateResource(editingResource.id, updateData);
      setShowEditModal(false);
      editResourceForm.resetFields();
      setEditingResource(null);
      refetchResources();
      
      message.success('Recurso actualizado exitosamente');
    } catch (error: any) {
      console.error('Error updating resource:', error);
      message.error('Error al actualizar recurso: ' + (error.response?.data?.message || error.message));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleEditModalCancel = () => {
    setShowEditModal(false);
    editResourceForm.resetFields();
    setEditingResource(null);
  };

  // TSX editing handlers
  const handleTsxCodeSave = async (sourceCode: string) => {
    if (!editingResource) return;
    
    try {
      setCreateLoading(true);
      const updateData = {
        sourceCode: sourceCode
      };
      
      await updateResource(editingResource.id, updateData);
      
      setShowTsxEditModal(false);
      setEditingResource(null);
      refetchResources();
      
      message.success('Código TSX actualizado exitosamente');
    } catch (error: any) {
      console.error('❌ [handleTsxCodeSave] Error updating TSX code:', error);
      console.error('❌ [handleTsxCodeSave] Error response:', error.response);
      console.error('❌ [handleTsxCodeSave] Error data:', error.response?.data);
      message.error('Error al actualizar código TSX: ' + (error.response?.data?.message || error.message));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleTsxEditCancel = () => {
    setShowTsxEditModal(false);
    setEditingResource(null);
  };

  // TSX Template helper handlers
  const handleUseTemplate = (templateCode: string, filename: string) => {
    // Create a file-like object from the template
    const blob = new Blob([templateCode], { type: 'text/plain' });
    const file = new File([blob], filename, { type: 'text/plain' });
    
    setUploadedTsxFile(file);
    message.success(`Template ${filename} cargado correctamente`);
  };

  // Resource preview handlers
  const handleResourcePreview = (resource: LessonResource) => {
    setPreviewingResource(resource);
    setShowPreviewModal(true);
  };

  const handleResourceShare = async (resource: LessonResource) => {
    if (!navigation.currentWorkspace) return;
    setSharingResource(resource);
    setShareLoading(true);
    try {
      const [students, audience] = await Promise.all([
        lessonsApi.resource.getWorkspaceStudents(navigation.currentWorkspace.id),
        lessonsApi.resource.getAudience(resource.id),
      ]);
      setWorkspaceStudents(students);
      shareForm.setFieldsValue({
        mode: audience.mode,
        studentIds: audience.selectedStudentIds,
      });
    } catch (error: any) {
      setSharingResource(null);
      message.error(error?.response?.data?.message || 'No se pudo cargar la configuración de acceso');
    } finally {
      setShareLoading(false);
    }
  };

  const handleAudienceSave = async () => {
    if (!sharingResource) return;
    const values = await shareForm.validateFields();
    setShareLoading(true);
    try {
      await lessonsApi.resource.setAudience(sharingResource.id, values.mode, values.studentIds || []);
      message.success('Destinatarios actualizados');
      setSharingResource(null);
      shareForm.resetFields();
      refetchResources();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudieron actualizar los destinatarios');
    } finally {
      setShareLoading(false);
    }
  };

  const handleCreateTaskFromResource = async (resource: LessonResource) => {
    if (!navigation.currentWorkspace) return;
    try {
      const [audience, quizzes] = await Promise.all([
        lessonsApi.resource.getAudience(resource.id),
        lessonsApi.quiz.list(resource.id),
      ]);
      setTaskInitialValues({
        title: `Actividad con ${resource.name}`,
        description: resource.description || `Trabaja con el material «${resource.name}».`,
        instructions: `Abre el material «${resource.name}» desde esta tarea y sigue las indicaciones.`,
        targetStudentIds: audience.mode === 'SELECTED' ? audience.selectedStudentIds : undefined,
        lessonResourceIds: [resource.id],
        materialName: resource.name,
        taskType: quizzes.length ? 'quiz' : 'assignment',
      });
      setTaskResource(resource);
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo preparar la tarea');
    }
  };

  const handlePreviewModalClose = () => {
    setShowPreviewModal(false);
    setPreviewingResource(null);
  };

  const handleResourceDelete = async (resource: LessonResource) => {
    try {
      Modal.confirm({
        title: 'Borrar este material',
        content: `«${resource.name}» dejará de aparecer y se retirará de los alumnos con quienes estuviera compartido. Se conservará internamente si ya está vinculado a una tarea o al historial.`,
        okText: 'Sí, borrar material',
        okType: 'danger',
        cancelText: 'Conservar material',
        centered: true,
        onOk: async () => {
          await deleteResource(resource.id);
          message.success('Material retirado de la biblioteca');
          refetchResources();
        }
      });
    } catch (error: any) {
      console.error('Error deleting resource:', error);
      message.error('Error al eliminar recurso: ' + (error.response?.data?.message || error.message));
    }
  };

  // Drag and Drop handler
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || !navigation.currentFolder) return;

    if (active.id !== over.id) {
      const oldIndex = validResources.findIndex(resource => resource.id === active.id);
      const newIndex = validResources.findIndex(resource => resource.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        // Optimistically update the UI
        const newResources = arrayMove(validResources, oldIndex, newIndex);
        const resourceIds = newResources.map(resource => resource.id);

        try {
          await reorderResources(navigation.currentFolder.id, resourceIds);
          message.success('Orden actualizado exitosamente');
          refetchResources();
        } catch (error: any) {
          console.error('Error reordering resources:', error);
          message.error('Error al reordenar recursos: ' + (error.response?.data?.message || error.message));
          // Refetch to restore original order
          refetchResources();
        }
      }
    }
  };

  const handleWorkspaceArchive = async (workspace: LessonWorkspace) => {
    try {
      Modal.confirm({
        title: '¿Archivar workspace?',
        content: `¿Estás seguro de que deseas archivar el workspace "${workspace.subject?.name} - ${workspace.classGroup?.name}"? Podrás restaurarlo más tarde.`,
        okText: 'Archivar',
        okType: 'primary',
        cancelText: 'Cancelar',
        onOk: async () => {
          await archiveWorkspace(workspace.id);
          message.success('Workspace archivado exitosamente');
          refetchWorkspaces();
          // Clear navigation if this was the current workspace
          if (navigation.currentWorkspace?.id === workspace.id) {
            navigateToHome();
          }
        }
      });
    } catch (error: any) {
      console.error('Error archiving workspace:', error);
      message.error('Error al archivar workspace: ' + (error.response?.data?.message || error.message));
    }
  };

  const handleWorkspaceDelete = (workspace: LessonWorkspace) => {
    const title = workspace.name?.trim() || workspace.subject?.name || 'esta biblioteca';
    Modal.confirm({
      title: 'Borrar biblioteca y empezar de cero',
      content: (
        <div className="space-y-2">
          <p>Vas a retirar <strong>“{title}”</strong>, todas sus lecciones y sus materiales.</p>
          <p>Los enlaces compartidos dejarán de funcionar. Los datos se conservarán de forma segura si estaban vinculados a tareas o al historial.</p>
          <p>Después podrás crear una biblioteca nueva y vacía para esta misma asignación.</p>
        </div>
      ),
      okText: 'Sí, borrar biblioteca',
      okType: 'danger',
      cancelText: 'Conservar biblioteca',
      centered: true,
      onOk: async () => {
        await deleteWorkspace(workspace.id);
        if (navigation.currentWorkspace?.id === workspace.id) navigateToHome();
        await refetchWorkspaces();
      },
    });
  };

  const clearWorkspaceHeaderDraft = () => {
    if (workspaceHeaderPreview) URL.revokeObjectURL(workspaceHeaderPreview);
    setWorkspaceHeaderFile(null);
    setWorkspaceHeaderPreview(undefined);
    setRemoveWorkspaceHeader(false);
  };

  const handleWorkspaceEdit = async (workspace: LessonWorkspace) => {
    clearWorkspaceHeaderDraft();
    setEditingWorkspace(workspace);
    workspaceEditForm.setFieldsValue({
      name: workspace.name || '',
      description: workspace.description || '',
      subjectAssignmentId: workspace.subjectAssignmentId,
    });
    if (workspace.headerDriveFileId) {
      try {
        const blob = await lessonsApi.workspace.getHeaderBlob(workspace.id);
        setWorkspaceHeaderPreview(URL.createObjectURL(blob));
      } catch {
        message.warning('No se pudo cargar la cabecera actual; puedes sustituirla o usar la automática.');
      }
    }
  };

  const selectWorkspaceHeader = (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      message.error('La cabecera debe ser una imagen JPG, PNG o WebP');
      return false;
    }
    if (file.size > 8 * 1024 * 1024) {
      message.error('La imagen no puede superar 8 MB');
      return false;
    }
    if (workspaceHeaderPreview) URL.revokeObjectURL(workspaceHeaderPreview);
    setWorkspaceHeaderFile(file);
    setWorkspaceHeaderPreview(URL.createObjectURL(file));
    setRemoveWorkspaceHeader(false);
    return false;
  };

  const handleWorkspaceEditSubmit = async (values: {
    name?: string;
    description?: string;
    subjectAssignmentId?: string;
  }) => {
    if (!editingWorkspace) return;
    setCreateLoading(true);
    try {
      let updated = await updateWorkspace(editingWorkspace.id, {
        name: values.name?.trim() || '',
        description: values.description?.trim() || '',
        subjectAssignmentId: editingWorkspace.isHistorical ? undefined : values.subjectAssignmentId,
      });
      if (workspaceHeaderFile) {
        updated = await lessonsApi.workspace.uploadHeader(editingWorkspace.id, workspaceHeaderFile);
      } else if (removeWorkspaceHeader && editingWorkspace.headerDriveFileId) {
        updated = await lessonsApi.workspace.deleteHeader(editingWorkspace.id);
      }
      setEditingWorkspace(null);
      workspaceEditForm.resetFields();
      clearWorkspaceHeaderDraft();
      if (navigation.currentWorkspace?.id === updated.id) {
        setNavigation((previous) => ({ ...previous, currentWorkspace: updated }));
      }
      await refetchWorkspaces();
      message.success('Biblioteca actualizada');
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudo actualizar la biblioteca');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleFolderEdit = (folder: LessonFolder) => {
    setEditingFolder(folder);
    folderEditForm.setFieldsValue({ name: folder.name, description: folder.description || '' });
  };

  const handleFolderEditSubmit = async (values: { name: string; description?: string }) => {
    if (!editingFolder) return;
    setCreateLoading(true);
    try {
      const updated = await updateFolder(editingFolder.id, {
        name: values.name.trim(),
        description: values.description?.trim() || '',
      });
      setEditingFolder(null);
      folderEditForm.resetFields();
      if (navigation.currentFolder?.id === updated.id) {
        setNavigation((previous) => ({ ...previous, currentFolder: updated }));
      }
      await refetchFolders();
    } finally {
      setCreateLoading(false);
    }
  };

  const handleFolderArchive = (folder: LessonFolder) => {
    Modal.confirm({
      title: 'Borrar esta lección y su contenido',
      content: `“${folder.name}” y sus materiales dejarán de aparecer y se retirarán de sus destinatarios. Se conservarán internamente si forman parte del historial. Después podrás crear otra lección vacía con el mismo nombre.`,
      okText: 'Sí, borrar lección',
      okType: 'danger',
      cancelText: 'Conservar lección',
      centered: true,
      onOk: async () => {
        await deleteFolder(folder.id);
        await refetchFolders();
      },
    });
  };

  const handleWorkspaceUnarchive = async (workspace: LessonWorkspace) => {
    try {
      Modal.confirm({
        title: '¿Restaurar workspace?',
        content: `¿Estás seguro de que deseas restaurar el workspace "${workspace.subject?.name} - ${workspace.classGroup?.name}"?`,
        okText: 'Restaurar',
        okType: 'primary',
        cancelText: 'Cancelar',
        onOk: async () => {
          await unarchiveWorkspace(workspace.id);
          message.success('Workspace restaurado exitosamente');
          refetchWorkspaces();
        }
      });
    } catch (error: any) {
      console.error('Error unarchiving workspace:', error);
      message.error('Error al restaurar workspace: ' + (error.response?.data?.message || error.message));
    }
  };

  const handleWorkspaceClone = async (workspace: LessonWorkspace) => {
    try {
      setCloneLoading(true);
      const response = await apiClient.get('/academic-years');
      const years = (Array.isArray(response.data) ? response.data : [])
        .filter((year: AcademicYearOption) => !year.isArchived && year.name !== workspace.classGroup?.academicYear);
      setCloneAcademicYears(years);
      setCloneTargetYearId(undefined);
      setWorkspaceToClone(workspace);
    } catch (error: any) {
      message.error('No se pudieron cargar los cursos académicos: ' + (error.response?.data?.message || error.message));
    } finally {
      setCloneLoading(false);
    }
  };

  const confirmWorkspaceClone = async () => {
    if (!workspaceToClone || !cloneTargetYearId) return;
    setCloneLoading(true);
    try {
      await cloneWorkspace(workspaceToClone.id, cloneTargetYearId);
      setWorkspaceToClone(null);
      setCloneTargetYearId(undefined);
      refetchWorkspaces();
    } finally {
      setCloneLoading(false);
    }
  };

  // Selection handlers
  const handleItemSelect = (id: string) => {
    setSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const clearSelection = () => {
    setSelectedItems(new Set());
  };

  // Get current view content
  const getCurrentContent = () => {
    if (!navigation.currentWorkspace) {
      // Show workspaces
      return (
        <div>
          <div className="lesson-library-hero">
            <div className="lesson-library-hero__copy">
              <span className="lesson-library-hero__eyebrow">Biblioteca docente</span>
              <h1>Tu colección de aula, siempre preparada</h1>
              <p>Ordena cada asignatura en lecciones, reúne materiales de cualquier formato y compártelos cuando estén listos.</p>
            </div>
            <div className="lesson-library-hero__mark" aria-hidden="true"><BookOutlined /></div>
          </div>
          <PageHeader
            title="Estanterías por asignatura"
            subtitle="Cada espacio reúne el contenido de una asignatura y un grupo concretos."
            actions={
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => handleCreateClick('workspace')}
                size="large"
              >
                Nuevo espacio
              </Button>
            }
          />

          <Card size="small" style={{ marginBottom: 16 }}>
            <Row gutter={[12, 12]} align="middle">
              <Col xs={24} md={15}>
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  value={workspaceSearch}
                  onChange={(event) => setWorkspaceSearch(event.target.value)}
                  placeholder="Buscar por biblioteca, asignatura o grupo"
                  aria-label="Buscar bibliotecas"
                />
              </Col>
              <Col xs={24} md={9}>
                <Select
                  value={workspaceYear}
                  onChange={setWorkspaceYear}
                  style={{ width: '100%' }}
                  aria-label="Filtrar por curso académico"
                  options={[
                    {
                      value: 'current',
                      label: currentAcademicYear?.name
                        ? `Curso actual · ${currentAcademicYear.name}`
                        : 'Curso actual',
                    },
                    { value: 'all', label: 'Todos los cursos académicos' },
                    ...workspaceYears
                      .filter((year) => year !== currentAcademicYear?.name)
                      .map((year) => ({ value: year, label: `Curso ${year}` })),
                  ]}
                />
              </Col>
            </Row>
          </Card>

          <Row gutter={[12, 12]} className="lesson-library-steps">
            {[
              { icon: <FolderOutlined />, title: '1. Organiza', text: 'Crea lecciones o unidades dentro de cada asignatura.' },
              { icon: <UploadOutlined />, title: '2. Añade materiales', text: 'Sube archivos, vídeos, enlaces, textos o recursos interactivos.' },
              { icon: <ShareAltOutlined />, title: '3. Comparte o crea una tarea', text: 'Elige todo el grupo o alumnos concretos y reutiliza el material.' },
            ].map((step) => (
              <Col xs={24} md={8} key={step.title}>
                <div className="lesson-library-step">
                  <Space align="start">
                    <span className="lesson-library-step__number">{step.icon}</span>
                    <div><Text strong>{step.title}</Text><br /><Text type="secondary">{step.text}</Text></div>
                  </Space>
                </div>
              </Col>
            ))}
          </Row>

          {workspacesLoading ? (
            <div className="flex justify-center py-12">
              <Spin size="large" />
            </div>
          ) : workspacesError ? (
            <div className="text-center py-12">
              <Text type="danger">{workspacesError}</Text>
              <div className="mt-4">
                <Button onClick={refetchWorkspaces} icon={<ReloadOutlined />}>
                  Reintentar
                </Button>
              </div>
            </div>
          ) : workspaces.length === 0 ? (
            <Empty
              description="Aún no tienes espacios de trabajo"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            >
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => handleCreateClick('workspace')}
              >
                Crear mi primer espacio
              </Button>
            </Empty>
          ) : visibleWorkspaces.length === 0 ? (
            <Empty description="No hay bibliotecas que coincidan con estos filtros" />
          ) : (
            <Row gutter={[18, 18]}>
              {visibleWorkspaces.map(workspace => (
                <Col key={workspace.id} xs={24} md={12} xl={8}>
                  <LessonsWorkspaceCard
                    workspace={workspace}
                    onSelect={handleWorkspaceSelect}
                    onEdit={handleWorkspaceEdit}
                    onArchive={handleWorkspaceArchive}
                    onDelete={handleWorkspaceDelete}
                    onUnarchive={handleWorkspaceUnarchive}
                    onClone={handleWorkspaceClone}
                    selected={selectedItems.has(workspace.id)}
                  />
                </Col>
              ))}
            </Row>
          )}
        </div>
      );
    }

    if (!navigation.currentFolder) {
      // Show folders
      return (
        <div>
          <PageHeader
            title={`${navigation.currentWorkspace.name?.trim() || navigation.currentWorkspace.subject?.name || 'Biblioteca'} · Lecciones`}
            subtitle={`${navigation.currentWorkspace.subject?.name || 'Sin asignatura vinculada'} · ${navigation.currentWorkspace.isHistorical ? `Archivo ${workspaceAcademicYear(navigation.currentWorkspace) || 'histórico'}` : (navigation.currentWorkspace.classGroup?.name || 'Sin grupo')} · ${navigation.currentWorkspace.teacher?.name || 'Sin responsable'}`}
            actions={
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => handleCreateClick('folder')}
                size="large"
              >
                Nueva Lección
              </Button>
            }
          />

          {foldersLoading ? (
            <div className="flex justify-center py-12">
              <Spin size="large" />
            </div>
          ) : foldersError ? (
            <div className="text-center py-12">
              <Text type="danger">{foldersError}</Text>
              <div className="mt-4">
                <Button onClick={refetchFolders} icon={<ReloadOutlined />}>
                  Reintentar
                </Button>
              </div>
            </div>
          ) : folders.length === 0 ? (
            <Empty
              description="No hay lecciones creadas en este workspace"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            >
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => handleCreateClick('folder')}
              >
                Crear primera lección
              </Button>
            </Empty>
          ) : (
            <Row gutter={[16, 16]}>
              {folders.map(folder => (
                <Col key={folder.id} xs={24} lg={12}>
                  <LessonsFolderCard
                    folder={folder}
                    subjectName={navigation.currentWorkspace?.subject?.name}
                    onSelect={handleFolderSelect}
                    onEdit={handleFolderEdit}
                    onDelete={handleFolderArchive}
                    selected={selectedItems.has(folder.id)}
                  />
                </Col>
              ))}
            </Row>
          )}
        </div>
      );
    }

    // Show resources
    return (
      <div>
        <PageHeader
          title={navigation.currentFolder.name}
          subtitle={navigation.currentFolder.description || 'Recursos de la lección'}
          actions={
            <Space>
              <Button
                icon={viewMode.view === 'grid' ? <BarsOutlined /> : <AppstoreOutlined />}
                onClick={() => setViewMode(prev => ({
                  ...prev,
                  view: prev.view === 'grid' ? 'list' : 'grid'
                }))}
              >
                {viewMode.view === 'grid' ? 'Lista' : 'Cuadrícula'}
              </Button>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => handleCreateClick('resource')}
                size="large"
              >
                Nuevo Recurso
              </Button>
            </Space>
          }
        />

        {/* Filters */}
        <FilterBar
          search={{
            value: filters.search,
            onChange: handleSearchChange,
            placeholder: 'Buscar recursos...',
          }}
        >
          <Select
            placeholder="Tipo"
            value={filters.type}
            onChange={(value) => handleFilterChange('type', value)}
            style={{ width: 160 }}
          >
            <Option value="all">Todos los tipos</Option>
            <Option value="FILE">Archivos</Option>
            <Option value="YOUTUBE_LINK">Videos</Option>
            <Option value="WEB_LINK">Enlaces</Option>
            <Option value="INTERNAL_DOC">Documentos</Option>
            <Option value="PRESENTATION">Presentaciones</Option>
            <Option value="TSX_ARTIFACT">Componentes</Option>
          </Select>
          <Select
            placeholder="Visibilidad"
            value={filters.visibility}
            onChange={(value) => handleFilterChange('visibility', value)}
            style={{ width: 160 }}
          >
            <Option value="all">Todas</Option>
            <Option value="PRIVATE">Privado</Option>
            <Option value="CLASS">Clase</Option>
            <Option value="SCHOOL">Escuela</Option>
            <Option value="PUBLIC">Público</Option>
          </Select>
          <Space wrap>
            <Button
              type={filters.includeShared ? 'primary' : 'default'}
              size="small"
              onClick={() => handleFilterChange('includeShared', !filters.includeShared)}
            >
              Compartidos conmigo
            </Button>
            <Button
              type={filters.ownOnly ? 'primary' : 'default'}
              size="small"
              onClick={() => handleFilterChange('ownOnly', !filters.ownOnly)}
            >
              Solo míos
            </Button>
          </Space>
        </FilterBar>

        {resourcesLoading ? (
          <div className="flex justify-center py-12">
            <Spin size="large" />
          </div>
        ) : resourcesError ? (
          <div className="text-center py-12">
            <Text type="danger">{resourcesError}</Text>
            <div className="mt-4">
              <Button onClick={refetchResources} icon={<ReloadOutlined />}>
                Reintentar
              </Button>
            </div>
          </div>
        ) : resources.length === 0 ? (
          <Empty
            description="No hay recursos en esta lección"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          >
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => handleCreateClick('resource')}
            >
              Agregar primer recurso
            </Button>
          </Empty>
        ) : (
          <>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={validResources.map(r => r.id)}
                strategy={viewMode.view === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}
              >
                {viewMode.view === 'grid' ? (
                  <Row gutter={[16, 16]}>
                    {validResources.map(resource => (
                      <Col key={resource.id} xs={24} sm={12} md={8} lg={6}>
                        <SortableResourceCard
                          id={resource.id}
                          resource={resource}
                          selected={selectedItems.has(resource.id)}
                          viewMode="grid"
                          onPreview={handleResourcePreview}
                          onEdit={handleResourceEdit}
                          onDelete={handleResourceDelete}
                          onShare={handleResourceShare}
                          onCreateTask={handleCreateTaskFromResource}
                        />
                      </Col>
                    ))}
                  </Row>
                ) : (
                  <div className="space-y-2">
                    {validResources.map(resource => (
                      <SortableResourceCard
                        key={resource.id}
                        id={resource.id}
                        resource={resource}
                        selected={selectedItems.has(resource.id)}
                        viewMode="list"
                        onPreview={handleResourcePreview}
                        onEdit={handleResourceEdit}
                        onDelete={handleResourceDelete}
                        onShare={handleResourceShare}
                        onCreateTask={handleCreateTaskFromResource}
                      />
                    ))}
                  </div>
                )}
              </SortableContext>
            </DndContext>

            {/* Pagination info */}
            {pagination && pagination.totalPages > 1 && (
              <div className="text-center mt-6">
                <Text type="secondary">
                  Mostrando {resources.length} de {pagination.total} recursos
                </Text>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="lesson-library-shell">
      <Layout className="min-h-screen">
        <Content className="p-3 md:p-6">
        <Page maxWidth={1500}>
          {/* Header */}
          <div className="lesson-library-topbar">
            <Breadcrumb className="mb-4">
              {navigation.breadcrumbs.map((crumb, index) => (
                <Breadcrumb.Item key={crumb.key}>
                  {crumb.onClick ? (
                    <Button type="link" onClick={crumb.onClick} className="p-0 h-auto">
                      {crumb.title}
                    </Button>
                  ) : (
                    <span>{crumb.title}</span>
                  )}
                </Breadcrumb.Item>
              ))}
            </Breadcrumb>

            {/* Quick stats */}
            {navigation.currentWorkspace && (
              <Row gutter={[16, 16]} className="mt-4">
                <Col xs={12} md={6}>
                  <Card size="small">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-600">
                        {navigation.currentWorkspace.stats?.totalFolders || 0}
                      </div>
                      <div className="text-gray-500">Lecciones</div>
                    </div>
                  </Card>
                </Col>
                <Col xs={12} md={6}>
                  <Card size="small">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-600">
                        {navigation.currentWorkspace.stats?.totalResources || 0}
                      </div>
                      <div className="text-gray-500">Recursos</div>
                    </div>
                  </Card>
                </Col>
                <Col xs={12} md={6}>
                  <Card size="small">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-orange-600">
                        {navigation.currentFolder?.stats?.totalViews || 0}
                      </div>
                      <div className="text-gray-500">Vistas</div>
                    </div>
                  </Card>
                </Col>
                <Col xs={12} md={6}>
                  <Card size="small">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-emerald-700">
                        {selectedItems.size}
                      </div>
                      <div className="text-gray-500">Seleccionados</div>
                    </div>
                  </Card>
                </Col>
              </Row>
            )}
          </div>

          {/* Main content */}
          <div className="lesson-library-content">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${navigation.currentWorkspace?.id || 'home'}-${navigation.currentFolder?.id || 'workspace'}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
              >
                {getCurrentContent()}
              </motion.div>
            </AnimatePresence>
          </div>
        </Page>
        </Content>
      </Layout>

      {/* Create Modal */}
      <Modal
        title="Duplicar workspace en otro curso"
        open={!!workspaceToClone}
        onCancel={() => !cloneLoading && setWorkspaceToClone(null)}
        onOk={confirmWorkspaceClone}
        okText="Duplicar estructura"
        cancelText="Cancelar"
        confirmLoading={cloneLoading}
        okButtonProps={{ disabled: !cloneTargetYearId }}
        destroyOnClose
      >
        <Typography.Paragraph>
          Se copiará la estructura de carpetas de <Text strong>{workspaceToClone?.subject?.name} · {workspaceToClone?.classGroup?.name}</Text>,
          sin copiar archivos, alumnos ni calificaciones.
        </Typography.Paragraph>
        <Select
          value={cloneTargetYearId}
          onChange={setCloneTargetYearId}
          placeholder="Selecciona el curso académico de destino"
          style={{ width: '100%' }}
          options={cloneAcademicYears.map((year) => ({ value: year.id, label: year.name }))}
          notFoundContent="No hay otro curso académico disponible"
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Debe existir una asignación inequívoca del mismo profesor y materia en el curso elegido.
        </Typography.Paragraph>
      </Modal>

      <Modal
        title="Editar biblioteca"
        open={!!editingWorkspace}
        onCancel={() => {
          if (createLoading) return;
          setEditingWorkspace(null);
          workspaceEditForm.resetFields();
          clearWorkspaceHeaderDraft();
        }}
        footer={null}
        destroyOnClose
      >
        <Form
          form={workspaceEditForm}
          layout="vertical"
          onFinish={handleWorkspaceEditSubmit}
          className="mt-5"
        >
          <Alert
            type="info"
            showIcon
            className="mb-4"
            message={editingWorkspace?.isHistorical ? 'Biblioteca histórica' : 'Nombre visible y vínculo académico'}
            description={editingWorkspace?.isHistorical
              ? 'Este archivo conserva los materiales del curso original. Puedes cambiar su nombre o descripción, pero no altera asignaciones ni grupos actuales.'
              : 'El nombre solo identifica esta biblioteca. La asignación vinculada determina la materia, el grupo y qué alumnos pueden recibir sus recursos.'}
          />
          {!editingWorkspace?.isHistorical && (
            <Form.Item
              name="subjectAssignmentId"
              label="Asignatura y grupo vinculados"
              rules={[{ required: true, message: 'Selecciona una asignación docente' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                loading={subjectsLoading}
                placeholder="Busca una asignatura o grupo"
                options={teachingAssignmentOptions}
              />
            </Form.Item>
          )}
          {editingWorkspace && editedWorkspaceAssignmentId !== editingWorkspace.subjectAssignmentId && (
            <Alert
              type="warning"
              showIcon
              className="mb-4"
              message="Vas a cambiar el grupo académico"
              description="Se conservarán las lecciones y archivos, pero los materiales compartidos volverán a privado para evitar que el grupo anterior mantenga acceso. Después podrás compartirlos con el nuevo grupo."
            />
          )}
          <Form.Item
            name="name"
            label="Nombre visible (opcional)"
            extra="En blanco se utilizará el nombre oficial de la asignatura."
            rules={[{ max: 255, message: 'El nombre no puede superar 255 caracteres' }]}
          >
            <Input placeholder="Nombre de esta biblioteca" />
          </Form.Item>
          <Form.Item name="description" label="Descripción (opcional)">
            <Input.TextArea rows={3} placeholder="Qué encontrará el alumnado en este espacio" />
          </Form.Item>
          <Form.Item label="Cabecera personalizada (opcional)">
            <Alert
              type="info"
              showIcon
              className="mb-3"
              message="Tamaño recomendado: 1600 × 640 px (proporción 5:2)"
              description="Admitimos JPG, PNG o WebP de al menos 800 × 320 px y hasta 8 MB. La imagen se recorta desde el centro para adaptarse sin deformarse a ordenador, tableta y móvil."
            />
            <Space wrap className="mb-3">
              <Upload accept="image/jpeg,image/png,image/webp" maxCount={1} showUploadList={false} beforeUpload={selectWorkspaceHeader}>
                <Button icon={<UploadOutlined />}>{workspaceHeaderPreview ? 'Cambiar cabecera' : 'Subir cabecera'}</Button>
              </Upload>
              {(workspaceHeaderPreview || editingWorkspace?.headerDriveFileId) && (
                <Button
                  danger
                  type="text"
                  onClick={() => {
                    if (workspaceHeaderPreview) URL.revokeObjectURL(workspaceHeaderPreview);
                    setWorkspaceHeaderPreview(undefined);
                    setWorkspaceHeaderFile(null);
                    setRemoveWorkspaceHeader(true);
                  }}
                >
                  Usar cabecera automática
                </Button>
              )}
            </Space>
            {workspaceHeaderPreview ? (
              <div className="lesson-header-previews" aria-label="Previsualización responsive de la cabecera">
                <div><div className="lesson-header-preview lesson-header-preview--desktop"><img src={workspaceHeaderPreview} alt="Vista en ordenador" /></div><span className="lesson-header-preview-label">Ordenador</span></div>
                <div><div className="lesson-header-preview lesson-header-preview--tablet"><img src={workspaceHeaderPreview} alt="Vista en tableta" /></div><span className="lesson-header-preview-label">Tableta</span></div>
                <div><div className="lesson-header-preview lesson-header-preview--mobile"><img src={workspaceHeaderPreview} alt="Vista en móvil" /></div><span className="lesson-header-preview-label">Móvil</span></div>
              </div>
            ) : (
              <Text type="secondary">Se utilizará la ilustración automática correspondiente a la asignatura.</Text>
            )}
          </Form.Item>
          <div className="text-right border-t pt-4">
            <Space>
              <Button onClick={() => setEditingWorkspace(null)} disabled={createLoading}>Cancelar</Button>
              <Button type="primary" htmlType="submit" icon={<EditOutlined />} loading={createLoading}>
                Guardar cambios
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>

      <Modal
        title="Editar lección"
        open={!!editingFolder}
        onCancel={() => {
          if (createLoading) return;
          setEditingFolder(null);
          folderEditForm.resetFields();
        }}
        footer={null}
        destroyOnClose
      >
        <Form form={folderEditForm} layout="vertical" onFinish={handleFolderEditSubmit} className="mt-5">
          <Form.Item
            name="name"
            label="Nombre de la lección"
            rules={[
              { required: true, message: 'Escribe un nombre para la lección' },
              { max: 255, message: 'El nombre no puede superar 255 caracteres' },
            ]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Descripción">
            <Input.TextArea rows={3} />
          </Form.Item>
          <div className="text-right border-t pt-4">
            <Space>
              <Button onClick={() => setEditingFolder(null)} disabled={createLoading}>Cancelar</Button>
              <Button type="primary" htmlType="submit" icon={<EditOutlined />} loading={createLoading}>
                Guardar lección
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>

      <Modal
        title={`Crear ${createType === 'workspace' ? 'Workspace' : createType === 'folder' ? 'Lección' : 'Recurso'}`}
        open={showCreateModal}
        onCancel={handleModalCancel}
        footer={null}
        width={800}
        destroyOnClose={true}
      >
        {createType === 'workspace' && (
          <Form
            form={workspaceForm}
            layout="vertical"
            onFinish={handleWorkspaceSubmit}
            className="mt-6"
          >
            <Form.Item
              name="subjectAssignmentId"
              label="Asignatura y Clase"
              rules={[
                { required: true, message: 'Por favor selecciona una asignatura y clase' }
              ]}
            >
              <Select
                placeholder="Selecciona la asignatura y el grupo"
                loading={subjectsLoading}
                optionFilterProp="label"
                showSearch
                options={teachingAssignmentOptions}
              />
            </Form.Item>

            <Form.Item
              name="name"
              label="Nombre visible de la biblioteca (opcional)"
              extra="Si lo dejas vacío se mostrará el nombre oficial de la asignatura."
              rules={[{ max: 255, message: 'El nombre no puede superar 255 caracteres' }]}
            >
              <Input placeholder="Por ejemplo: Laboratorio de Ciencias" />
            </Form.Item>

            <Form.Item
              name="description"
              label="Descripción (opcional)"
            >
              <Input.TextArea rows={3} placeholder="Explica qué materiales reúne este espacio" />
            </Form.Item>

            <div className="text-right pt-4 border-t">
              <Space>
                <Button onClick={handleModalCancel}>
                  Cancelar
                </Button>
                <Button 
                  type="primary" 
                  htmlType="submit" 
                  loading={createLoading}
                  icon={<PlusOutlined />}
                >
                  Crear Workspace
                </Button>
              </Space>
            </div>
          </Form>
        )}

        {createType === 'folder' && (
          <Form
            form={folderForm}
            layout="vertical"
            onFinish={handleFolderSubmit}
            className="mt-6"
          >
            <Form.Item
              name="name"
              label="Nombre de la Lección"
              rules={[
                { required: true, message: 'Por favor ingresa el nombre de la lección' },
                { max: 100, message: 'El nombre no puede tener más de 100 caracteres' }
              ]}
            >
              <Input placeholder="Ej: Introducción a la suma" />
            </Form.Item>

            <Form.Item
              name="description"
              label="Descripción"
              rules={[
                { max: 500, message: 'La descripción no puede tener más de 500 caracteres' }
              ]}
            >
              <Input.TextArea 
                rows={3}
                placeholder="Describe brevemente el contenido de esta lección..."
              />
            </Form.Item>

            <div className="text-right pt-4 border-t">
              <Space>
                <Button onClick={handleModalCancel}>
                  Cancelar
                </Button>
                <Button 
                  type="primary" 
                  htmlType="submit" 
                  loading={createLoading}
                  icon={<PlusOutlined />}
                >
                  Crear Lección
                </Button>
              </Space>
            </div>
          </Form>
        )}

        {createType === 'resource' && (
          <Form
            form={resourceForm}
            layout="vertical"
            onFinish={handleResourceSubmit}
            className="mt-6"
          >
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="name"
                  label="Nombre del Recurso"
                  rules={[
                    { required: true, message: 'Por favor ingresa el nombre del recurso' },
                    { max: 200, message: 'El nombre no puede tener más de 200 caracteres' }
                  ]}
                >
                  <Input placeholder="Nombre del recurso" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="type"
                  label="Tipo de Recurso"
                  rules={[
                    { required: true, message: 'Por favor selecciona el tipo de recurso' }
                  ]}
                >
                  <Select 
                    placeholder="Selecciona el tipo"
                    onChange={(value) => setSelectedResourceType(value)}
                  >
                    <Select.Option value="FILE">Archivo</Select.Option>
                    <Select.Option value="YOUTUBE_LINK">Video de YouTube</Select.Option>
                    <Select.Option value="WEB_LINK">Enlace Web</Select.Option>
                    <Select.Option value="INTERNAL_DOC">Documento Interno</Select.Option>
                    <Select.Option value="PRESENTATION">Presentación</Select.Option>
                    <Select.Option value="TSX_ARTIFACT">Componente TSX</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>

            <Form.Item
              name="description"
              label="Descripción"
              rules={[
                { max: 1000, message: 'La descripción no puede tener más de 1000 caracteres' }
              ]}
            >
              <Input.TextArea 
                rows={3}
                placeholder="Describe el contenido del recurso..."
              />
            </Form.Item>

            {(selectedResourceType === 'FILE' || selectedResourceType === 'PRESENTATION') && (
              <Form.Item label={selectedResourceType === 'PRESENTATION' ? 'Presentación' : 'Archivo'} required>
                <Upload.Dragger
                  accept={selectedResourceType === 'PRESENTATION'
                    ? '.ppt,.pptx,.pdf'
                    : '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rtf,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp,.mp3,.m4a,.wav,.ogg,.flac,.mp4,.webm,.mov,.avi,.wmv,.mkv'}
                  maxCount={1}
                  fileList={uploadedResourceFile ? [uploadedResourceFile as any] : []}
                  beforeUpload={(file) => {
                    setUploadedResourceFile(file);
                    return false;
                  }}
                  onRemove={() => {
                    setUploadedResourceFile(null);
                    return true;
                  }}
                >
                  <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                  <p className="ant-upload-text">Arrastra aquí el archivo o pulsa para seleccionarlo</p>
                  <p className="ant-upload-hint">PDF, Word, PowerPoint, hojas de cálculo, imágenes, audio o vídeo · máximo 100 MB</p>
                </Upload.Dragger>
                {uploadPercent > 0 && <Progress percent={uploadPercent} size="small" style={{ marginTop: 8 }} />}
              </Form.Item>
            )}

            {selectedResourceType === 'YOUTUBE_LINK' && (
              <Form.Item
                name="youtubeUrl"
                label="Dirección del vídeo de YouTube"
                rules={[{ required: true, type: 'url', message: 'Pega una dirección válida de YouTube' }]}
              >
                <Input placeholder="https://www.youtube.com/watch?v=..." />
              </Form.Item>
            )}

            {selectedResourceType === 'WEB_LINK' && (
              <Form.Item
                name="webUrl"
                label="Dirección de la página web"
                rules={[{ required: true, type: 'url', message: 'Escribe una dirección completa (https://...)' }]}
              >
                <Input placeholder="https://..." />
              </Form.Item>
            )}

            {selectedResourceType === 'INTERNAL_DOC' && (
              <Form.Item
                name="htmlContent"
                label="Contenido"
                rules={[{ required: true, whitespace: true, message: 'Escribe el contenido del documento' }]}
              >
                <Input.TextArea rows={8} placeholder="Escribe aquí el material que verá el alumnado..." />
              </Form.Item>
            )}

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="audienceMode"
                  label="¿Quién puede verlo?"
                  rules={[{ required: true, message: 'Elige los destinatarios' }]}
                  initialValue="PRIVATE"
                >
                  <Radio.Group>
                    <Space direction="vertical">
                      <Radio value="PRIVATE"><LockOutlined /> Solo yo</Radio>
                      <Radio value="GROUP"><TeamOutlined /> Todo el grupo</Radio>
                      <Radio value="SELECTED"><UserOutlined /> Alumnos concretos</Radio>
                    </Space>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="tags"
                  label="Etiquetas"
                >
                  <Select
                    mode="tags"
                    placeholder="Añade etiquetas (opcional)"
                    tokenSeparators={[',']}
                  >
                  </Select>
                </Form.Item>
              </Col>
            </Row>

            {selectedAudienceMode === 'SELECTED' && (
              <Form.Item
                name="studentIds"
                label="Alumnos que recibirán el material"
                rules={[{ required: true, type: 'array', min: 1, message: 'Selecciona al menos un alumno' }]}
              >
                <Select
                  mode="multiple"
                  showSearch
                  optionFilterProp="label"
                  placeholder="Busca y selecciona alumnos"
                  options={workspaceStudents.map((student) => ({ value: student.id, label: student.name }))}
                />
              </Form.Item>
            )}

            {/* TSX File Upload Section - Conditional */}
            {selectedResourceType === 'TSX_ARTIFACT' && (
              <div className="bg-gray-50 p-4 rounded-lg border-2 border-dashed border-gray-300">
                <div className="mb-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <Text strong className="text-blue-600">
                        <CodeOutlined className="mr-2" />
                        Subir Archivo TSX
                      </Text>
                      <br />
                      <Text type="secondary" className="text-sm">
                        Puedes subir un archivo .tsx/.ts/.jsx existente o usar una plantilla segura.
                      </Text>
                    </div>
                    <Button 
                      type="dashed" 
                      size="small"
                      icon={<FileTextOutlined />}
                      onClick={() => setShowTsxTemplateHelper(true)}
                    >
                      Ver Plantillas
                    </Button>
                  </div>
                </div>
                
                <Space direction="vertical" className="w-full">
                  <Upload
                    accept=".tsx,.ts,.jsx"
                    beforeUpload={handleTsxFileUpload}
                    maxCount={1}
                    showUploadList={false}
                    fileList={[]}
                  >
                    <Button icon={<UploadOutlined />} className="w-full">
                      {uploadedTsxFile ? `Archivo cargado: ${uploadedTsxFile.name}` : 'Seleccionar archivo TSX'}
                    </Button>
                  </Upload>
                </Space>
                
                {uploadedTsxFile && (
                  <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center">
                        <CheckCircleOutlined className="text-green-500 mr-2" />
                        <div>
                          <Text strong className="text-green-700">{uploadedTsxFile.name}</Text>
                          <br />
                          <Text className="text-green-600 text-xs">
                            {(uploadedTsxFile.size / 1024).toFixed(1)} KB - Listo para procesar
                          </Text>
                        </div>
                      </div>
                      <Button 
                        type="text" 
                        size="small"
                        icon={<DeleteOutlined />}
                        onClick={() => setUploadedTsxFile(null)}
                        className="text-red-500"
                      >
                        Quitar
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="text-right pt-4 border-t">
              <Space>
                <Button onClick={handleModalCancel}>
                  Cancelar
                </Button>
                <Button 
                  type="primary" 
                  htmlType="submit" 
                  loading={createLoading}
                  icon={<PlusOutlined />}
                >
                  Crear Recurso
                </Button>
              </Space>
            </div>
          </Form>
        )}
      </Modal>

      <Modal
        title={`Compartir «${sharingResource?.name || ''}»`}
        open={!!sharingResource}
        onCancel={() => !shareLoading && setSharingResource(null)}
        onOk={() => void handleAudienceSave()}
        okText="Guardar destinatarios"
        cancelText="Cancelar"
        confirmLoading={shareLoading}
        destroyOnClose
      >
        <Alert
          type="info"
          showIcon
          message="El material solo aparecerá a las personas que elijas"
          description="Los alumnos concretos deben pertenecer a esta asignatura. Los cambios posteriores del grupo se respetan automáticamente al compartir con todo el grupo."
          style={{ marginBottom: 18 }}
        />
        <Form form={shareForm} layout="vertical">
          <Form.Item name="mode" label="Destinatarios" rules={[{ required: true }]}>
            <Radio.Group>
              <Space direction="vertical">
                <Radio value="PRIVATE"><LockOutlined /> Solo yo</Radio>
                <Radio value="GROUP"><TeamOutlined /> Todo el grupo ({workspaceStudents.length})</Radio>
                <Radio value="SELECTED"><UserOutlined /> Alumnos concretos</Radio>
              </Space>
            </Radio.Group>
          </Form.Item>
          {editAudienceMode === 'SELECTED' && (
            <Form.Item
              name="studentIds"
              label="Selecciona alumnos"
              rules={[{ required: true, type: 'array', min: 1, message: 'Selecciona al menos un alumno' }]}
            >
              <Select
                mode="multiple"
                showSearch
                optionFilterProp="label"
                placeholder="Busca por nombre"
                options={workspaceStudents.map((student) => ({ value: student.id, label: student.name }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {taskResource && navigation.currentWorkspace && (
        <CreateWorkModal
          open
          onClose={() => {
            setTaskResource(null);
            setTaskInitialValues(null);
          }}
          restrictToType="tarea"
          defaultSubjectAssignmentId={navigation.currentWorkspace.subjectAssignmentId}
          initialValues={taskInitialValues}
          onCreated={async (_created, values) => {
            const selectedIds = Array.isArray(values?.targetStudentIds)
              ? values.targetStudentIds
              : [];
            if (selectedIds.length) {
              const previousIds = Array.isArray(taskInitialValues?.targetStudentIds)
                ? taskInitialValues.targetStudentIds
                : [];
              await lessonsApi.resource.setAudience(
                taskResource.id,
                'SELECTED',
                [...new Set([...previousIds, ...selectedIds])],
              );
            } else {
              await lessonsApi.resource.setAudience(taskResource.id, 'GROUP', []);
            }
            refetchResources();
            message.success('Tarea creada y material compartido con sus destinatarios');
          }}
        />
      )}

      {/* Edit Resource Modal */}
      <Modal
        title="Editar Recurso"
        open={showEditModal}
        onCancel={handleEditModalCancel}
        footer={null}
        width={800}
        destroyOnClose={true}
      >
        <Form
          form={editResourceForm}
          layout="vertical"
          onFinish={handleResourceEditSubmit}
          className="mt-6"
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label="Nombre del Recurso"
                rules={[
                  { required: true, message: 'Por favor ingresa el nombre del recurso' },
                  { max: 200, message: 'El nombre no puede tener más de 200 caracteres' }
                ]}
              >
                <Input placeholder="Nombre del recurso" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="type"
                label="Tipo de Recurso"
              >
                <Select placeholder="Tipo de recurso" disabled>
                  <Select.Option value="FILE">Archivo</Select.Option>
                  <Select.Option value="YOUTUBE_LINK">Video de YouTube</Select.Option>
                  <Select.Option value="WEB_LINK">Enlace Web</Select.Option>
                  <Select.Option value="INTERNAL_DOC">Documento Interno</Select.Option>
                  <Select.Option value="PRESENTATION">Presentación</Select.Option>
                  <Select.Option value="TSX_ARTIFACT">Componente TSX</Select.Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="description"
            label="Descripción"
            rules={[
              { max: 1000, message: 'La descripción no puede tener más de 1000 caracteres' }
            ]}
          >
            <Input.TextArea 
              rows={3}
              placeholder="Describe el contenido del recurso..."
            />
          </Form.Item>

          <Row gutter={16}>
            <Col span={24}>
              <Form.Item
                name="tags"
                label="Etiquetas"
              >
                <Select
                  mode="tags"
                  placeholder="Añade etiquetas (opcional)"
                  tokenSeparators={[',']}
                >
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <div className="text-right pt-4 border-t">
            <Space>
              <Button onClick={handleEditModalCancel}>
                Cancelar
              </Button>
              <Button 
                type="primary" 
                htmlType="submit" 
                loading={createLoading}
                icon={<EditOutlined />}
              >
                Actualizar Recurso
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>

      {/* Resource Preview Modal */}
      {previewingResource && (
        <LessonsResourceViewer
          resource={previewingResource}
          visible={showPreviewModal}
          onClose={handlePreviewModalClose}
          onEdit={handleResourceEdit}
          onShare={handleResourceShare}
        />
      )}

      {/* TSX Code Editor Modal */}
      {editingResource && editingResource.type === 'TSX_ARTIFACT' && (
          <Modal
            title={`Editar Código - ${editingResource.name}`}
            open={showTsxEditModal}
            onCancel={handleTsxEditCancel}
            width={1200}
            footer={null}
            destroyOnClose={true}
            className="tsx-editor-modal"
          >
            <TsxArtifactViewer
              resource={editingResource}
              editing={true}
              onSave={handleTsxCodeSave}
              onCancel={handleTsxEditCancel}
            />
          </Modal>
      )}

      {/* TSX Template Helper Modal */}
      <TsxTemplateHelper
        visible={showTsxTemplateHelper}
        onClose={() => setShowTsxTemplateHelper(false)}
        onUseTemplate={handleUseTemplate}
      />
    </div>
  );
};

export default LessonsMainPage;
