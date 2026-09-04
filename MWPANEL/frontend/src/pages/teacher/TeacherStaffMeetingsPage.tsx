/**
 * @archivo: TeacherStaffMeetingsPage.tsx
 * @modulo: Staff (Claustro) - Teacher
 * @funcion: Pagina de reuniones del claustro para profesores
 */

import React, { useState } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Select,
  Typography,
  message,
  Spin,
  Empty,
  Tag,
  Tabs,
  Badge,
  Modal,
  List,
  Space,
  Timeline,
  Alert,
  Pagination,
} from 'antd';
import {
  PlusOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  TeamOutlined,
  ReloadOutlined,
  UserOutlined,
  HistoryOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  useStaffMeetings,
  useStaffMeetingStats,
  useUpcomingStaffMeetings,
  useCreateStaffMeeting,
  useUpdateStaffMeeting,
} from '@/hooks/useStaffMeetings';
import { useStaffUsers } from '@/hooks/useStaffDashboard';
import { StaffMeetingCard, StaffMeetingForm, StaffMeetingDetail } from '@/components/staff';
import type { StaffMeeting, StaffMeetingStatus, CreateStaffMeetingDto, UpdateStaffMeetingDto } from '@/types/staff';
import { useAuth } from '@/hooks/useAuth';
import { Page, PageHeader, FilterBar } from '@/components/ui';

const { Text } = Typography;
const { TabPane } = Tabs;

