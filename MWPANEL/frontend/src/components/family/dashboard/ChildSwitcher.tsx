import React from 'react'
import { Segmented } from 'antd'
import { FamilyChild } from '../../../services/familyDashboardService'

interface ChildSwitcherProps {
  childrenList: FamilyChild[]
  value: string
  onChange: (id: string) => void
}

const ChildSwitcher: React.FC<ChildSwitcherProps> = ({ childrenList, value, onChange }) => {
  if (childrenList.length <= 1) return null
  return (
    <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
      <Segmented
        value={value}
        onChange={(v) => onChange(String(v))}
        options={childrenList.map((c) => ({
          label: `${c.user.profile.firstName} ${c.user.profile.lastName}`,
          value: c.id,
        }))}
        size="large"
      />
    </div>
  )
}

export default ChildSwitcher
