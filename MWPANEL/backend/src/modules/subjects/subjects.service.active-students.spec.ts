import { SubjectsService } from './subjects.service';

describe('SubjectsService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });

  it('findOneAssignment excluye alumnos inactivos de classGroup.students y classGroups[].students', async () => {
    const service = Object.create(SubjectsService.prototype) as any;
    service.assignmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sa-1',
        classGroup: { id: 'cg-1', students: [active('a1'), inactive('a2')] },
        classGroups: [{ id: 'cg-2', students: [active('b1'), inactive('b2')] }],
      }),
    };

    const assignment = await service.findOneAssignment('sa-1');

    expect(assignment.classGroup.students.map((s: any) => s.id)).toEqual(['a1']);
    expect(assignment.classGroups[0].students.map((s: any) => s.id)).toEqual(['b1']);
  });

  it('getStudentsByClassGroups filtra por u."isActive" = true en la query cruda', () => {
    const fs = require('fs');
    const path = require('path');
    const fileContent = fs.readFileSync(path.join(__dirname, 'subjects.service.ts'), 'utf8');
    expect(fileContent).toContain('WHERE cs."classId" = $1 AND u."isActive" = true');
  });
});
