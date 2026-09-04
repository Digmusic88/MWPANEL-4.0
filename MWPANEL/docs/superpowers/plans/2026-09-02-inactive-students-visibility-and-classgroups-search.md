# Buscador en Grupos de Clase + Ocultar Alumnos Inactivos - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir buscador + orden alfabético a la gestión de estudiantes de `ClassGroupsPage.tsx` (admin), y cerrar los huecos reales encontrados en la auditoría por los que un alumno dado de baja (`user.isActive = false`) sigue apareciendo en distintos paneles de la plataforma.

**Architecture:** Cambio de frontend puro y aislado (Tarea 1) más tres lotes de fixes de backend agrupados por módulos no solapados (Tareas 2-4), todos aplicando el mismo patrón ya establecido en el repo: filtrar por `user.isActive = true` en la query (TypeORM `where`/`andWhere`, SQL crudo, o post-fetch `.filter()`) allí donde falta. No se toca esquema de BD ni se necesitan migraciones.

**Tech Stack:** NestJS + TypeORM + PostgreSQL (backend), React + Ant Design (frontend), Jest para tests unitarios.

**Spec:** No hay documento de spec formal — este plan nace directamente de una auditoría de código realizada en esta sesión (grep + lectura de cada punto encontrado) y de un diseño acotado ("bounded") aprobado por el usuario en el chat. Cada tarea de este plan documenta su propia justificación y el código exacto encontrado/objetivo, así que sirve como su propia autoridad.

## Global Constraints

- Sistema en **producción** (`/opt/mw-panel`): no se toca nada fuera de lo descrito en las tareas de este plan (ver CLAUDE.md — "Only make changes when explicitly requested").
- No se ejecuta `npm run migration:run` en ningún momento (no aplica: ninguna tarea cambia el esquema).
- El patrón de arreglo correcto ya usado en el repo es cualquiera de estos dos, y cada tarea indica cuál aplica:
  1. TypeORM `where`/`andWhere`: `.andWhere('user.isActive = :isActive', { isActive: true })` o `where: { user: { isActive: true } }`.
  2. Post-fetch: `.filter(item => item.user?.isActive === true)`.
- Nunca cambiar la forma (shape) de lo que devuelve un método/endpoint — solo qué filas/elementos incluye.
- No se corrige ningún otro bug que se encuentre de paso que no sea "alumno inactivo visible" (p. ej. relaciones no cargadas que ya dejan un campo siempre en 0) — eso queda fuera de alcance y debe señalarse, no arreglarse (ver Tarea 3, notas de `tasks.service.ts`).
- Cada tarea toca ficheros distintos de las demás — no hay conflictos de fichero entre tareas.
- Estilo de test del repo: ficheros `*.spec.ts` pequeños y centrados en una sola cosa (ver `tasks/tasks.service.assignment-members.spec.ts` como referencia), usando `Object.create(ServiceClass.prototype)` y stubs manuales de los repositorios que el método usa — NO se levanta el módulo NestJS completo.

---

### Task 1: Buscador + orden alfabético en ClassGroupsPage (admin)

**Files:**
- Modify: `frontend/src/pages/admin/ClassGroupsPage.tsx`

**Interfaces:**
- Consumes: nada nuevo — usa el estado `students` y `selectedClassGroup` que ya existen en el componente.
- Produces: nada que otras tareas consuman (tarea aislada).

**Contexto exacto de lo que hay hoy:**

En `frontend/src/pages/admin/ClassGroupsPage.tsx`:
- Línea 147: `const [students, setStudents] = useState<Student[]>([]);`
- Líneas 584-588:
  ```tsx
  const transferData = students.map(student => ({
    key: student.id,
    title: `${student.user?.profile?.firstName || ''} ${student.user?.profile?.lastName || ''}`.trim(),
    description: student.enrollmentNumber || '',
  }));
  ```
- Líneas 817-841 (dentro del `Drawer` que muestra el detalle de un grupo):
  ```tsx
              <div className="flex justify-between items-center mb-4">
                <Title level={4}>Estudiantes ({selectedClassGroup.students.length})</Title>
                <Button
                  type="primary"
                  icon={<EditOutlined />}
                  onClick={() => handleManageStudents(selectedClassGroup)}
                  size="small"
                >
                  Gestionar
                </Button>
              </div>

              <List
                dataSource={selectedClassGroup.students}
                renderItem={student => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={<Avatar icon={<UserOutlined />} />}
                      title={`${student.user?.profile?.firstName || ''} ${student.user?.profile?.lastName || ''}`.trim()}
                      description={`Matrícula: ${student.enrollmentNumber || ''}`}
                    />
                  </List.Item>
                )}
              />
  ```
- Líneas 855-866 (modal de gestión de alumnos del grupo):
  ```tsx
        <Transfer
          dataSource={transferData}
          targetKeys={targetKeys}
          onChange={handleTransferChange}
          render={item => item.title}
          titles={['Estudiantes Disponibles', 'Estudiantes Asignados']}
          listStyle={{
            width: 300,
            height: 400,
          }}
        />
  ```
- `Input` ya está importado desde `antd` (línea 10 del fichero), así que `Input.Search` está disponible sin nuevo import.

- [ ] **Step 1: Añadir estado de búsqueda y helper de orden alfabético**

Justo debajo de la línea `const [selectedClassGroup, setSelectedClassGroup] = useState<ClassGroup | null>(null);` (línea 154), añade:

```tsx
  const [studentSearch, setStudentSearch] = useState('');

  const studentFullName = (s: { user?: { profile?: { firstName?: string; lastName?: string } } }) =>
    `${s.user?.profile?.firstName || ''} ${s.user?.profile?.lastName || ''}`.trim();

  const sortByStudentName = (
    a: { user?: { profile?: { firstName?: string; lastName?: string } } },
    b: { user?: { profile?: { firstName?: string; lastName?: string } } },
  ) => studentFullName(a).localeCompare(studentFullName(b), 'es', { sensitivity: 'base' });
```

- [ ] **Step 2: Resetear la búsqueda cuando cambia el grupo seleccionado**

Justo antes del `return (` del componente (línea 590), añade un `useEffect`:

```tsx
  useEffect(() => {
    setStudentSearch('');
  }, [selectedClassGroup?.id]);
```

`useEffect` ya está importado en el fichero (patrón estándar de React usado en todo el componente — verifica el import en la cabecera; si el fichero no importa `useEffect` de `'react'`, añádelo al import existente de React en la línea 1).

- [ ] **Step 3: Filtrar y ordenar la lista del Drawer, y añadir el buscador**

Sustituye el bloque de las líneas 817-841 por:

