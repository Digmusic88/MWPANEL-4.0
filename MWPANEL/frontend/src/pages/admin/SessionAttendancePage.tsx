import React from 'react';
import { Alert } from 'antd';
import { useSearchParams } from 'react-router-dom';
import AcademicSessionAttendancePanel from '../../components/teacher/AcademicSessionAttendancePanel';
import { Page } from '@/components/ui';

const SessionAttendancePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const subjectAssignmentId = searchParams.get('subjectAssignmentId');
  if (!subjectAssignmentId) {
    return (
      <Page>
        <Alert
          type='warning'
          showIcon
          message='Abra la asistencia desde la ficha contextual de un grupo docente.'
        />
      </Page>
    );
  }
  return (
    <AcademicSessionAttendancePanel
      subjectAssignmentId={subjectAssignmentId}
      academicYearId={searchParams.get('academicYearId')}
      initialSessionId={searchParams.get('sessionId')}
      initialOccurrenceDate={searchParams.get('occurrenceDate')}
    />
  );
};

export default SessionAttendancePage;
