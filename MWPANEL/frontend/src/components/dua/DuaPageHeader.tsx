import React from 'react';
import { PageHeader } from '@/components/ui';
interface Props { title: string; subtitle?: string; icon?: React.ReactNode; actions?: React.ReactNode }
export const DuaPageHeader: React.FC<Props> = ({ title, subtitle, icon, actions }) => (
  <PageHeader title={title} subtitle={subtitle} icon={icon} actions={actions} />
);