```tsx
              <div className="flex justify-between items-center mb-4">
                <Title level={4}>Estudiantes ({selectedClassGroup.students.length})</Title>
                <Button
                  type="primary"
                  icon={<EditOutlined />}
                  onClick={() => handleManageStudents(selectedClassGroup)}
                  size="small"
                >
                  Gestionar
                </Button>
              </div>

              <Input.Search
                placeholder="Buscar alumno por nombre o matrícula"
                allowClear
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                style={{ marginBottom: 12 }}
              />

              <List
                dataSource={[...selectedClassGroup.students]
                  .filter((student) => {
                    const query = studentSearch.trim().toLowerCase();
                    if (!query) return true;
                    return (
                      studentFullName(student).toLowerCase().includes(query) ||
                      (student.enrollmentNumber || '').toLowerCase().includes(query)
                    );
                  })
                  .sort(sortByStudentName)}
                renderItem={student => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={<Avatar icon={<UserOutlined />} />}
                      title={studentFullName(student)}
                      description={`Matrícula: ${student.enrollmentNumber || ''}`}
                    />
                  </List.Item>
                )}
              />
```

Nota: el contador del `Title` (`selectedClassGroup.students.length`) se deja igual a propósito — debe reflejar el total de alumnos del grupo, no el resultado filtrado.

- [ ] **Step 4: Ordenar y activar buscador nativo en el Transfer**

Sustituye las líneas 584-588 por:

```tsx
  const transferData = [...students]
    .sort(sortByStudentName)
    .map(student => ({
      key: student.id,
      title: studentFullName(student),
      description: student.enrollmentNumber || '',
    }));
```

Sustituye el bloque `<Transfer ... />` de las líneas 856-866 por:

```tsx
        <Transfer
          dataSource={transferData}
          targetKeys={targetKeys}
          onChange={handleTransferChange}
          render={item => item.title}
          titles={['Estudiantes Disponibles', 'Estudiantes Asignados']}
          showSearch
          filterOption={(inputValue, item) =>
            item.title.toLowerCase().includes(inputValue.toLowerCase()) ||
            item.description.toLowerCase().includes(inputValue.toLowerCase())
          }
          listStyle={{
            width: 300,
            height: 400,
          }}
        />
```

- [ ] **Step 5: Verificar tipos y build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build sin errores de TypeScript (el proyecto usa `tsc` + Vite build; cualquier error de tipos en `ClassGroupsPage.tsx` debe resolverse antes de continuar).

- [ ] **Step 6: Commit**

```bash
cd /opt/mw-panel
git add frontend/src/pages/admin/ClassGroupsPage.tsx
git commit -m "$(cat <<'EOF'
feat(admin): buscador y orden alfabético en gestión de estudiantes de grupos de clase

Añade Input.Search + orden alfabético (localeCompare es) tanto en el
Drawer de detalle de grupo como en el modal de asignación (Transfer
con showSearch nativo), para facilitar localizar alumnos en grupos
numerosos.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 2: Alumnos inactivos — Organización académica, Cuaderno (centralized-grades) y Asignaturas

**Files:**
- Modify: `backend/src/modules/academic-organization/services/academic-organization.service.ts:636-637,756-766`
- Modify: `backend/src/modules/grades/services/centralized-grades.service.ts:105-144,275-304`
- Modify: `backend/src/modules/subjects/subjects.service.ts:381-409,1076-1087`
- Test: `backend/src/modules/academic-organization/services/academic-organization.service.active-students.spec.ts`
- Test: `backend/src/modules/grades/services/centralized-grades.service.active-students.spec.ts`
- Test: `backend/src/modules/subjects/subjects.service.active-students.spec.ts`

**Interfaces:**
- Consumes: nada de otras tareas.
- Produces: nada que otras tareas consuman.

**Contexto / por qué son fugas reales:** ver hallazgos "Críticos" #1 y #3, y el helper `getStudentsForSubjectAssignment` (usado también por el hallazgo "Alto" #9, `recalculate-real/:sa`) de la auditoría de esta sesión. `getGroupContext` y el contador `studentCount` del kanban de Organización académica no filtran nunca por `isActive`; lo mismo para `getClassCentralizedGrades` (la vista de notas de clase que consume el frontend real) y para `findOneAssignment`/`getStudentsByClassGroups` de Asignaturas quien es consumido tanto por ADMIN como por TEACHER.

- [ ] **Step 1: `academic-organization.service.ts` — filtrar `studentCount` del kanban**

Localiza (líneas 636-637):

```ts
              (SELECT count(*)::int FROM subject_group_memberships m
               WHERE m."subjectAssignmentId" = sa.id AND m.status = 'active') AS "studentCount",
```

Sustitúyelo por:

```ts
              (SELECT count(*)::int FROM subject_group_memberships m
               JOIN students stu ON stu.id = m."studentId"
               JOIN users usr ON usr.id = stu."userId"
               WHERE m."subjectAssignmentId" = sa.id AND m.status = 'active' AND usr."isActive" = true) AS "studentCount",
```

- [ ] **Step 2: `academic-organization.service.ts` — filtrar el roster (`getGroupContext`)**

Localiza, dentro de `getGroupContext` (líneas 756-766):

```ts
    const memberships = await this.dataSource.query(
      `SELECT m.id, m."studentId", m."effectiveFrom", m."effectiveTo", m.status,
              m."isInferred", m.version,
              trim(concat(up."firstName", ' ', up."lastName")) AS "displayName"
       FROM subject_group_memberships m
       JOIN students st ON st.id = m."studentId"
       LEFT JOIN user_profiles up ON up."userId" = st."userId"
       WHERE m."subjectAssignmentId" = $1 ${membershipFilter}
       ORDER BY m."effectiveFrom" DESC`,
      membershipParams
    );
```

Sustitúyelo por:

```ts
    const memberships = await this.dataSource.query(
      `SELECT m.id, m."studentId", m."effectiveFrom", m."effectiveTo", m.status,
              m."isInferred", m.version,
              trim(concat(up."firstName", ' ', up."lastName")) AS "displayName"
       FROM subject_group_memberships m
       JOIN students st ON st.id = m."studentId"
       JOIN users u ON u.id = st."userId"
       LEFT JOIN user_profiles up ON up."userId" = st."userId"
       WHERE m."subjectAssignmentId" = $1 AND u."isActive" = true ${membershipFilter}
       ORDER BY m."effectiveFrom" DESC`,
      membershipParams
    );
```

- [ ] **Step 3: Test de `academic-organization.service.ts`**

Crea `backend/src/modules/academic-organization/services/academic-organization.service.active-students.spec.ts`:

```ts
import { AcademicOrganizationService } from './academic-organization.service';

