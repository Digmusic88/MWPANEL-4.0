/**
 * @archivo: StaffTasksPage.tsx
 * @modulo: Staff (Claustro) - Admin
 * @funcion: Pagina de gestion de tareas del claustro para administradores
 */

import React, { useState } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Select,
  DatePicker,
  Space,
  message,
  Spin,
  Empty,
  Tag,
  Alert,
  Modal,
  Tabs,
  Badge,
} from 'antd';
import {
  PlusOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  TeamOutlined,
  ReloadOutlined,
  UnorderedListOutlined,
  AppstoreOutlined,
  InboxOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  useStaffTasks,
  useCreateStaffTask,
  useUpdateStaffTask,
  useDeleteStaffTask,
  useArchiveStats,
} from '@/hooks/useStaffTasks';
import { useStaffDashboardStats, useStaffUsers } from '@/hooks/useStaffDashboard';
import { StaffTaskCard, StaffTaskList, StaffTaskForm, StaffTaskDetail, StaffProgressCard, StaffTaskArchive } from '@/components/staff';
import type { StaffTask, StaffTaskStatus, StaffTaskPriority, CreateStaffTaskDto, UpdateStaffTaskDto } from '@/types/staff';
import { useAuth } from '@/hooks/useAuth';
import { Page, PageHeader, StatCard, FilterBar } from '@/components/ui';

const { RangePicker } = DatePicker;

