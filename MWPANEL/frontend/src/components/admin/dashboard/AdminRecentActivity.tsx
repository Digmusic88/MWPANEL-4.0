import React from 'react'
import { List, Tag } from 'antd'
import dayjs from 'dayjs'
import { SectionCard, EmptyState } from '@/components/ui'
import { ClockCircleOutlined } from '@ant-design/icons'
import { AdminRecentActivityItem } from '../../../services/adminDashboardService'

interface AdminRecentActivityProps { items: AdminRecentActivityItem[]; loading?: boolean }

const AdminRecentActivity: React.FC<AdminRecentActivityProps> = ({ items, loading }) => (
  <SectionCard title="Actividad reciente" icon={<ClockCircleOutlined />} loading={loading}>
    {items.length === 0 ? (
      <EmptyState icon={<ClockCircleOutlined />} title="Sin actividad reciente" />
    ) : (
      <List
        dataSource={items.slice(0, 8)}
        renderItem={(it) => (
          <List.Item>
            <List.Item.Meta
              title={<span style={{ fontSize: 14 }}>{it.title}</span>}
              description={<span style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>{it.description}</span>}
            />
            <Tag>{it.timestamp ? dayjs(it.timestamp).format('DD MMM HH:mm') : ''}</Tag>
          </List.Item>
        )}
      />
    )}
  </SectionCard>
)

export default AdminRecentActivity