describe('AcademicOrganizationService — alumnos inactivos', () => {
  it('getGroupContext filtra por u."isActive" = true en la query de memberships', () => {
    const source = AcademicOrganizationService.prototype.getGroupContext.toString();
    expect(source).toContain('u."isActive" = true');
  });

  it('el contador studentCount del kanban filtra por usr."isActive" = true', () => {
    const source = AcademicOrganizationService.prototype.getGroupContext.toString();
    // getGroupContext es el único lugar de este fichero con el patrón de conteo;
    // el contador del kanban vive en el método que lista asignaciones — comprobamos
    // el fichero completo para no acoplarnos al nombre exacto del método.
    const fs = require('fs');
    const path = require('path');
    const fileContent = fs.readFileSync(
      path.join(__dirname, 'academic-organization.service.ts'),
      'utf8',
    );
    expect(fileContent).toContain('usr."isActive" = true) AS "studentCount"');
    expect(source).toBeDefined();
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/academic-organization/services/academic-organization.service.active-students.spec.ts`
Expected: FAIL antes del Step 1/2 (el string buscado no existe todavía) — si ya llegaste aquí después de aplicar los steps 1-2, ejecuta el test ahora y comprueba que PASA.

- [ ] **Step 4: `centralized-grades.service.ts` — filtrar `getStudentsForSubjectAssignment`**

Localiza (líneas 126-128):

```ts
    const studentsById = new Map<string, Student>();
    for (const student of subjectAssignment.students || []) {
      studentsById.set(student.id, student);
    }
```

Sustitúyelo por:

```ts
    const studentsById = new Map<string, Student>();
    for (const student of subjectAssignment.students || []) {
      if (student.user?.isActive === true) studentsById.set(student.id, student);
    }
```

Localiza (líneas 130-138):

```ts
    if (groupIds.size > 0) {
      const groupedStudents = await this.studentRepository
        .createQueryBuilder('student')
        .innerJoin('student.classGroups', 'classGroup')
        .leftJoinAndSelect('student.user', 'user')
        .where('classGroup.id IN (:...groupIds)', { groupIds: [...groupIds] })
        .getMany();
      for (const student of groupedStudents) studentsById.set(student.id, student);
    }
```

Sustitúyelo por:

```ts
    if (groupIds.size > 0) {
      const groupedStudents = await this.studentRepository
        .createQueryBuilder('student')
        .innerJoin('student.classGroups', 'classGroup')
        .leftJoinAndSelect('student.user', 'user')
        .where('classGroup.id IN (:...groupIds)', { groupIds: [...groupIds] })
        .andWhere('user.isActive = true')
        .getMany();
      for (const student of groupedStudents) studentsById.set(student.id, student);
    }
```

- [ ] **Step 5: `centralized-grades.service.ts` — filtrar `getClassCentralizedGrades`**

Localiza (líneas 292-298):

```ts
      const queryBuilder = this.centralizedGradeRepository
        .createQueryBuilder('grade')
        .leftJoinAndSelect('grade.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('grade.subject', 'subject')
        .where('grade.subjectAssignmentId = :subjectAssignmentId', { subjectAssignmentId });
```

Sustitúyelo por:

```ts
      const queryBuilder = this.centralizedGradeRepository
        .createQueryBuilder('grade')
        .leftJoinAndSelect('grade.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('grade.subject', 'subject')
        .where('grade.subjectAssignmentId = :subjectAssignmentId', { subjectAssignmentId })
        .andWhere('user.isActive = true');
```

- [ ] **Step 6: Test de `centralized-grades.service.ts`**

Crea `backend/src/modules/grades/services/centralized-grades.service.active-students.spec.ts`:

```ts
import { CentralizedGradesService } from './centralized-grades.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['innerJoin', 'leftJoinAndSelect', 'where', 'andWhere', 'orderBy'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('CentralizedGradesService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });

  it('getStudentsForSubjectAssignment excluye alumnos inactivos del grupo legacy/explícitos', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    service.subjectAssignmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: null,
        classGroups: [],
        students: [active('a1'), inactive('a2')],
      }),
    };
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder([])) };
    service.logger = { log: jest.fn() };

    const students = await service.getStudentsForSubjectAssignment('sa-1');

    expect(students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getStudentsForSubjectAssignment aplica el filtro isActive en la query de grupos', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    const qb = mockQueryBuilder([active('g1')]);
    service.subjectAssignmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: { id: 'cg-1' },
        classGroups: [],
        students: [],
      }),
    };
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    service.logger = { log: jest.fn() };

    await service.getStudentsForSubjectAssignment('sa-1');

    expect(qb.andWhere).toHaveBeenCalledWith('user.isActive = true');
  });

  it('getClassCentralizedGrades filtra por user.isActive = true', async () => {
    const service = Object.create(CentralizedGradesService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.centralizedGradeRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    service.logger = { log: jest.fn() };

    await service.getClassCentralizedGrades('sa-1');

    expect(qb.andWhere).toHaveBeenCalledWith('user.isActive = true');
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/grades/services/centralized-grades.service.active-students.spec.ts`
Expected: PASS (tras aplicar Steps 4-5; antes de aplicarlos, el primer test falla porque `students` incluiría también `a2`, y los otros dos fallan porque `andWhere` nunca se llama con ese argumento).

- [ ] **Step 7: `subjects.service.ts` — filtrar `findOneAssignment`**

Localiza (líneas 381-409):

```ts
  async findOneAssignment(id: string): Promise<SubjectAssignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: { id },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.courses',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
        'classGroups', // Nueva relación ManyToMany
        'classGroups.courses',
        'classGroups.students',
        'classGroups.students.user',
        'classGroups.students.user.profile',
        'academicYear',
      ],
    });

    if (!assignment) {
      throw new NotFoundException(`Asignación con ID ${id} no encontrada`);
    }

    return assignment;
  }
```

Sustitúyelo por:

```ts
  async findOneAssignment(id: string): Promise<SubjectAssignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: { id },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.courses',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
        'classGroups', // Nueva relación ManyToMany
        'classGroups.courses',
        'classGroups.students',
        'classGroups.students.user',
        'classGroups.students.user.profile',
        'academicYear',
      ],
    });

    if (!assignment) {
      throw new NotFoundException(`Asignación con ID ${id} no encontrada`);
    }

    if (assignment.classGroup?.students) {
      assignment.classGroup.students = assignment.classGroup.students.filter(
        (student) => student.user?.isActive === true,
      );
    }
    if (assignment.classGroups) {
      assignment.classGroups = assignment.classGroups.map((group) => ({
        ...group,
        students: (group.students || []).filter((student) => student.user?.isActive === true),
      })) as typeof assignment.classGroups;
    }

    return assignment;
  }
