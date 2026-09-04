/**
 * @archivo: RubricEditor.tsx
 * @módulo: Rubrics (Editor Completo de Rúbricas)
 * @función: Modal/formulario completo para crear y editar rúbricas educativas
 * @crítico: SÍ - Herramienta principal de creación de rúbricas para profesores
 * @dependencias: useRubrics hook, RubricGrid, useResponsive, Ant Design Forms
 * @no_modificar: Lógica de pesos automáticos sin verificar suma exacta 100%
 * @relacionado_con: RubricGrid.tsx, useRubrics.ts, RubricWeightEditor.tsx
 */

/**
 * COMPONENTE: RubricEditor
 * UBICACIÓN: /frontend/src/components/rubrics/RubricEditor.tsx
 * FUNCIÓN: Editor completo de rúbricas con vista previa y configuración avanzada
 * NO USAR PARA: Edición simple de rúbricas existentes (usar RubricGrid modo edit)
 * PROPS CRÍTICAS:
 *   - visible: boolean - Control de visibilidad del modal
 *   - editingRubric: Rubric | null - Rúbrica a editar (null para nueva)
 *   - subjectAssignments: Array - Asignaturas disponibles del profesor
 *   - onSuccess: Callback cuando se crea/actualiza exitosamente
 * 
 * MODOS DE OPERACIÓN:
 * - Crear Nueva: formulario vacío con valores por defecto
 * - Editar Existente: pre-populate con datos de rúbrica existente
 * - Vista Previa: RubricGrid en modo solo lectura
 * 
 * ESTRUCTURA DEL FORMULARIO:
 * - Información Básica: nombre, descripción, asignatura, puntuación máxima
 * - Configuración: número criterios/niveles, plantilla, visibilidad familias
 * - Criterios: nombres, descripciones, pesos (suma debe ser 100%)
 * - Niveles: nombres, descripciones, puntuaciones, colores automáticos
 * 
 * SISTEMA DE TABS:
 * - Tab "Configuración": formulario completo de configuración
 * - Tab "Vista Previa": RubricGrid renderizado con datos actuales
 * - Navegación responsive móvil/desktop
 * 
 * GESTIÓN DINÁMICA DE CRITERIOS:
 * - updateCriteriaCount(): Añade/elimina criterios automáticamente
 * - Reajuste automático de pesos (distribución equitativa)
 * - Preservación de nombres/descripciones existentes
 * - Validación mínimo 1 criterio
 * 
 * GESTIÓN DINÁMICA DE NIVELES:
 * - updateLevelsCount(): Añade/elimina niveles automáticamente
 * - Regeneración automática de colores (gradiente rojo-verde)
 * - Puntuaciones incrementales automáticas
 * - Validación mínimo 1 nivel
 * 
 * SISTEMA DE COLORES AUTOMÁTICO:
 * - generateColors() del hook useRubrics
 * - Gradiente rojo (bajo) → verde (alto)
 * - Colores consistentes en preview y uso
 * - Regeneración automática cuando cambia número de niveles
 * 
 * VALIDACIONES IMPLEMENTADAS:
 * - Nombre obligatorio para rúbrica
 * - Al menos 1 criterio y 1 nivel
 * - Pesos númericos válidos (0-100%)
 * - Puntuaciones de niveles válidas
 * - Formulario Ant Design con reglas
 * 
 * RESPONSIVE DESIGN:
 * - Modal adaptativo: 95% móvil, 800px tablet, 1200px desktop
 * - Footer reorganizado en móvil (botones verticales)
 * - Grid de niveles adaptativo según cantidad
 * - Tabs tamaño pequeño en móvil
 * 
 * INTEGRACIÓN CON BACKEND:
 * - useRubrics hook para CRUD operations
 * - CreateRubricData interface para estructura
 * - Manejo de estados loading/error
 * - Callbacks de éxito/error
 * 
 * FUNCIONALIDADES AVANZADAS:
 * - Initialization flag para evitar re-renders
 * - Form reset automático al cerrar
 * - Vista previa en tiempo real
 * - Modo edición preserva datos existentes
 * - Asignaturas del profesor pre-cargadas
 * 
 * CASOS DE USO:
 * - Profesores creando nuevas rúbricas
 * - Edición de rúbricas existentes
 * - Creación de plantillas reutilizables
 * - Vista previa antes de guardar
 * 
 * ESTADO ACTUAL: ✅ EDITOR COMPLETO FUNCIONAL
 * - Formulario multi-tab operativo
 * - Gestión dinámica criterios/niveles
 * - Vista previa integrada con RubricGrid
 * - Responsive design optimizado
 * - Validaciones y error handling implementados
 * - Sistema de colores automático
 */