const TeacherStaffMeetingsPage: React.FC = () => {
  const { user } = useAuth();
  const currentUserId = user?.id || '';

  // State for filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StaffMeetingStatus | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [pendingCloseOnly, setPendingCloseOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const { data: meetingStats } = useStaffMeetingStats();

  React.useEffect(() => setPage(1), [searchTerm, statusFilter, pendingCloseOnly]);

  // State for modals
  const [isFormModalVisible, setIsFormModalVisible] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<StaffMeeting | null>(null);
  const [detailMeetingId, setDetailMeetingId] = useState<string | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Queries
  const {
    data: allMeetingsData,
    isLoading: allMeetingsLoading,
    refetch: refetchMeetings,
  } = useStaffMeetings({
    search: searchTerm || undefined,
    status: statusFilter,
    archived: activeTab,
    pendingClose: pendingCloseOnly || undefined,
    sortOrder: activeTab === 'archived' ? 'DESC' : 'ASC',
    page,
    limit: pageSize,
  });

  const { data: transferableMeetingsData } = useStaffMeetings({
    archived: 'active',
    sortOrder: 'ASC',
    limit: 100,
  });

  const {
    data: upcomingMeetings,
    isLoading: upcomingLoading,
    refetch: refetchUpcoming,
  } = useUpcomingStaffMeetings(12);

  // Mutations
  const createMeeting = useCreateStaffMeeting();
  const updateMeeting = useUpdateStaffMeeting();

  // Get all staff users for the form
  const { data: staffUsers, isLoading: usersLoading } = useStaffUsers();

  const allMeetings = allMeetingsData?.data || [];

  // Transform staff users for the form
  const formUsers = React.useMemo(() => {
    if (!staffUsers) return [];
    return staffUsers.map(user => ({
      id: user.id,
      email: user.email,
      profile: user.profile,
    }));
  }, [staffUsers]);

  const meetings = allMeetings;
  const isLoading = allMeetingsLoading;

  // Handlers
  const handleCreateMeeting = () => {
    setSelectedMeeting(null);
    setIsFormModalVisible(true);
  };

  const handleEditMeeting = (meeting: StaffMeeting) => {
    setSelectedMeeting(meeting);
    setIsFormModalVisible(true);
    setIsDetailOpen(false);
  };

  const handleViewMeeting = (meeting: StaffMeeting) => {
    setDetailMeetingId(meeting.id);
    setIsDetailOpen(true);
  };

  const handleFormSubmit = async (values: CreateStaffMeetingDto | UpdateStaffMeetingDto) => {
    try {
      if (selectedMeeting) {
        await updateMeeting.mutateAsync({ id: selectedMeeting.id, data: values as UpdateStaffMeetingDto });
        message.success('Reunion actualizada exitosamente');
      } else {
        await createMeeting.mutateAsync(values as CreateStaffMeetingDto);
        message.success('Reunion creada exitosamente');
      }
      setIsFormModalVisible(false);
      setSelectedMeeting(null);
      refetchMeetings();
      refetchUpcoming();
    } catch (error) {
      message.error('Error al guardar la reunion');
    }
  };

  const handleFormCancel = () => {
    setIsFormModalVisible(false);
    setSelectedMeeting(null);
  };

  const handleDetailClose = () => {
    setIsDetailOpen(false);
    setDetailMeetingId(null);
    refetchMeetings();
    refetchUpcoming();
  };

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter(undefined);
    setPendingCloseOnly(false);
    setPage(1);
  };

  const handleTabChange = (key: string) => {
    setActiveTab(key as 'active' | 'archived');
    clearFilters();
  };

  // "Próxima" = la siguiente reunión que aún NO ha empezado (futura). findUpcoming
  // incluye también las activas ya vencidas (pendientes de cierre), que no son próximas;
  // la lista llega ordenada ascendente, así que la primera futura es la próxima real.
  const futureMeetings = (upcomingMeetings || []).filter(m => dayjs(m.scheduledDate).isAfter(dayjs()));
  const nextMeeting = futureMeetings[0];

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title="Reuniones del Claustro"
        subtitle="Consulta las reuniones que has convocado o a las que has sido invitado"
        icon={<CalendarOutlined />}
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={handleCreateMeeting}
            size="large"
          >
            Nueva Reunion
          </Button>
        }
      />

      {/* Quick Stats */}
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} sm={6}>
          <Card>
            <div className="text-center">
              <div className="text-3xl font-bold text-blue-500">{meetingStats?.upcoming ?? 0}</div>
              <Text type="secondary">Proximas Reuniones</Text>
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-500">{meetingStats?.scheduled ?? 0}</div>
              <Text type="secondary">Reuniones activas</Text>
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card>
            <div className="text-center">
              <div className="text-3xl font-bold text-emerald-600">{(meetingStats?.completed ?? 0) + (meetingStats?.cancelled ?? 0)}</div>
              <Text type="secondary">Reuniones archivadas</Text>
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card hoverable onClick={() => { setActiveTab('active'); setPendingCloseOnly(true); }} style={{ cursor: 'pointer' }}>
            <div className="text-center">
              <div className="text-3xl font-bold" style={{ color: '#fa8c16' }}>{meetingStats?.pendingClose ?? 0}</div>
              <Text type="secondary">Pendientes de cierre</Text>
            </div>
          </Card>
        </Col>
      </Row>

      {/* Next Meeting Alert — solo la próxima reunión futura */}
      {nextMeeting && (
        <Alert
          message={
            <Space>
              <ClockCircleOutlined />
              <span>Proxima reunion:</span>
              <Text strong>{nextMeeting.title}</Text>
              <span>-</span>
              <Text>{dayjs(nextMeeting.scheduledDate).format('DD/MM/YYYY [a las] HH:mm')}</Text>
            </Space>
          }
          type="info"
          showIcon
          className="mb-6"
          action={
            <Button size="small" onClick={() => handleViewMeeting(nextMeeting)}>
              Ver Detalles
            </Button>
          }
        />
      )}

      {/* Tabs */}
      <Tabs activeKey={activeTab} onChange={handleTabChange} className="mb-4">
        <TabPane
          tab={
            <span>
              <ClockCircleOutlined />
              Activas
            </span>
          }
          key="active"
        />
        <TabPane
          tab={
            <span>
              <HistoryOutlined />
              Archivadas
            </span>
          }
          key="archived"
        />
      </Tabs>

      {/* Filters */}
      <FilterBar
        search={{
          value: searchTerm,
          onChange: setSearchTerm,
          placeholder: 'Buscar reuniones...',
        }}
        onClear={clearFilters}
      >
        <Select
          placeholder="Estado"
          value={statusFilter}
          onChange={setStatusFilter}
          allowClear
          style={{ width: 180 }}
        >
          <Select.Option value="scheduled">
            <Tag color="blue">Programada</Tag>
          </Select.Option>
          <Select.Option value="in_progress">
            <Tag color="processing">En curso</Tag>
          </Select.Option>
          <Select.Option value="completed">
            <Tag color="green">Completada</Tag>
          </Select.Option>
          <Select.Option value="cancelled">
            <Tag color="red">Cancelada</Tag>
          </Select.Option>
        </Select>
        <Button
          onClick={() => {
            refetchMeetings();
            refetchUpcoming();
          }}
          icon={<ReloadOutlined />}
        >
          Actualizar
        </Button>
      </FilterBar>

      {/* Meetings Grid */}
      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <Spin size="large" />
        </div>
      ) : meetings.length > 0 ? (
        <Row gutter={[16, 16]}>
          {meetings.map(meeting => (
            <Col xs={24} sm={12} lg={8} xl={6} key={meeting.id}>
              <StaffMeetingCard
                meeting={meeting}
                onClick={() => handleViewMeeting(meeting)}
              />
            </Col>
          ))}
        </Row>
      ) : (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              activeTab === 'archived'
                ? 'No hay reuniones archivadas'
                : 'No hay reuniones activas'
            }
          >
            <Button type="primary" icon={<PlusOutlined />} onClick={handleCreateMeeting}>
              Crear Reunion
            </Button>
          </Empty>
        </Card>
      )}

      {allMeetingsData?.meta && allMeetingsData.meta.total > pageSize && (
        <div className="flex justify-center" style={{ marginTop: 24 }}>
          <Pagination
            current={page}
            pageSize={pageSize}
            total={allMeetingsData.meta.total}
            showSizeChanger
            pageSizeOptions={[12, 24, 48]}
            showTotal={(total, range) => `${range[0]}-${range[1]} de ${total} reuniones`}
            onChange={(nextPage, nextPageSize) => {
              setPage(nextPageSize !== pageSize ? 1 : nextPage);
              setPageSize(nextPageSize);
            }}
          />
        </div>
      )}

      {/* Create/Edit Modal */}
      <Modal
        title={selectedMeeting ? 'Editar Reunion' : 'Nueva Reunion'}
        open={isFormModalVisible}
        onCancel={handleFormCancel}
        footer={null}
        width={920}
        destroyOnClose
      >
        <StaffMeetingForm
          meeting={selectedMeeting || undefined}
          users={formUsers}
          availableMeetings={transferableMeetingsData?.data || []}
          onSubmit={handleFormSubmit}
          onCancel={handleFormCancel}
          loading={createMeeting.isPending || updateMeeting.isPending || usersLoading}
        />
      </Modal>

      {/* Meeting Detail Drawer */}
      <StaffMeetingDetail
        meetingId={detailMeetingId}
        open={isDetailOpen}
        onClose={handleDetailClose}
        onEdit={handleEditMeeting}
        currentUserId={currentUserId}
      />
    </Page>
  );
};

export default TeacherStaffMeetingsPage;