```

- [ ] **Step 8: `subjects.service.ts` — filtrar `getStudentsByClassGroups`**

Localiza (líneas 1076-1087):

```ts
        const students = await this.classGroupRepository.query(
          `
          SELECT s.id, s."enrollmentNumber", up."firstName", up."lastName"
          FROM class_students cs
          INNER JOIN students s ON s.id = cs."studentId"
          INNER JOIN users u ON u.id = s."userId"
          INNER JOIN user_profiles up ON up."userId" = u.id
          WHERE cs."classId" = $1
          ORDER BY up."firstName", up."lastName"
        `,
          [groupId]
        );
```

Sustitúyelo por:

```ts
        const students = await this.classGroupRepository.query(
          `
          SELECT s.id, s."enrollmentNumber", up."firstName", up."lastName"
          FROM class_students cs
          INNER JOIN students s ON s.id = cs."studentId"
          INNER JOIN users u ON u.id = s."userId"
          INNER JOIN user_profiles up ON up."userId" = u.id
          WHERE cs."classId" = $1 AND u."isActive" = true
          ORDER BY up."firstName", up."lastName"
        `,
          [groupId]
        );
```

- [ ] **Step 9: Test de `subjects.service.ts`**

Crea `backend/src/modules/subjects/subjects.service.active-students.spec.ts`:

```ts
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
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/subjects/subjects.service.active-students.spec.ts`
Expected: PASS tras aplicar los Steps 7-8.

- [ ] **Step 10: Ejecutar toda la suite de los 3 módulos tocados para comprobar que no se rompió nada existente**

Run: `cd /opt/mw-panel/backend && npx jest src/modules/academic-organization src/modules/grades/services/centralized-grades.service src/modules/subjects/subjects.service --silent=false`
Expected: todos los specs existentes de esos ficheros (incluidos los nuevos) en PASS.

- [ ] **Step 11: Commit**

```bash
cd /opt/mw-panel
git add backend/src/modules/academic-organization/services/academic-organization.service.ts \
        backend/src/modules/academic-organization/services/academic-organization.service.active-students.spec.ts \
        backend/src/modules/grades/services/centralized-grades.service.ts \
        backend/src/modules/grades/services/centralized-grades.service.active-students.spec.ts \
        backend/src/modules/subjects/subjects.service.ts \
        backend/src/modules/subjects/subjects.service.active-students.spec.ts
git commit -m "$(cat <<'EOF'
fix: ocultar alumnos dados de baja en Organización académica, Cuaderno y Asignaturas

Alumnos con user.isActive = false seguían apareciendo con nombre en:
- el roster y el contador de alumnos del kanban de Organización académica
- la vista de notas de clase del Cuaderno (y en el recálculo real, que
  reutiliza el mismo helper getStudentsForSubjectAssignment)
- los selectores de admin de Asignaturas (students-by-groups y
  assignments/:id), donde el filtrado de roster existente solo se
  aplicaba a profesores, nunca a admin

Se aplica el mismo patrón ya usado en el resto del repo (filtro
user.isActive = true en la query, o post-fetch .filter() cuando la
query ya trae la relación cargada).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 3: Alumnos inactivos — Grupos de clase, Profesores y Tareas

**Files:**
- Modify: `backend/src/modules/class-groups/class-groups.service.ts:492-505`
- Modify: `backend/src/modules/teachers/teachers.service.ts:224-419` (añade un método privado nuevo + 4 puntos de uso)
- Modify: `backend/src/modules/tasks/tasks.service.ts:2761-2953` (3 puntos)
- Test: `backend/src/modules/class-groups/class-groups.service.active-students.spec.ts`
- Test: `backend/src/modules/teachers/teachers.service.active-students.spec.ts`
- Test: `backend/src/modules/tasks/tasks.service.active-students.spec.ts`

**Interfaces:**
- Consumes: nada de otras tareas.
- Produces: nada que otras tareas consuman.

**Contexto / por qué son fugas reales:** ver hallazgos "Crítico" #4 y "Alto" #5 y #6 de la auditoría. `getAvailableStudents` (selector "añadir alumno a grupo") no filtra `isActive`. Los 4 endpoints reales de `teachers.service.ts` (dashboard, overview, `/teachers/me` vía `findByUserId`, estadísticas) cuentan y listan alumnos de `tutoredClasses.students` sin filtrar. En `tasks.service.ts`, de los 5 puntos que señaló la auditoría, **solo 3 son fugas reales hoy** — los otros 2 (`calculateEngagementMetrics` y `getUpcomingDeadlines`) están inertes porque su query ni siquiera carga la relación `classGroup`/`classGroup.students`, así que su cálculo ya da 0 hoy por un bug preexistente no relacionado (relación no cargada) que **no se toca** en este plan (ver Global Constraints — no se corrigen bugs fuera de "alumno inactivo visible", y arreglar esa relación cambiaría además otros valores devueltos como `submissionRate`, fuera de lo pedido).

- [ ] **Step 1: `class-groups.service.ts` — filtrar `getAvailableStudents`**

Localiza (líneas 492-505):

```ts
  async getAvailableStudents(courseId?: string): Promise<Student[]> {
    const queryBuilder = this.studentRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups');

    if (courseId) {
      queryBuilder.andWhere('course.id = :courseId', { courseId });
    }

    return queryBuilder.getMany();
  }
```

Sustitúyelo por:

```ts
  async getAvailableStudents(courseId?: string): Promise<Student[]> {
    const queryBuilder = this.studentRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups')
      .where('user.isActive = :isActive', { isActive: true });

    if (courseId) {
      queryBuilder.andWhere('course.id = :courseId', { courseId });
    }

    return queryBuilder.getMany();
  }
```

- [ ] **Step 2: Test de `class-groups.service.ts`**

Crea `backend/src/modules/class-groups/class-groups.service.active-students.spec.ts`:

```ts
import { ClassGroupsService } from './class-groups.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('ClassGroupsService — alumnos inactivos', () => {
  it('getAvailableStudents filtra por user.isActive = true', async () => {
    const service = Object.create(ClassGroupsService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.studentRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await service.getAvailableStudents();

    expect(qb.where).toHaveBeenCalledWith('user.isActive = :isActive', { isActive: true });
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/class-groups/class-groups.service.active-students.spec.ts`
Expected: PASS tras el Step 1.

- [ ] **Step 3: `teachers.service.ts` — añadir helper privado**

Localiza el final del método `remove` (líneas 216-222):

```ts
  async remove(id: string): Promise<void> {
    const teacher = await this.findOne(id);
    
    // Soft delete by deactivating the user
    teacher.user.isActive = false;
    await this.usersRepository.save(teacher.user);
  }

  async getTeacherDashboard(userId: string): Promise<any> {
```