import React, { useState, useEffect } from 'react';
import {
  Modal,
  Drawer,
  Form,
  Input,
  Switch,
  Select,
  InputNumber,
  Button,
  Space,
  Typography,
  Divider,
  Row,
  Col,
  Card,
  Tag,
  message,
  Tabs,
  Alert
} from 'antd';
import { PlusOutlined, DeleteOutlined, BgColorsOutlined, RobotOutlined } from '@ant-design/icons';
import { Rubric, RubricCriterion, RubricLevel, RubricCell, CreateRubricData, useRubrics } from '../../hooks/useRubrics';
import { useResponsive } from '../../hooks/useResponsive';
import RubricGrid from './RubricGrid';
import RubricCriterionSaberTaggingPanel from './RubricCriterionSaberTaggingPanel';
import RubricBulkSaberSuggestModal from './RubricBulkSaberSuggestModal';
import apiClient from '../../services/apiClient';

const { Title, Text } = Typography;
const { TextArea } = Input;
const { Option } = Select;

interface RubricEditorProps {
  visible: boolean;
  onCancel: () => void;
  onSuccess: (rubric: Rubric) => void;
  editingRubric?: Rubric | null;
  subjectAssignments?: Array<{ id: string; subject: { id: string; name: string; code: string } }>;
  isAdmin?: boolean;
  ownerTeachers?: Array<{ id: string; name: string }>;
}

interface FormRubricData extends Omit<CreateRubricData, 'criteria' | 'levels' | 'cells'> {
  criteriaCount: number;
  levelsCount: number;
}

// Construye el array row-major (criterioIdx * levels.length + nivelIdx) de
// contenidos de celda a partir de las celdas reales (criterionId/levelId) de
// una rúbrica. Se usa tanto al inicializar el editor con una rúbrica
// existente como al reconciliar la rejilla editable con el estado local.
const buildRowMajorCells = (
  criteriaList: Array<{ id: string }>,
  levelsList: Array<{ id: string }>,
  cellsList: Array<{ criterionId: string; levelId: string; content: string }>
): string[] => {
  const result: string[] = [];
  for (const criterion of criteriaList) {
    for (const level of levelsList) {
      const cell = cellsList.find(c => c.criterionId === criterion.id && c.levelId === level.id);
      result.push(cell?.content || '');
    }
  }
  return result;
};

// Redimensiona el array row-major de celdas cuando cambia el número de
// criterios y/o niveles, preservando el contenido existente por posición
// (criterioIdx, nivelIdx) y rellenando los huecos nuevos con ''.
const resizeCellsMatrix = (
  oldCells: string[],
  oldCriteriaCount: number,
  oldLevelsCount: number,
  newCriteriaCount: number,
  newLevelsCount: number
): string[] => {
  const result: string[] = [];
  for (let i = 0; i < newCriteriaCount; i++) {
    for (let j = 0; j < newLevelsCount; j++) {
      if (i < oldCriteriaCount && j < oldLevelsCount) {
        result.push(oldCells[i * oldLevelsCount + j] || '');
      } else {
        result.push('');
      }
    }
  }
  return result;
};

