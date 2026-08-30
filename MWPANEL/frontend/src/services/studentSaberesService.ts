import apiClient from './apiClient';

export interface StudentSaberEvaluation {
  workId: string;
  workType: string;
  workTitle: string;
  assessedAt: string;
  levelValue: string;
  numericScore: number | null;
  source: string;
}
export interface StudentSaberItem {
  id: string;
  code: string;
  title: string;
  description: string;
  average: number | null;
  count: number;
  evaluations: StudentSaberEvaluation[];
}
export interface StudentSaberBlock {
  block: string;
  saberes: StudentSaberItem[];
}
export interface StudentSaberesResponse {
  blocks: StudentSaberBlock[];
}

export const studentSaberesService = {
  async getStudentSaberes(
    studentId: string,
    subjectAssignmentId: string,
    evaluationPeriodId?: string,
  ): Promise<StudentSaberesResponse> {
    const params: Record<string, string> = { subjectAssignmentId };
    if (evaluationPeriodId) params.evaluationPeriodId = evaluationPeriodId;
    const r = await apiClient.get<StudentSaberesResponse>(
      `/work-basic-knowledge-assessment/student/${studentId}/saberes`,
      { params },
    );
    return r.data;
  },
};