const StaffTasksPage: React.FC = () => {
  const { user } = useAuth();
  const currentUserId = user?.id || '';

  // State for tab and filters
  const [activeTab, setActiveTab] = useState<'active' | 'archive'>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StaffTaskStatus | undefined>(undefined);
  const [priorityFilter, setPriorityFilter] = useState<StaffTaskPriority | undefined>(undefined);
  const [assignedToFilter, setAssignedToFilter] = useState<string | undefined>(undefined);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');

  // State for modals
  const [isFormModalVisible, setIsFormModalVisible] = useState(false);
  const [selectedTask, setSelectedTask] = useState<StaffTask | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Queries
  const {
    data: tasksData,
    isLoading: tasksLoading,
    refetch: refetchTasks,
    error: tasksError,
  } = useStaffTasks({
    search: searchTerm || undefined,
    status: statusFilter,
    priority: priorityFilter,
    assignedTo: assignedToFilter,
    dueDateFrom: dateRange?.[0]?.format('YYYY-MM-DD'),
    dueDateTo: dateRange?.[1]?.format('YYYY-MM-DD'),
  });

  const { data: stats, isLoading: statsLoading } = useStaffDashboardStats();
  const { data: archiveStats } = useArchiveStats();

  // Get all staff users for task assignment
  const { data: staffUsers } = useStaffUsers();

  // Mutations
  const createTask = useCreateStaffTask();
  const updateTask = useUpdateStaffTask();
  const deleteTask = useDeleteStaffTask();

  const tasks = tasksData?.data || [];

  // Handlers
  const handleCreateTask = () => {
    setSelectedTask(null);
    setIsFormModalVisible(true);
  };

  const handleEditTask = (task: StaffTask) => {
    setSelectedTask(task);
    setIsFormModalVisible(true);
    setIsDetailOpen(false);
  };

  const handleViewTask = (task: StaffTask) => {
    setDetailTaskId(task.id);
    setIsDetailOpen(true);
  };

  const handleFormSubmit = async (values: CreateStaffTaskDto | UpdateStaffTaskDto) => {
    try {
      if (selectedTask) {
        await updateTask.mutateAsync({ id: selectedTask.id, data: values as UpdateStaffTaskDto });
        message.success('Tarea actualizada exitosamente');
      } else {
        await createTask.mutateAsync(values as CreateStaffTaskDto);
        message.success('Tarea creada exitosamente');
      }
      setIsFormModalVisible(false);
      setSelectedTask(null);
      refetchTasks();
    } catch (error) {
      message.error('Error al guardar la tarea');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await deleteTask.mutateAsync(taskId);
      message.success('Tarea eliminada exitosamente');
      refetchTasks();
    } catch (error) {
      message.error('Error al eliminar la tarea');
    }
  };

  const handleFormCancel = () => {
    setIsFormModalVisible(false);
    setSelectedTask(null);
  };

  const handleDetailClose = () => {
    setIsDetailOpen(false);
    setDetailTaskId(null);
  };

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter(undefined);
    setPriorityFilter(undefined);
    setAssignedToFilter(undefined);
    setDateRange(null);
  };


  if (tasksError) {
    return (
      <Page>
        <PageHeader title="Tareas del Claustro" icon={<TeamOutlined />} />
        <Alert
          message="Error al cargar las tareas"
          description="Ocurrio un error al cargar las tareas del claustro. Por favor, intente de nuevo."
          type="error"
          showIcon
          action={
            <Button onClick={() => refetchTasks()} icon={<ReloadOutlined />}>
              Reintentar
            </Button>
          }
        />
      </Page>
    );
  }

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title="Tareas del Claustro"
        subtitle="Gestiona las tareas administrativas del equipo docente"
        icon={<TeamOutlined />}
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={handleCreateTask}
            size="large"
          >
            Nueva Tarea
          </Button>
        }
      />

      {/* Statistics Cards */}
      {statsLoading ? (
        <div className="flex justify-center">
          <Spin size="large" />
        </div>
      ) : stats ? (
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Total de Tareas"
              value={stats.tasks.total}
              icon={<UnorderedListOutlined />}
              tone="blue"
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="Completadas"
              value={stats.tasks.completed}
              icon={<CheckCircleOutlined />}
              tone="green"
              subLabel={`(${stats.tasks.completionRate}%)`}
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title="En Progreso"
              value={stats.tasks.inProgress}
              icon={<SyncOutlined spin />}
              tone="blue"
            />
          </Col>
          <Col xs={24} sm={12} lg={6}>
            <StatCard
              title={
                <Space>
                  Vencidas
                  {stats.tasks.overdue > 0 && (
                    <Badge count={stats.tasks.overdue} style={{ backgroundColor: '#ff4d4f' }} />
                  )}
                </Space>
              }
              value={stats.tasks.overdue}
              icon={<ExclamationCircleOutlined />}
              tone={stats.tasks.overdue > 0 ? 'red' : 'blue'}
            />
          </Col>
        </Row>
      ) : null}

      {/* Tabs: Active / Archive */}
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'active' | 'archive')}
        className="mb-6"
        items={[
          {
            key: 'active',
            label: (
              <span>
                <UnorderedListOutlined className="mr-2" />
                Activas
                {stats?.tasks?.total !== undefined && (
                  <Badge count={stats.tasks.total - stats.tasks.completed} className="ml-2" style={{ backgroundColor: '#1890ff' }} />
                )}
              </span>
            ),
            children: (
              <>
                {/* Filters */}
                <Card className="mb-6">
                  <FilterBar
                    search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'Buscar tareas...' }}
                    onClear={clearFilters}
                  >
                    <Select
                      placeholder="Estado"
                      value={statusFilter}
                      onChange={setStatusFilter}
                      allowClear
                      style={{ width: 160 }}
                    >
                      <Select.Option value="pending">
                        <Tag color="gold">Pendiente</Tag>
                      </Select.Option>
                      <Select.Option value="in_progress">
                        <Tag color="blue">En progreso</Tag>
                      </Select.Option>
                      <Select.Option value="completed">
                        <Tag color="green">Completada</Tag>
                      </Select.Option>
                    </Select>
                    <Select
                      placeholder="Prioridad"
                      value={priorityFilter}
                      onChange={setPriorityFilter}
                      allowClear
                      style={{ width: 160 }}
                    >
                      <Select.Option value="high">
                        <Tag color="red">Alta</Tag>
                      </Select.Option>
                      <Select.Option value="medium">
                        <Tag color="orange">Media</Tag>
                      </Select.Option>
                      <Select.Option value="low">
                        <Tag color="default">Baja</Tag>
                      </Select.Option>
                    </Select>
                    <Select
                      placeholder="Asignado a"
                      value={assignedToFilter}
                      onChange={setAssignedToFilter}
                      allowClear
                      showSearch
                      optionFilterProp="children"
                      style={{ width: 200 }}
                    >
                      {(staffUsers || []).map(user => (
                        <Select.Option key={user.id} value={user.id}>
                          {user.profile?.firstName ? `${user.profile.firstName} ${user.profile.lastName || ''}`.trim() : user.email}
                        </Select.Option>
                      ))}
                    </Select>
                    <RangePicker
                      placeholder={['Fecha desde', 'Fecha hasta']}
                      value={dateRange}
                      onChange={(dates) => setDateRange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)}
                    />
                    <Button onClick={() => refetchTasks()} icon={<ReloadOutlined />}>
                      Actualizar
                    </Button>
                    <Space>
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
                    </Space>
                  </FilterBar>
                </Card>

      {/* Tasks Grid/List */}
      {tasksLoading ? (
        <div className="flex justify-center items-center h-64">
          <Spin size="large" />
        </div>
      ) : tasks.length > 0 ? (
        viewMode === 'list' ? (
          <StaffTaskList
            tasks={tasks}
            onTaskClick={handleViewTask}
            showCreator={true}
            loading={tasksLoading}
          />
        ) : (
          <Row gutter={[16, 16]}>
            {tasks.map(task => (
              <Col xs={24} sm={12} lg={8} xl={6} key={task.id}>
                <StaffTaskCard
                  task={task}
                  onClick={() => handleViewTask(task)}
                  showCreator={true}
                />
              </Col>
            ))}
          </Row>
        )
      ) : (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No se encontraron tareas"
          >
            <Button type="primary" icon={<PlusOutlined />} onClick={handleCreateTask}>
              Crear Primera Tarea
            </Button>
          </Empty>
        </Card>
      )}
              </>
            ),
          },
          {
            key: 'archive',
            label: (
              <span>
                <InboxOutlined className="mr-2" />
                Archivo
                {archiveStats?.total !== undefined && archiveStats.total > 0 && (
                  <Badge count={archiveStats.total} className="ml-2" style={{ backgroundColor: '#52c41a' }} />
                )}
              </span>
            ),
            children: (
              <StaffTaskArchive
                onViewDetail={(task) => {
                  setDetailTaskId(task.id);
                  setIsDetailOpen(true);
                }}
              />
            ),
          },
        ]}
      />

      {/* Create/Edit Modal */}
      <Modal
        title={selectedTask ? 'Editar Tarea' : 'Nueva Tarea'}
        open={isFormModalVisible}
        onCancel={handleFormCancel}
        footer={null}
        width={600}
        destroyOnClose
      >
        <StaffTaskForm
          task={selectedTask || undefined}
          users={staffUsers || []}
          onSubmit={handleFormSubmit}
          onCancel={handleFormCancel}
          loading={createTask.isPending || updateTask.isPending}
        />
      </Modal>

      {/* Task Detail Drawer */}
      <StaffTaskDetail
        taskId={detailTaskId}
        open={isDetailOpen}
        onClose={handleDetailClose}
        onEdit={handleEditTask}
        currentUserId={currentUserId}
      />
    </Page>
  );
};

export default StaffTasksPage;