const RubricEditor: React.FC<RubricEditorProps> = ({
  visible,
  onCancel,
  onSuccess,
  editingRubric,
  subjectAssignments = [],
  isAdmin = false,
  ownerTeachers = [],
}) => {
  const [form] = Form.useForm();
  const { createRubric, updateRubric, fetchRubric, generateColors, loading } = useRubrics();
  const { isMobile, isTablet } = useResponsive();

  const [criteria, setCriteria] = useState<Array<Omit<RubricCriterion, 'id' | 'isActive'>>>([]);
  const [levels, setLevels] = useState<Array<Omit<RubricLevel, 'id' | 'isActive'>>>([]);
  // Contenido de los descriptores de celda en orden row-major
  // (criterioIdx * levels.length + nivelIdx), alineado con los arrays
  // `criteria`/`levels` de arriba.
  const [cells, setCells] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState('config');
  const [isInitialized, setIsInitialized] = useState(false);
  const [saberCriterionIndex, setSaberCriterionIndex] = useState<number | null>(null);
  const [bulkSaberOpen, setBulkSaberOpen] = useState(false);
  const [ownerAssignments, setOwnerAssignments] = useState(subjectAssignments);

  useEffect(() => {
    setOwnerAssignments(subjectAssignments);
  }, [subjectAssignments]);

  const loadOwnerAssignments = async (teacherId?: string) => {
    if (!teacherId) {
      setOwnerAssignments([]);
      return;
    }
    try {
      const response = await apiClient.get(`/subjects/assignments/teacher/${teacherId}`);
      setOwnerAssignments(Array.isArray(response.data) ? response.data : []);
      form.setFieldValue('subjectAssignmentId', undefined);
    } catch (error) {
      setOwnerAssignments([]);
      message.error('No se pudieron cargar las asignaturas del profesor');
    }
  };

  // Inicializar formulario cuando se edita una rúbrica
  useEffect(() => {
    if (editingRubric && visible && !isInitialized) {
      form.setFieldsValue({
        name: editingRubric.name,
        description: editingRubric.description,
        isTemplate: editingRubric.isTemplate,
        isVisibleToFamilies: editingRubric.isVisibleToFamilies,
        subjectAssignmentId: editingRubric.subjectAssignmentId,
        maxScore: editingRubric.maxScore,
        criteriaCount: editingRubric.criteriaCount,
        levelsCount: editingRubric.levelsCount
      });

      setCriteria(editingRubric.criteria.map(c => ({
        name: c.name,
        description: c.description,
        order: c.order,
        weight: c.weight
      })));

      setLevels(editingRubric.levels.map(l => ({
        name: l.name,
        description: l.description,
        order: l.order,
        scoreValue: l.scoreValue,
        color: l.color
      })));

      // Celdas (descriptores por criterio x nivel). El `editingRubric` puede
      // venir de un endpoint de listado que no incluya `cells`; si faltan o
      // vienen vacías, se re-consulta la rúbrica completa por id para no
      // perder descriptores ya guardados.
      if (editingRubric.cells && editingRubric.cells.length > 0) {
        setCells(buildRowMajorCells(editingRubric.criteria, editingRubric.levels, editingRubric.cells));
      } else {
        setCells(new Array(editingRubric.criteria.length * editingRubric.levels.length).fill(''));
        fetchRubric(editingRubric.id).then((full) => {
          if (full?.cells && full.cells.length > 0) {
            setCells(buildRowMajorCells(editingRubric.criteria, editingRubric.levels, full.cells));
          }
        });
      }

      setIsInitialized(true);
    } else if (visible && !editingRubric && !isInitialized) {
      // Valores por defecto para nueva rúbrica
      form.setFieldsValue({
        isTemplate: false,
        isVisibleToFamilies: true,
        maxScore: 100,
        criteriaCount: 3,
        levelsCount: 5
      });
      initializeDefaultStructure();
      setIsInitialized(true);
    } else if (!visible) {
      // Reset del flag cuando se cierre el modal
      setIsInitialized(false);
      setCells([]);
      setActiveTab('config');
    }
  }, [editingRubric, visible, isInitialized, form]);

  // Inicializar estructura por defecto
  const initializeDefaultStructure = () => {
    const defaultCriteria = [
      { name: 'Criterio 1', description: '', order: 0, weight: 0.33 },
      { name: 'Criterio 2', description: '', order: 1, weight: 0.33 },
      { name: 'Criterio 3', description: '', order: 2, weight: 0.34 }
    ];

    const defaultLevels = [
      { name: 'Nulo', description: 'Sin conocimiento demostrado', order: 0, scoreValue: 0, color: '#ff4d4f' },
      { name: 'Mejorable', description: 'Conocimiento muy básico', order: 1, scoreValue: 2.5, color: '#ff7a45' },
      { name: 'Aceptable', description: 'Conocimiento suficiente', order: 2, scoreValue: 5, color: '#faad14' },
      { name: 'Bueno', description: 'Buen conocimiento', order: 3, scoreValue: 7.5, color: '#1890ff' },
      { name: 'Excelente', description: 'Excelente dominio', order: 4, scoreValue: 10, color: '#52c41a' }
    ];

    setCriteria(defaultCriteria);
    setLevels(defaultLevels);
    setCells(new Array(defaultCriteria.length * defaultLevels.length).fill(''));
  };

  // Actualizar cantidad de criterios
  const updateCriteriaCount = (count: number) => {
    const currentCount = criteria.length;
    const levelsLen = levels.length;

    if (count > currentCount) {
      // Añadir criterios
      const newCriteria = [...criteria];
      for (let i = currentCount; i < count; i++) {
        newCriteria.push({
          name: `Criterio ${i + 1}`,
          description: '',
          order: i,
          weight: 1 / count
        });
      }
      // Reajustar pesos
      const adjustedCriteria = newCriteria.map(c => ({ ...c, weight: 1 / count }));
      setCriteria(adjustedCriteria);
      setCells(resizeCellsMatrix(cells, currentCount, levelsLen, count, levelsLen));
    } else if (count < currentCount) {
      // Eliminar criterios
      const trimmedCriteria = criteria.slice(0, count);
      // Reajustar pesos
      const adjustedCriteria = trimmedCriteria.map(c => ({ ...c, weight: 1 / count }));
      setCriteria(adjustedCriteria);
      setCells(resizeCellsMatrix(cells, currentCount, levelsLen, count, levelsLen));
    }
  };

  // Actualizar cantidad de niveles
  const updateLevelsCount = (count: number) => {
    const currentCount = levels.length;
    const colors = generateColors(count);
    const criteriaLen = criteria.length;

    if (count > currentCount) {
      // Añadir niveles
      const newLevels = [...levels];
      for (let i = currentCount; i < count; i++) {
        newLevels.push({
          name: `Nivel ${i + 1}`,
          description: '',
          order: i,
          scoreValue: i + 1,
          color: colors[i]
        });
      }
      setLevels(newLevels);
      setCells(resizeCellsMatrix(cells, criteriaLen, currentCount, criteriaLen, count));
    } else if (count < currentCount) {
      // Eliminar niveles y recolorear
      const trimmedLevels = levels.slice(0, count).map((level, index) => ({
        ...level,
        color: colors[index]
      }));
      setLevels(trimmedLevels);
      setCells(resizeCellsMatrix(cells, criteriaLen, currentCount, criteriaLen, count));
    }
  };

  // Actualizar criterio
  const updateCriterion = (index: number, updates: Partial<Omit<RubricCriterion, 'id' | 'isActive'>>) => {
    const updatedCriteria = criteria.map((criterion, i) => 
      i === index ? { ...criterion, ...updates } : criterion
    );
    setCriteria(updatedCriteria);
  };

  // Actualizar nivel
  const updateLevel = (index: number, updates: Partial<Omit<RubricLevel, 'id' | 'isActive'>>) => {
    const updatedLevels = levels.map((level, i) => 
      i === index ? { ...level, ...updates } : level
    );
    setLevels(updatedLevels);
  };

  // Construye una rúbrica temporal (con ids estables crit-i / lvl-j) a partir
  // del estado local del constructor, para renderizarla en RubricGrid en modo
  // edición. Mismo patrón que `buildGridRubric` en RubricPdfImportModal.tsx.
  const buildGridRubric = (): Rubric => {
    const formValues = form.getFieldsValue();

    const gridCriteria: RubricCriterion[] = criteria.map((c, i) => ({
      id: `crit-${i}`,
      name: c.name,
      description: c.description || '',
      order: i,
      weight: c.weight,
      isActive: true
    }));
    const gridLevels: RubricLevel[] = levels.map((l, j) => ({
      id: `lvl-${j}`,
      name: l.name,
      description: l.description || '',
      order: j,
      scoreValue: l.scoreValue,
      color: l.color,
      isActive: true
    }));
    const gridCells: RubricCell[] = [];
    gridCriteria.forEach((c, i) => {
      gridLevels.forEach((l, j) => {
        gridCells.push({
          id: `cell-${i}-${j}`,
          content: cells[i * gridLevels.length + j] || '',
          criterionId: c.id,
          levelId: l.id
        });
      });
    });

    return {
      id: editingRubric?.id || 'editor-grid',
      name: formValues.name || 'Rúbrica',
      description: formValues.description || '',
      status: editingRubric?.status || 'draft',
      isTemplate: !!formValues.isTemplate,
      isActive: true,
      isVisibleToFamilies: !!formValues.isVisibleToFamilies,
      criteriaCount: gridCriteria.length,
      levelsCount: gridLevels.length,
      maxScore: formValues.maxScore || 100,
      // En una rúbrica nueva la propiedad se asigna en backend desde el
      // usuario autenticado; la vista previa no inventa un identificador.
      teacherId: editingRubric?.teacherId || '',
      subjectAssignmentId: formValues.subjectAssignmentId,
      criteria: gridCriteria,
      levels: gridLevels,
      cells: gridCells,
      createdAt: editingRubric?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  };

  // Reconcilia los cambios hechos en la rejilla editable (contenido de
  // celdas, nombre/color de criterios y niveles, alta/baja de filas o
  // columnas) de vuelta al estado del constructor (criteria/levels/cells),
  // manteniendo una única fuente de verdad entre las pestañas Configuración y
  // Vista Previa.
  const handleGridChange = (updated: Rubric) => {
    const sortedCriteria = [...updated.criteria].sort((a, b) => a.order - b.order);
    const sortedLevels = [...updated.levels].sort((a, b) => a.order - b.order);

    const newCriteria = sortedCriteria.map((c, i) => ({
      name: c.name,
      description: c.description || '',
      order: i,
      weight: c.weight
    }));
    const newLevels = sortedLevels.map((l, j) => ({
      name: l.name,
      description: l.description || '',
      order: j,
      scoreValue: l.scoreValue,
      color: l.color
    }));
    const newCells = buildRowMajorCells(sortedCriteria, sortedLevels, updated.cells);

    setCriteria(newCriteria);
    setLevels(newLevels);
    setCells(newCells);
    form.setFieldsValue({ criteriaCount: newCriteria.length, levelsCount: newLevels.length });
  };

  // Generar vista previa
  const generatePreview = async () => {
    try {
      // Validar solo los campos necesarios para la vista previa
      await form.validateFields(['name']);

      // Validar que hay criterios y niveles
      if (criteria.length === 0) {
        message.error('Debe tener al menos un criterio para generar la vista previa');
        return;
      }

      if (levels.length === 0) {
        message.error('Debe tener al menos un nivel para generar la vista previa');
        return;
      }

      setActiveTab('preview');
    } catch (error) {
      console.error('Error generating preview:', error);
      message.error('Complete el nombre de la rúbrica para generar vista previa');
    }
  };

  // Guardar rúbrica
  const handleSave = async () => {
    try {
      const formValues = await form.validateFields();

      // Validar que hay criterios y niveles
      if (criteria.length === 0) {
        message.error('Debe tener al menos un criterio');
        return;
      }

      if (levels.length === 0) {
        message.error('Debe tener al menos un nivel');
        return;
      }

      // FIX: Convertir todos los valores numéricos de string a number
      // NOTA: `order` se envía como el índice real dentro del array (no
      // `c.order`/`l.order`) para garantizar que coincide exactamente con el
      // orden row-major usado al construir `cells` más abajo. El backend
      // (RubricsService.update) reconstruye el orden final consultando la BD
      // tras el upsert, así que enviar aquí un índice consistente es lo que
      // hace fiable el fallback por índice plano.
      const rubricData: CreateRubricData = {
        ...(!editingRubric && isAdmin ? { teacherId: formValues.teacherId } : {}),
        name: formValues.name,
        description: formValues.description,
        isTemplate: formValues.isTemplate,
        isVisibleToFamilies: formValues.isVisibleToFamilies,
        subjectAssignmentId: formValues.subjectAssignmentId,
        maxScore: typeof formValues.maxScore === 'string' ? parseFloat(formValues.maxScore) : formValues.maxScore,
        criteria: criteria.map((c, i) => ({
          name: c.name,
          description: c.description,
          order: i,
          weight: typeof c.weight === 'string' ? parseFloat(c.weight) : c.weight
        })),
        levels: levels.map((l, i) => ({
          name: l.name,
          description: l.description,
          order: i,
          scoreValue: typeof l.scoreValue === 'string' ? parseFloat(l.scoreValue) : l.scoreValue,
          color: l.color
        })),
        // Row-major: índice = criterioIdx * levels.length + nivelIdx, alineado
        // con el `order: i` enviado arriba. Se castea porque el tipo
        // `CreateRubricData.cells` exige criterionId/levelId, pero el backend
        // acepta también celdas planas `{content}` y las resuelve por índice.
        cells: cells.map((content) => ({ content })) as any
      };

      let result: Rubric | null = null;

      if (editingRubric) {
        result = await updateRubric(editingRubric.id, rubricData);
      } else {
        result = await createRubric(rubricData);
      }

      if (result) {
        onSuccess(result);
        handleCancel();
      }
    } catch (error) {
      console.error('Error saving rubric:', error);
    }
  };

  // Cancelar y limpiar
  const handleCancel = () => {
    form.resetFields();
    setCriteria([]);
    setLevels([]);
    setCells([]);
    setActiveTab('config');
    onCancel();
  };

  // Contenido del formulario (compartido entre Modal y Drawer)
  const formContent = (
      <Tabs 
        activeKey={activeTab} 
        onChange={setActiveTab}
        size={isMobile ? 'small' : 'default'}
        tabPosition={isMobile ? 'top' : 'top'}
        items={[
          {
            key: 'config',
            label: 'Configuración',
            children: (
              <Form form={form} layout="vertical" onValuesChange={(changedFields) => {
                if (changedFields.criteriaCount) {
                  updateCriteriaCount(changedFields.criteriaCount);
                }
                if (changedFields.levelsCount) {
                  updateLevelsCount(changedFields.levelsCount);
                }
              }}>
                {/* Información básica */}
                <Row gutter={[16, 16]}>
                  <Col xs={24} sm={24} md={12}>
                    <Form.Item
                      name="name"
                      label="Nombre de la Rúbrica"
                      rules={[{ required: true, message: 'El nombre es obligatorio' }]}
                    >
                      <Input placeholder="Ej: Rúbrica de Redacción" />
                    </Form.Item>
                  </Col>
                  {isAdmin && !editingRubric && (
                    <Col xs={24} sm={24} md={12}>
                      <Form.Item
                        name="teacherId"
                        label="Profesor propietario"
                        rules={[{ required: true, message: 'Selecciona el profesor propietario' }]}
                      >
                        <Select
                          placeholder="Selecciona un profesor"
                          showSearch
                          optionFilterProp="children"
                          onChange={loadOwnerAssignments}
                        >
                          {ownerTeachers.map(teacher => (
                            <Option key={teacher.id} value={teacher.id}>{teacher.name}</Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Col>
                  )}
                  <Col xs={24} sm={24} md={isAdmin && !editingRubric ? 24 : 12}>
                    <Form.Item
                      name="subjectAssignmentId"
                      label="Asignatura"
                      extra="Asociarla permite encontrar esta rúbrica por asignatura al crear actividades y Test Yourself."
                    >
                      <Select
                        placeholder="Seleccionar asignatura"
                        allowClear
                        showSearch
                        optionFilterProp="children"
                      >
                        {/* Mostrar la asignatura actual de la rúbrica si existe */}
                        {editingRubric?.subjectAssignmentId && 
                         !ownerAssignments.some(sa => sa.id === editingRubric.subjectAssignmentId) && (
                          <Option key={editingRubric.subjectAssignmentId} value={editingRubric.subjectAssignmentId}>
                            {editingRubric.subjectAssignment?.subject?.name || 'Asignatura existente'}
                          </Option>
                        )}
                        {/* Mostrar asignaturas disponibles del profesor */}
                        {ownerAssignments.map(assignment => (
                          <Option key={assignment.id} value={assignment.id}>
                            {assignment.subject.name} ({assignment.subject.code})
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item name="description" label="Descripción">
                  <TextArea 
                    rows={2} 
                    placeholder="Descripción opcional de la rúbrica"
                  />
                </Form.Item>

                <Row gutter={[16, 16]}>
                  <Col xs={24} sm={12} md={6}>
                    <Form.Item name="maxScore" label="Puntuación Máxima">
                      <InputNumber min={1} max={1000} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <Form.Item name="criteriaCount" label="Número de Criterios">
                      <InputNumber min={1} max={20} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <Form.Item name="levelsCount" label="Número de Niveles">
                      <InputNumber min={1} max={10} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12} md={6}>
                    <Form.Item name="isTemplate" label="Es Plantilla" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item name="isVisibleToFamilies" label="Visible para Familias" valuePropName="checked">
                  <Switch />
                </Form.Item>

                <Divider>Criterios de Evaluación</Divider>

                {editingRubric?.id && (
                  <div style={{ marginBottom: 12 }}>
                    <Button icon={<RobotOutlined />} onClick={() => setBulkSaberOpen(true)}>
                      Saberes por IA (toda la rúbrica)
                    </Button>
                  </div>
                )}

                {criteria.map((criterion, index) => (
                  <Card key={index} size="small" style={{ marginBottom: '8px' }}>
                    <Row gutter={[8, 8]} align="middle">
                      <Col xs={24} sm={8} md={8}>
                        <Input
                          value={criterion.name}
                          onChange={(e) => updateCriterion(index, { name: e.target.value })}
                          placeholder="Nombre del criterio"
                          size="small"
                        />
                      </Col>
                      <Col xs={24} sm={10} md={10}>
                        <Input
                          value={criterion.description}
                          onChange={(e) => updateCriterion(index, { description: e.target.value })}
                          placeholder="Descripción (opcional)"
                          size="small"
                        />
                      </Col>
                      <Col xs={12} sm={4} md={4}>
                        <InputNumber
                          value={Math.round(criterion.weight * 100)}
                          onChange={(value) => updateCriterion(index, { weight: (value || 0) / 100 })}
                          min={1}
                          max={100}
                          formatter={value => `${value}%`}
                          parser={(value) => parseInt(value!.replace('%', ''), 10)}
                          size="small"
                          style={{ width: '100%' }}
                        />
                      </Col>
                      <Col xs={12} sm={2} md={2}>
                        <Text type="secondary" style={{ fontSize: '12px' }}>
                          #{index + 1}
                        </Text>
                      </Col>
                    </Row>
                    {editingRubric && index < editingRubric.criteria.length && (
                      <Row style={{ marginTop: 8 }}>
                        <Col span={24}>
                          <Button size="small" onClick={() => setSaberCriterionIndex(index)}>
                            Saberes
                          </Button>
                        </Col>
                      </Row>
                    )}
                  </Card>
                ))}

                <Divider>Niveles de Desempeño</Divider>
                
                <Row gutter={[8, 8]}>
                  {levels.map((level, index) => (
                    <Col 
                      key={index} 
                      xs={24} 
                      sm={levels.length <= 2 ? 12 : 24 / levels.length} 
                      md={24 / levels.length}
                    >
                      <Card size="small" style={{ marginBottom: '8px' }}>
                        <Space direction="vertical" size="small" style={{ width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div
                              style={{
                                width: '16px',
                                height: '16px',
                                backgroundColor: level.color,
                                borderRadius: '2px',
                                border: '1px solid #d9d9d9'
                              }}
                            />
                            <Input
                              value={level.name}
                              onChange={(e) => updateLevel(index, { name: e.target.value })}
                              placeholder="Nombre"
                              size="small"
                              style={{ flex: 1 }}
                            />
                          </div>
                          
                          <InputNumber
                            value={level.scoreValue}
                            onChange={(value) => updateLevel(index, { scoreValue: value || 0 })}
                            min={0}
                            max={10}
                            size="small"
                            style={{ width: '100%' }}
                            addonAfter="pts"
                          />
                          
                          <Input
                            value={level.description}
                            onChange={(e) => updateLevel(index, { description: e.target.value })}
                            placeholder="Descripción"
                            size="small"
                          />
                        </Space>
                      </Card>
                    </Col>
                  ))}
                </Row>

                <Alert
                  message="Recomendación"
                  description="Los pesos de los criterios deben sumar 100%. Los colores se generan automáticamente de rojo (bajo) a verde (alto)."
                  type="info"
                  showIcon
                  style={{ marginTop: '16px' }}
                />
              </Form>
            )
          },
          {
            key: 'preview',
            label: 'Vista Previa',
            children: (
              criteria.length > 0 && levels.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                    Haz clic en una celda para editar su descriptor. Los cambios de nombre/color de criterios y niveles se sincronizan con la pestaña Configuración.
                  </Text>
                  <RubricGrid
                    rubric={buildGridRubric()}
                    editable
                    viewMode="edit"
                    onRubricChange={handleGridChange}
                  />
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px' }}>
                  <Text type="secondary">
                    Añade al menos un criterio y un nivel en la pestaña Configuración para editar la rejilla
                  </Text>
                </div>
              )
            )
          }
        ]}
      />
  );

  // Footer del formulario
  const formFooter = isMobile ? (
    <div className="flex flex-col gap-2">
      <Button onClick={generatePreview} block>
        Vista Previa
      </Button>
      <div className="flex gap-2">
        <Button onClick={handleCancel} style={{ flex: 1 }}>
          Cancelar
        </Button>
        <Button type="primary" loading={loading} onClick={handleSave} style={{ flex: 1 }}>
          {editingRubric ? 'Actualizar' : 'Crear'}
        </Button>
      </div>
    </div>
  ) : null;

  const saberModal = (
    <Modal
      title="Saberes básicos del criterio"
      open={saberCriterionIndex !== null}
      onCancel={() => setSaberCriterionIndex(null)}
      footer={null}
      width={640}
      destroyOnClose
    >
      {saberCriterionIndex !== null && editingRubric && (
        <RubricCriterionSaberTaggingPanel
          rubricCriterionId={editingRubric.criteria[saberCriterionIndex].id}
          defaultSubjectId={subjectAssignments.find((a) => a.id === editingRubric.subjectAssignmentId)?.subject.id}
          criterionDescription={criteria[saberCriterionIndex]?.description}
          onSaved={() => setSaberCriterionIndex(null)}
        />
      )}
    </Modal>
  );

  const bulkSaberModal = editingRubric?.id && (
    <RubricBulkSaberSuggestModal
      open={bulkSaberOpen}
      onClose={() => setBulkSaberOpen(false)}
      rubricId={editingRubric.id}
      defaultSubjectId={subjectAssignments.find((a) => a.id === editingRubric.subjectAssignmentId)?.subject.id}
      isAdmin={false}
      onSaved={() => {}}
    />
  );

  // Renderizado condicional: Drawer en móvil, Modal en desktop
  if (isMobile) {
    return (
      <>
        <Drawer
          title={editingRubric ? 'Editar Rúbrica' : 'Nueva Rúbrica'}
          open={visible}
          onClose={handleCancel}
          placement="bottom"
          height="90vh"
          styles={{ body: { padding: 12, paddingBottom: 80 } }}
          footer={formFooter}
        >
          {formContent}
        </Drawer>
        {saberModal}
        {bulkSaberModal}
      </>
    );
  }

  return (
    <>
      <Modal
        title={editingRubric ? 'Editar Rúbrica' : 'Nueva Rúbrica'}
        open={visible}
        onCancel={handleCancel}
        width={isTablet ? 800 : Math.min(window.innerWidth - 32, 1600)}
        footer={[
          <Button key="cancel" onClick={handleCancel}>
            Cancelar
          </Button>,
          <Button key="preview" onClick={generatePreview}>
            Vista Previa
          </Button>,
          <Button key="save" type="primary" loading={loading} onClick={handleSave}>
            {editingRubric ? 'Actualizar' : 'Crear'} Rúbrica
          </Button>
        ]}
      >
        {formContent}
      </Modal>
      {saberModal}
      {bulkSaberModal}
    </>
  );
};

export default RubricEditor;