Inserta el helper entre ambos métodos, quedando:

```ts
  async remove(id: string): Promise<void> {
    const teacher = await this.findOne(id);
    
    // Soft delete by deactivating the user
    teacher.user.isActive = false;
    await this.usersRepository.save(teacher.user);
  }

  /**
   * Los alumnos dados de baja (user.isActive = false) nunca deben contarse ni
   * listarse en el roster/estadísticas del profesor.
   */
  private withActiveStudentsOnly<T extends { students?: any[] }>(classGroups?: T[]): T[] {
    return (classGroups || []).map((cg) => ({
      ...cg,
      students: (cg.students || []).filter((s: any) => s.user?.isActive === true),
    }));
  }

  async getTeacherDashboard(userId: string): Promise<any> {
```

- [ ] **Step 4: `teachers.service.ts` — aplicar el helper en `getTeacherDashboard`**

Localiza (líneas 239-243, justo tras la comprobación de "no encontrado"):

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Build dashboard data
```

Sustitúyelo por:

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    // Build dashboard data
```

- [ ] **Step 5: `teachers.service.ts` — aplicar el helper en `getTeacherOverview`**

Localiza el final del bloque de "profesor no encontrado" de `getTeacherOverview` (líneas 291-309):

```ts
    if (!teacher) {
      const user = await this.usersRepository.findOne({
        where: { id: userId },
        relations: ['profile'],
      });
      return {
        teacher: {
          firstName: user?.profile?.firstName || '',
          department: user?.profile?.department || 'Sin departamento',
          position: user?.profile?.position || 'Profesor',
          employeeNumber: null,
          specialties: [],
        },
        kpis: { totalClasses: 0, totalStudents: 0, totalSubjects: 0, weeklyHours: 0 },
        pending: { grading: 0, attendance: 0 },
        recentEvaluations: [],
      };
    }

    const totalClasses = teacher.tutoredClasses?.length || 0;
```

Sustitúyelo por:

```ts
    if (!teacher) {
      const user = await this.usersRepository.findOne({
        where: { id: userId },
        relations: ['profile'],
      });
      return {
        teacher: {
          firstName: user?.profile?.firstName || '',
          department: user?.profile?.department || 'Sin departamento',
          position: user?.profile?.position || 'Profesor',
          employeeNumber: null,
          specialties: [],
        },
        kpis: { totalClasses: 0, totalStudents: 0, totalSubjects: 0, weeklyHours: 0 },
        pending: { grading: 0, attendance: 0 },
        recentEvaluations: [],
      };
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    const totalClasses = teacher.tutoredClasses?.length || 0;
```

- [ ] **Step 6: `teachers.service.ts` — aplicar el helper en `findByUserId`**

Localiza (líneas 379-384):

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    return teacher;
  }
```

(este bloque pertenece a `findByUserId`; es el único `return teacher;` seguido de un cierre de método antes de `getTeacherStatistics` — comprueba por el `async findByUserId(userId: string): Promise<Teacher> {` que lo precede). Sustitúyelo por:

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    return teacher;
  }
```

- [ ] **Step 7: `teachers.service.ts` — aplicar el helper en `getTeacherStatistics`**

Localiza (líneas 392-397):

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Calculate real statistics from database
    const totalClasses = teacher.tutoredClasses?.length || 0;
```

Sustitúyelo por:

```ts
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    // Calculate real statistics from database
    const totalClasses = teacher.tutoredClasses?.length || 0;
```

- [ ] **Step 8: Test de `teachers.service.ts`**

Crea `backend/src/modules/teachers/teachers.service.active-students.spec.ts`:

```ts
import { NotFoundException } from '@nestjs/common';
import { TeachersService } from './teachers.service';

describe('TeachersService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });
  const teacherFixture = () => ({
    id: 't1',
    specialties: [],
    employeeNumber: 'E1',
    user: { id: 'u1', email: 'x@x.com', role: 'teacher', isActive: true, profile: {}, lastLoginAt: null },
    subjects: [],
    subjectAssignments: [],
    tutoredClasses: [
      { id: 'cg1', name: 'Grupo 1', section: 'A', students: [active('a1'), inactive('a2')] },
    ],
    updatedAt: new Date(),
  });

  it('getTeacherDashboard cuenta y lista solo alumnos activos', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };

    const dashboard = await service.getTeacherDashboard('u1');

    expect(dashboard.summary.totalStudents).toBe(1);
    expect(dashboard.classes[0].students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getTeacherOverview cuenta solo alumnos activos en kpis.totalStudents', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };
    service.usersRepository = { findOne: jest.fn() };
    service.teachersRepository.manager = {
      query: jest.fn().mockResolvedValue([{ n: 0 }]),
    };

    const overview = await service.getTeacherOverview('u1');

    expect(overview.kpis.totalStudents).toBe(1);
  });

  it('findByUserId devuelve tutoredClasses con solo alumnos activos', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };

    const teacher = await service.findByUserId('u1');

    expect(teacher.tutoredClasses[0].students.map((s: any) => s.id)).toEqual(['a1']);
  });

  it('getTeacherStatistics cuenta solo alumnos activos en totalStudents', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(teacherFixture()) };

    const stats = await service.getTeacherStatistics('u1');

    expect(stats.totalStudents).toBe(1);
  });

  it('findByUserId sigue lanzando NotFoundException si no hay profesor', async () => {
    const service = Object.create(TeachersService.prototype) as any;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue(null) };

    await expect(service.findByUserId('u1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/teachers/teachers.service.active-students.spec.ts`
Expected: PASS tras los Steps 3-7.

- [ ] **Step 9: `tasks.service.ts` — filtrar `getTaskSubmissionAnalytics`**

Localiza (líneas 2761-2780):

```ts
  async getTaskSubmissionAnalytics(taskId: string, teacherId: string) {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, teacherId },
      relations: [
        'submissions',
        'submissions.student',
        'submissions.student.user',
        'submissions.student.user.profile',
        'submissions.attachments',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
      ],
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }

    const totalStudents = task.subjectAssignment?.classGroup?.students?.length || 0;
```

Sustitúyelo por:

```ts
  async getTaskSubmissionAnalytics(taskId: string, teacherId: string) {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, teacherId },
      relations: [
        'submissions',
        'submissions.student',
        'submissions.student.user',
        'submissions.student.user.profile',
        'submissions.attachments',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
      ],
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }

    const totalStudents = task.subjectAssignment?.classGroup?.students?.filter(
      (s) => s.user?.isActive === true,
    ).length || 0;
```

- [ ] **Step 10: `tasks.service.ts` — filtrar `getOverdueTasks`**

Localiza (líneas 2881-2899):

```ts
  async getOverdueTasks(teacherId: string) {
    const now = new Date();
    const overdueTasks = await this.tasksRepository.find({
      where: {
        teacherId,
        dueDate: Between(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), now),
        status: TaskStatus.PUBLISHED,
      },
      relations: [
        'submissions',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.subject',
      ],
    });

    return overdueTasks.map(task => {
      const totalStudents = task.subjectAssignment?.classGroup?.students?.length || 0;
```

Sustitúyelo por:

```ts
  async getOverdueTasks(teacherId: string) {
    const now = new Date();
    const overdueTasks = await this.tasksRepository.find({
      where: {
        teacherId,
        dueDate: Between(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), now),
        status: TaskStatus.PUBLISHED,
      },
      relations: [
        'submissions',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
        'subjectAssignment.subject',
      ],
    });

    return overdueTasks.map(task => {
      const totalStudents = task.subjectAssignment?.classGroup?.students?.filter(
        (s) => s.user?.isActive === true,
      ).length || 0;
```

- [ ] **Step 11: `tasks.service.ts` — filtrar `sendBulkReminders`**

Localiza (líneas 2938-2942):

```ts
    for (const task of tasks) {
      const studentsToRemind = task.subjectAssignment?.classGroup?.students?.filter(student => {
        // Solo enviar recordatorio si no ha entregado la tarea
        return !task.submissions?.some(submission => submission.studentId === student.id);
      }) || [];
```

Sustitúyelo por:

```ts
    for (const task of tasks) {
      const studentsToRemind = task.subjectAssignment?.classGroup?.students?.filter(student => {
        if (student.user?.isActive !== true) return false;
        // Solo enviar recordatorio si no ha entregado la tarea
        return !task.submissions?.some(submission => submission.studentId === student.id);
      }) || [];
```

(la relación `subjectAssignment.classGroup.students.user` ya está en el array de `relations` de `sendBulkReminders` — línea 2927 — no hace falta tocarlo.)

- [ ] **Step 12: Test de `tasks.service.ts`**

Crea `backend/src/modules/tasks/tasks.service.active-students.spec.ts`:

```ts
import { TasksService } from './tasks.service';

describe('TasksService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });

  it('getTaskSubmissionAnalytics cuenta totalStudents solo con alumnos activos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      findOne: jest.fn().mockResolvedValue({
        submissions: [],
        subjectAssignment: {
          classGroup: { students: [active('a1'), inactive('a2')] },
        },
      }),
    };

    const result = await service.getTaskSubmissionAnalytics('task-1', 'teacher-1');

    expect(result.taskInfo.totalStudents).toBe(1);
  });

  it('getOverdueTasks cuenta totalStudents solo con alumnos activos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'task-1',
          title: 'T1',
          dueDate: new Date(),
          submissions: [],
          subjectAssignment: {
            subject: { name: 'Mates' },
            classGroup: { students: [active('a1'), inactive('a2')] },
          },
        },
      ]),
    };

    const [result] = await service.getOverdueTasks('teacher-1');

    expect(result.totalStudents).toBe(1);
  });

  it('sendBulkReminders no cuenta recordatorios para alumnos inactivos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'task-1',
          submissions: [],
          subjectAssignment: {
            classGroup: { students: [active('a1'), inactive('a2')] },
          },
        },
      ]),
    };

    const result = await service.sendBulkReminders(['task-1'], 'teacher-1');

    expect(result.reminderCount).toBe(1);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.active-students.spec.ts`
Expected: PASS tras los Steps 9-11.

- [ ] **Step 13: Ejecutar toda la suite de los 3 módulos tocados**

Run: `cd /opt/mw-panel/backend && npx jest src/modules/class-groups/class-groups.service src/modules/teachers/teachers.service src/modules/tasks/tasks.service --silent=false`
Expected: todos los specs existentes (incluidos los nuevos) en PASS. Presta especial atención a `tasks/tasks.service.assignment-members.spec.ts` y demás specs de `tasks.service.*` — no deben romperse por los cambios de relations/filtrado.

- [ ] **Step 14: Commit**

```bash
cd /opt/mw-panel
git add backend/src/modules/class-groups/class-groups.service.ts \
        backend/src/modules/class-groups/class-groups.service.active-students.spec.ts \
        backend/src/modules/teachers/teachers.service.ts \
        backend/src/modules/teachers/teachers.service.active-students.spec.ts \
        backend/src/modules/tasks/tasks.service.ts \
        backend/src/modules/tasks/tasks.service.active-students.spec.ts
git commit -m "$(cat <<'EOF'
fix: ocultar alumnos dados de baja en Grupos de clase, Profesores y Tareas

- class-groups: el selector "añadir alumno a grupo" ya no mezcla
  alumnos activos e inactivos.
- teachers: dashboard, overview, /teachers/me y estadísticas ya no
  cuentan ni listan alumnos dados de baja en tutoredClasses.
- tasks: analíticas de entregas, tareas atrasadas y recordatorios
  masivos ya no cuentan alumnos inactivos como "sin entregar".
  (calculateEngagementMetrics y getUpcomingDeadlines quedan fuera de
  este cambio: su cálculo ya es inerte hoy por un bug preexistente no
  relacionado — la relación classGroup.students ni se carga — y
  arreglarlo cambiaría otros valores devueltos, fuera de este alcance.)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 4: Alumnos inactivos — Notas del centro, Asistencia, Expedientes, Apuntes y Mensajería

**Files:**
- Modify: `backend/src/modules/grades/grades.service.ts:1247-1251`
- Modify: `backend/src/modules/attendance/attendance.service.ts:1855-1864`
- Modify: `backend/src/modules/academic-records/services/report-generator.service.ts:183-190`
- Modify: `backend/src/modules/student-notes/services/shared-notes.service.ts:63-66`
- Modify: `backend/src/modules/communications/communications.service.ts:1627-1630`
- Test: `backend/src/modules/grades/grades.service.active-students.spec.ts`
- Test: `backend/src/modules/attendance/attendance.service.active-students.spec.ts`
- Test: `backend/src/modules/academic-records/services/report-generator.service.active-students.spec.ts`
- Test: `backend/src/modules/student-notes/services/shared-notes.service.active-students.spec.ts`
- Test: `backend/src/modules/communications/communications.service.active-students.spec.ts`

**Interfaces:**
- Consumes: nada de otras tareas.
- Produces: nada que otras tareas consuman.

**Contexto / por qué son fugas reales:** hallazgos "Alto" #7 y #8, y "Medio" #10, #11 y #12 de la auditoría. `getSchoolGradesOverview` (admin) infla `studentCount`/`classAverage` con alumnos de baja. `getAttendanceAlerts` (admin) puede mostrar una alerta "crítica" con nombre y matrícula de un alumno ya inactivo. El PDF de informe de clase puede incluir alumnos de baja. Un alumno activo podría ver como "compañero de clase" (y compartirle un apunte) a alguien dado de baja. El punto #12 (mensajería) está hoy enmascarado por otro bug de relación no recargada, pero el arreglo es una línea sin riesgo — se aplica igualmente como refuerzo, sin tocar el bug que lo enmascara.

- [ ] **Step 1: `grades.service.ts` — filtrar `getSchoolGradesOverview` preservando clases sin alumnos**

Localiza (líneas 1247-1251):

```ts
    let query = this.classGroupRepository
      .createQueryBuilder('classGroup')
      .leftJoinAndSelect('classGroup.students', 'students')
      .leftJoinAndSelect('students.educationalLevel', 'level')
      .leftJoinAndSelect('students.course', 'course');
```

Sustitúyelo por:

```ts
    let query = this.classGroupRepository
      .createQueryBuilder('classGroup')
      .leftJoinAndSelect('classGroup.students', 'students')
      .leftJoinAndSelect('students.user', 'studentUser')
      .leftJoinAndSelect('students.educationalLevel', 'level')
      .leftJoinAndSelect('students.course', 'course')
      .andWhere('(studentUser.id IS NULL OR studentUser.isActive = true)');
```

Nota: la condición `studentUser.id IS NULL OR ...` es necesaria porque `leftJoinAndSelect('classGroup.students', ...)` es un LEFT JOIN — un grupo de clase legítimamente sin ningún alumno también aparece como una fila con `students` a NULL, y esa fila debe seguir apareciendo en el resumen del centro (con `studentCount: 0`) en vez de desaparecer por completo.

- [ ] **Step 2: Test de `grades.service.ts`**

Primero comprueba el nombre exacto del `describe`/import ya usado en `backend/src/modules/grades/grades.service.spec.ts` (Read ese fichero) para replicar el mismo estilo de constructor/stub del servicio en el test nuevo — usa el mismo patrón `Object.create(GradesService.prototype)` que las demás tareas de este plan si ese fichero también lo usa; si en cambio usa `Test.createTestingModule` de `@nestjs/testing`, sigue ESE patrón en vez del `Object.create` para mantener consistencia dentro del mismo módulo.

Crea `backend/src/modules/grades/grades.service.active-students.spec.ts`:

```ts
import { GradesService } from './grades.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('GradesService — alumnos inactivos', () => {
  it('getSchoolGradesOverview filtra por studentUser.isActive preservando grupos vacíos', async () => {
    const service = Object.create(GradesService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.classGroupRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await service.getSchoolGradesOverview({}, 'admin-1');

    expect(qb.andWhere).toHaveBeenCalledWith('(studentUser.id IS NULL OR studentUser.isActive = true)');
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/grades/grades.service.active-students.spec.ts`
Expected: PASS tras el Step 1. Si `GradesService` requiere argumentos de constructor obligatorios que `Object.create` no cubre y el test falla por eso (no por la aserción), sustituye el `Object.create` por el patrón que ya use `grades.service.spec.ts` para este mismo servicio.

- [ ] **Step 3: `attendance.service.ts` — filtrar `getAttendanceAlerts`**

Localiza (líneas 1855-1864):

```ts
      const records = await this.attendanceRecordRepository
        .createQueryBuilder('record')
        .leftJoinAndSelect('record.student', 'student')
        .leftJoinAndSelect('student.user', 'studentUser')
        .leftJoinAndSelect('studentUser.profile', 'studentProfile')
        .leftJoinAndSelect('record.markedBy', 'markedBy')
        .leftJoinAndSelect('markedBy.profile', 'markedByProfile')
        .where('record.date >= :startDate', { startDate: startDateStr })
        .andWhere('record.date <= :endDate', { endDate: endDateStr })
        .getMany();
```

Sustitúyelo por:

```ts
      const records = await this.attendanceRecordRepository
        .createQueryBuilder('record')
        .leftJoinAndSelect('record.student', 'student')
        .leftJoinAndSelect('student.user', 'studentUser')
        .leftJoinAndSelect('studentUser.profile', 'studentProfile')
        .leftJoinAndSelect('record.markedBy', 'markedBy')
        .leftJoinAndSelect('markedBy.profile', 'markedByProfile')
        .where('record.date >= :startDate', { startDate: startDateStr })
        .andWhere('record.date <= :endDate', { endDate: endDateStr })
        .andWhere('studentUser.isActive = :isActive', { isActive: true })
        .getMany();
```

- [ ] **Step 4: Test de `attendance.service.ts`**

Crea `backend/src/modules/attendance/attendance.service.active-students.spec.ts`:

```ts
import { AttendanceService } from './attendance.service';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('AttendanceService — alumnos inactivos', () => {
  it('getAttendanceAlerts filtra por studentUser.isActive = true', async () => {
    const service = Object.create(AttendanceService.prototype) as any;
    const qb = mockQueryBuilder([]);
    service.attendanceRecordRepository = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await service.getAttendanceAlerts(30);

    expect(qb.andWhere).toHaveBeenCalledWith('studentUser.isActive = :isActive', { isActive: true });
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/attendance/attendance.service.active-students.spec.ts`
Expected: PASS tras el Step 3. Si `AttendanceService` requiere argumentos de constructor obligatorios que `Object.create` no cubre y el test falla por eso, sigue el patrón que ya use `attendance.service.operational-scope.spec.ts` para este mismo servicio.

- [ ] **Step 5: `report-generator.service.ts` — filtrar `generateClassReport`**

Localiza (líneas 182-190):

```ts
    // Obtener todos los estudiantes de la clase
    const students = await this.studentsRepository.find({
      where: { classGroups: { id: classGroupId } },
      relations: [
        'user',
        'user.profile',
        'classGroup',
      ],
    });
```

Sustitúyelo por:

```ts
    // Obtener todos los estudiantes de la clase
    const students = await this.studentsRepository.find({
      where: { classGroups: { id: classGroupId }, user: { isActive: true } },
      relations: [
        'user',
        'user.profile',
        'classGroup',
      ],
    });
```

- [ ] **Step 6: Test de `report-generator.service.ts`**

Crea `backend/src/modules/academic-records/services/report-generator.service.active-students.spec.ts`:

```ts
import { ReportGeneratorService } from './report-generator.service';

describe('ReportGeneratorService — alumnos inactivos', () => {
  it('generateClassReport pide solo alumnos activos al repositorio', async () => {
    const service = Object.create(ReportGeneratorService.prototype) as any;
    service.settingsService = { isModuleEnabled: jest.fn().mockResolvedValue(true) };
    service.studentsRepository = { find: jest.fn().mockResolvedValue([]) };

    await expect(
      service.generateClassReport('cg-1', '2025-2026'),
    ).rejects.toThrow('No se encontraron estudiantes para esta clase');

    expect(service.studentsRepository.find).toHaveBeenCalledWith({
      where: { classGroups: { id: 'cg-1' }, user: { isActive: true } },
      relations: ['user', 'user.profile', 'classGroup'],
    });
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/academic-records/services/report-generator.service.active-students.spec.ts`
Expected: PASS tras el Step 5.

- [ ] **Step 7: `shared-notes.service.ts` — filtrar `getClassmates`**

Localiza (líneas 62-68):

```ts
    // Recorrer todas las clases del estudiante
    for (const classGroup of student.classGroups) {
      for (const classmate of classGroup.students) {
        // Excluir al propio estudiante
        if (classmate.id === student.id) continue;

        const classmateId = classmate.user.id;
```

Sustitúyelo por:

```ts
    // Recorrer todas las clases del estudiante
    for (const classGroup of student.classGroups) {
      for (const classmate of classGroup.students) {
        // Excluir al propio estudiante y a compañeros dados de baja
        if (classmate.id === student.id) continue;
        if (classmate.user?.isActive !== true) continue;

        const classmateId = classmate.user.id;
```

- [ ] **Step 8: Test de `shared-notes.service.ts`**

Crea `backend/src/modules/student-notes/services/shared-notes.service.active-students.spec.ts`:

```ts
import { SharedNotesService } from './shared-notes.service';

describe('SharedNotesService — alumnos inactivos', () => {
  it('getClassmates excluye compañeros de clase dados de baja', async () => {
    const service = Object.create(SharedNotesService.prototype) as any;
    service.studentRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'me',
        classGroups: [
          {
            students: [
              { id: 'me', user: { id: 'u-me', isActive: true } },
              { id: 'c1', user: { id: 'u-c1', isActive: true, email: 'c1@x.com', profile: {} } },
              { id: 'c2', user: { id: 'u-c2', isActive: false, email: 'c2@x.com', profile: {} } },
            ],
          },
        ],
      }),
    };

    const classmates = await service.getClassmates('u-me');

    expect(classmates.map((c: any) => c.id)).toEqual(['u-c1']);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/student-notes/services/shared-notes.service.active-students.spec.ts`
Expected: PASS tras el Step 7. Ajusta los campos del fixture (`ClassmateDto`) si al leer el resto de `getClassmates` (líneas 68-95, más allá de lo ya mostrado en este plan) el shape que construye difiere del asumido aquí — el implementador debe leer el método completo antes de escribir el test.

- [ ] **Step 9: `communications.service.ts` — filtrar `getGroupUsers`**

Localiza (líneas 1627-1630):

```ts
    const students = group.students || [];
    for (const student of students) {
      if (student.user) usersById.set(student.user.id, student.user);
    }
```

Sustitúyelo por:

```ts
    const students = group.students || [];
    for (const student of students) {
      if (student.user && student.user.isActive) usersById.set(student.user.id, student.user);
    }
```

- [ ] **Step 10: Test de `communications.service.ts`**

Crea `backend/src/modules/communications/communications.service.active-students.spec.ts`:

```ts
import { CommunicationsService } from './communications.service';

describe('CommunicationsService — alumnos inactivos', () => {
  it('getGroupUsers excluye alumnos dados de baja del broadcast al grupo', async () => {
    const service = Object.create(CommunicationsService.prototype) as any;
    service.userRepository = { findOne: jest.fn().mockResolvedValue(null) };
    service.familyStudentRepository = { find: jest.fn().mockResolvedValue([]) };

    const users = await service.getGroupUsers({
      tutor: null,
      students: [
        { id: 's1', user: { id: 'u1', isActive: true } },
        { id: 's2', user: { id: 'u2', isActive: false } },
      ],
    });

    expect(users.map((u: any) => u.id)).toEqual(['u1']);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/communications/communications.service.active-students.spec.ts`
Expected: PASS tras el Step 9. Si `getGroupUsers` hace algo más con `familyStudentRepository` que añade usuarios adicionales al resultado (leer el resto del método más allá de la línea 1633 antes de dar el test por bueno), ajusta el mock de `familyStudentRepository.find` y la aserción para reflejarlo — el objetivo del test es solo comprobar que `s2`/`u2` no aparece, no fijar el conjunto completo si hay más lógica después.

- [ ] **Step 11: Ejecutar toda la suite de los 5 módulos tocados**

Run: `cd /opt/mw-panel/backend && npx jest src/modules/grades/grades.service src/modules/attendance/attendance.service src/modules/academic-records/services/report-generator.service src/modules/student-notes/services/shared-notes.service src/modules/communications/communications.service --silent=false`
Expected: todos los specs existentes (incluidos los nuevos) en PASS.

- [ ] **Step 12: Commit**

```bash
cd /opt/mw-panel
git add backend/src/modules/grades/grades.service.ts \
        backend/src/modules/grades/grades.service.active-students.spec.ts \
        backend/src/modules/attendance/attendance.service.ts \
        backend/src/modules/attendance/attendance.service.active-students.spec.ts \
        backend/src/modules/academic-records/services/report-generator.service.ts \
        backend/src/modules/academic-records/services/report-generator.service.active-students.spec.ts \
        backend/src/modules/student-notes/services/shared-notes.service.ts \
        backend/src/modules/student-notes/services/shared-notes.service.active-students.spec.ts \
        backend/src/modules/communications/communications.service.ts \
        backend/src/modules/communications/communications.service.active-students.spec.ts
git commit -m "$(cat <<'EOF'
fix: ocultar alumnos dados de baja en notas del centro, asistencia, expedientes, apuntes y mensajería

- grades: el resumen de notas del centro (admin) ya no infla
  studentCount/classAverage con alumnos de baja; los grupos
  legítimamente vacíos se siguen mostrando.
- attendance: las alertas de asistencia del admin ya no muestran
  nombre/matrícula de alumnos ya dados de baja.
- academic-records: el PDF de informe de clase ya no incluye alumnos
  de baja.
- student-notes: un alumno ya no ve como "compañero de clase" (ni
  puede compartir apuntes con) a alguien dado de baja.
- communications: refuerzo defensivo en el broadcast a "todo el
  grupo" — hoy enmascarado por un bug de relación no recargada
  distinto y no tocado aquí, pero el filtro debe existir para cuando
  ese otro bug se corrija.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```
