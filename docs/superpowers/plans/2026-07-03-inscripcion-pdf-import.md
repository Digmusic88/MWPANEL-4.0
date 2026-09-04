# Importador de inscripción PDF (Feature 1a) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En Secretaría, subir una inscripción PDF rellenada → extraer los campos (AcroForm) → previsualización editable → confirmar crea family+guardians+student+matrícula ESCUELA 'preinscrito'+datos médicos cifrados, atado al curso elegido.

**Architecture:** Nuevo módulo backend `inscription` (parser pdf-lib aislado + field-map puro + service preview/commit + controller) siguiendo el patrón dry-run→commit del importador Excel; frontend = nueva sección en App.tsx que reutiliza el patrón del componente `Importador` (subir+preview) con un formulario editable estilo `InscripcionDrawer`.

**Tech Stack:** NestJS + TypeORM (schema `secretaria`), `pdf-lib` (nuevo), pgcrypto (`pgp_sym_encrypt`), React/antd (App.tsx monolítico), jest (tests unit).

## Global Constraints

- **Repo propio de Secretaría:** commit+push a Digmusic88/MWPANEL-4.0 en CADA tarea. `git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria <cmd>`; remoto `origin`; rama `main` (`git ... branch --show-current`).
- **`pdf-lib` va en `dependencies`** (no devDependencies): el Dockerfile usa `npm install --omit=dev`.
- **Cifrado:** `pgp_sym_encrypt($texto, $key)` con `const CRYPTO_KEY = process.env.SECRETARIA_CRYPTO_KEY || ''` y guard `if (!CRYPTO_KEY) throw new BadRequestException('Falta SECRETARIA_CRYPTO_KEY')` (patrón de `sepa.controller.ts`).
- **Valores fijos:** servicio ESCUELA `id='f01c8615-e6f1-4c61-adc7-058f75bff6ed'`; estado matrícula `'preinscrito'`; cast enum tutor `$n::secretaria.guardian_relationship`.
- **`students.medical_notes_encrypted` / `photo_consent` / `exit_consent` NO están en la entidad `Student`** → escribirlos con SQL crudo (`m.query`), no vía `m.create/save`.
- **Roles:** `@UseGuards(SecretariaAuthGuard)` a nivel de controlador + `@Roles('secretaria_admin','direccion')` en los métodos. El módulo importa `StaffRole` (`../../common/staff-role.entity`) + `JwtModule.register({})`.
- **Sin tipos de express** (`@Res()`), por `npm install --omit=dev`.
- **Datos reales de un menor (Asier):** RGPD — NO volcar valores extraídos a ningún artefacto/log compartible; médico e IBAN cifrados; la prueba E2E está GATED tras la revisión final y la hace el controlador.
- **Deploy (GATED, lo hace el controlador):** build frontend (`npm run build` + `cp -r dist/* frontend-dist/`) + rebuild imagen `mw-secretaria-api` + recrear contenedor (`--env-file backend/.env`, red `mw-panel_mw-network`, `127.0.0.1:3010`, mount mocks db `:ro`, `--restart unless-stopped`) + verificar `https://secretaria.mundoworld.school` 200. NUNCA tocar Cambridge Mocks.
- **Cuerpo del commit termina EXACTAMENTE en:** `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`

---

### Task 1: Dependencia `pdf-lib` + parser de AcroForm

**Files:**
- Modify: `/opt/mw-secretaria/backend/package.json` (añadir `pdf-lib` a dependencies)
- Create: `/opt/mw-secretaria/backend/src/modules/inscription/inscription-pdf.parser.ts`
- Test: `/opt/mw-secretaria/backend/src/modules/inscription/inscription-pdf.parser.spec.ts`

**Interfaces:**
- Produces: `parseInscriptionPdf(buffer: Buffer): Promise<{ fields: Record<string,string>; group4: string | null }>` — lee los campos de texto (nombre→valor) y la opción seleccionada del radio `Group4`. Lanza `Error('PDF sin campos de formulario (¿escaneado? use la plantilla digital)')` si el formulario tiene 0 campos.

- [ ] **Step 1: Añadir `pdf-lib` a dependencies e instalar**

```bash
cd /opt/mw-secretaria/backend
npm install pdf-lib@^1.17.1 --save
grep -n '"pdf-lib"' package.json
```
Expected: `"pdf-lib": "^1.17.1"` aparece en `dependencies`.

- [ ] **Step 2: Escribir el test del parser (contra la plantilla vacía, sin datos personales)**

Crear `inscription-pdf.parser.spec.ts`:
```ts
import { readFileSync } from 'fs';
import { parseInscriptionPdf } from './inscription-pdf.parser';

const TEMPLATE = '/opt/docs/inscripciones/Plantilla-inscripcion.pdf';

describe('parseInscriptionPdf', () => {
  it('extrae los campos del formulario de la plantilla vacía', async () => {
    const { fields, group4 } = await parseInscriptionPdf(readFileSync(TEMPLATE));
    expect(Object.keys(fields).length).toBe(67);
    expect(fields).toHaveProperty('NOMBRERow1');
    expect(fields).toHaveProperty('ALERGIAS CONOCIDAS obligado certificado médicoRow1');
    // plantilla vacía → todos los valores en blanco
    expect(Object.values(fields).every((v) => v === '')).toBe(true);
    expect(group4).toBeNull();
  });

  it('lanza error si el PDF no tiene campos de formulario', async () => {
    // un PDF mínimo sin AcroForm
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save();
    await expect(parseInscriptionPdf(Buffer.from(bytes))).rejects.toThrow('sin campos de formulario');
  });
});
```

- [ ] **Step 3: Ejecutar el test (debe fallar: parser no existe)**

```bash
cd /opt/mw-secretaria/backend && npx jest inscription-pdf.parser --silent 2>&1 | tail -15
```
Expected: FAIL — "Cannot find module './inscription-pdf.parser'".

- [ ] **Step 4: Implementar el parser**

Crear `inscription-pdf.parser.ts`:
```ts
import { PDFDocument, PDFTextField, PDFRadioGroup } from 'pdf-lib';

export async function parseInscriptionPdf(
  buffer: Buffer,
): Promise<{ fields: Record<string, string>; group4: string | null }> {
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const form = doc.getForm();
  const all = form.getFields();
  if (all.length === 0) {
    throw new Error('PDF sin campos de formulario (¿escaneado? use la plantilla digital)');
  }
  const fields: Record<string, string> = {};
  let group4: string | null = null;
  for (const f of all) {
    const name = f.getName();
    if (f instanceof PDFTextField) {
      fields[name] = (f.getText() || '').trim();
    } else if (f instanceof PDFRadioGroup) {
      if (name === 'Group4') group4 = f.getSelected() || null;
    }
  }
  return { fields, group4 };
}
```

- [ ] **Step 5: Ejecutar el test (debe pasar)**

```bash
cd /opt/mw-secretaria/backend && npx jest inscription-pdf.parser --silent 2>&1 | tail -15
```
Expected: PASS (2 tests).

- [ ] **Step 6: Commit + push**

```bash
BR=$(git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria branch --show-current)
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria add backend/package.json backend/package-lock.json backend/src/modules/inscription/inscription-pdf.parser.ts backend/src/modules/inscription/inscription-pdf.parser.spec.ts
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria commit -m "$(cat <<'EOF'
feat(inscription): parser AcroForm con pdf-lib (feature 1a)

Extrae los 67 campos de texto + el radio Group4 de la inscripción PDF;
error si el PDF no tiene formulario. Test contra la plantilla vacía.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria push origin "$BR"
```

---

### Task 2: Field-map puro (67 campos → estructura de inscripción)

**Files:**
- Create: `/opt/mw-secretaria/backend/src/modules/inscription/inscription-field-map.ts`
- Test: `/opt/mw-secretaria/backend/src/modules/inscription/inscription-field-map.spec.ts`

**Interfaces:**
- Consumes: `{ fields: Record<string,string>; group4: string|null }` (Task 1).
- Produces:
```ts
export interface InscriptionGuardian { fullName: string; relationship: 'madre'|'padre'|'tutor'|'otro'; phone: string; email: string; isPrimary: boolean; }
export interface InscriptionBank { iban: string; holder: string; nif: string; bankName: string; }
export interface InscriptionPreview {
  student: { firstName: string; lastName: string; birthDate: string | null; address: string; city: string; notes: string; photoConsent: boolean | null; exitConsent: boolean | null; medicalText: string; };
  guardians: InscriptionGuardian[];
  family: { displayName: string; notes: string; };
  bank: InscriptionBank | null;
  warnings: string[];
}
export function mapFieldsToInscription(fields: Record<string,string>, group4: string|null): InscriptionPreview;
```

- [ ] **Step 1: Escribir el test del field-map (datos SINTÉTICOS, sin PII real)**

Crear `inscription-field-map.spec.ts`:
```ts
import { mapFieldsToInscription } from './inscription-field-map';

const base = (): Record<string,string> => ({
  'NOMBRERow1': 'TestNombre',
  'PRIMER APELLIDORow1': 'ApellidoUno',
  'SEGUNDO APELLIDORow1': 'ApellidoDos',
  'DÍALUGAR Y FECHA DE NACIMIENTO': '5',
  'MESLUGAR Y FECHA DE NACIMIENTO': '3',
  'AÑOLUGAR Y FECHA DE NACIMIENTO': '2018',
  'CALLEDIRECCIÓN DE RESIDENCIA HABITUAL': 'Calle Falsa',
  'NDIRECCIÓN DE RESIDENCIA HABITUAL': '10',
  'ALERGIAS CONOCIDAS obligado certificado médicoRow1': 'Ninguna',
  'NOMBRERow1_2': 'Maria', 'PRIMER APELLIDORow1_2': 'Gomez', 'TELÉFONORow1': '600111222', 'EMAILRow1': 'm@x.com',
  'NOMBRERow1_3': 'Juan', 'PRIMER APELLIDORow1_3': 'Perez', 'TELÉFONORow1_2': '600333444',
});

describe('mapFieldsToInscription', () => {
  it('mapea alumno, fecha, dirección y salud', () => {
    const r = mapFieldsToInscription(base(), 'Opción1');
    expect(r.student.firstName).toBe('TestNombre');
    expect(r.student.lastName).toBe('ApellidoUno ApellidoDos');
    expect(r.student.birthDate).toBe('2018-03-05');
    expect(r.student.address).toBe('Calle Falsa 10');
    expect(r.student.medicalText).toContain('Ninguna');
    // el consentimiento NO se infiere del radio (indistinguible): siempre null
    expect(r.student.photoConsent).toBeNull();
    expect(r.student.exitConsent).toBeNull();
  });
  it('infiere madre/padre por nombre y omite contactos vacíos', () => {
    const r = mapFieldsToInscription(base(), null);
    expect(r.guardians.length).toBe(2);
    expect(r.guardians[0]).toMatchObject({ fullName: 'Maria Gomez', relationship: 'madre', isPrimary: true });
    expect(r.guardians[1]).toMatchObject({ fullName: 'Juan Perez', relationship: 'padre' });
  });
  it('no crea banco si el IBAN está vacío', () => {
    expect(mapFieldsToInscription(base(), null).bank).toBeNull();
  });
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar)**

```bash
cd /opt/mw-secretaria/backend && npx jest inscription-field-map --silent 2>&1 | tail -15
```
Expected: FAIL — módulo no encontrado.

- [ ] **Step 3: Implementar el field-map**

Crear `inscription-field-map.ts`:
```ts
import { guessGender, genderToRelationship } from '../import/gender';

export interface InscriptionGuardian { fullName: string; relationship: 'madre'|'padre'|'tutor'|'otro'; phone: string; email: string; isPrimary: boolean; }
export interface InscriptionBank { iban: string; holder: string; nif: string; bankName: string; }
export interface InscriptionPreview {
  student: { firstName: string; lastName: string; birthDate: string | null; address: string; city: string; notes: string; photoConsent: boolean | null; exitConsent: boolean | null; medicalText: string; };
  guardians: InscriptionGuardian[];
  family: { displayName: string; notes: string; };
  bank: InscriptionBank | null;
  warnings: string[];
}

const g = (f: Record<string,string>, k: string) => (f[k] || '').trim();
const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(' ');

function composeBirthDate(f: Record<string,string>): string | null {
  const d = g(f, 'DÍALUGAR Y FECHA DE NACIMIENTO');
  const m = g(f, 'MESLUGAR Y FECHA DE NACIMIENTO');
  const y = g(f, 'AÑOLUGAR Y FECHA DE NACIMIENTO');
  if (!d || !m || !y) return null;
  const dd = String(parseInt(d, 10)).padStart(2, '0');
  const mm = String(parseInt(m, 10)).padStart(2, '0');
  if (isNaN(+dd) || isNaN(+mm) || y.length !== 4) return null;
  return `${y}-${mm}-${dd}`;
}

function relationshipFor(fullName: string): 'madre'|'padre'|'tutor' {
  return genderToRelationship(guessGender(fullName)) ?? 'tutor';
}

export function mapFieldsToInscription(f: Record<string,string>, group4: string|null): InscriptionPreview {
  const warnings: string[] = [];

  const firstName = g(f, 'NOMBRERow1');
  const lastName = join(g(f, 'PRIMER APELLIDORow1'), g(f, 'SEGUNDO APELLIDORow1'));
  const birthDate = composeBirthDate(f);
  if (!firstName || !lastName) warnings.push('Falta nombre o apellidos del alumno');
  if (!birthDate) warnings.push('Falta o es inválida la fecha de nacimiento');

  const address = join(g(f, 'CALLEDIRECCIÓN DE RESIDENCIA HABITUAL'), g(f, 'NDIRECCIÓN DE RESIDENCIA HABITUAL'));

  const medicalParts: string[] = [];
  const addMed = (label: string, key: string) => { const v = g(f, key); if (v) medicalParts.push(`${label}: ${v}`); };
  addMed('Dificultades de aprendizaje', 'DIFICULTADES DE APRENDIZAJE DIAGNOSTICADASRow1');
  addMed('Pediatra', 'PEDIATRARow1');
  addMed('Alergias', 'ALERGIAS CONOCIDAS obligado certificado médicoRow1');
  addMed('Tratamiento reacción', 'TRATAMIENTO en caso de reacciónRow1');
  addMed('Intolerancias', 'INTOLERANCIAS ALIMENTICIAS certificado médicoRow1');
  addMed('Tratamiento reacción 2', 'TRATAMIENTO en caso de reacciónRow1_2');
  addMed('Contacto emergencia', 'CONTACTO EN CASO DE EMERGENCIARow1');
  addMed('Tel. emergencia', 'TELÉFONORow1_4');
  addMed('Centro médico', 'CENTRO MEDICORow1');
  addMed('Tel. centro médico', 'NUMEROTELEFONORow1_2');
  const medicalText = medicalParts.join('\n');

  // Notas blandas del alumno
  const softStudent: string[] = [];
  const addSoft = (label: string, key: string) => { const v = g(f, key); if (v) softStudent.push(`${label}: ${v}`); };
  addSoft('Lugar de nacimiento', 'CIUDADLUGAR Y FECHA DE NACIMIENTO');
  addSoft('Email alumno', 'EMAIL DEL ALUMNOADIRECCIÓN DE RESIDENCIA HABITUAL');
  addSoft('Tel. alumno', 'TELÉFONODIRECCIÓN DE RESIDENCIA HABITUAL');
  addSoft('Asignatura favorita', 'ASIGNATURA FAVORITARow1');
  addSoft('Asignatura menos favorita', 'ASIGNATURA QUE LE GUSTA MENOSRow1');
  addSoft('Deporte', 'DEPORTERow1');
  addSoft('Música/Danza', 'MÚSICADANZARow1');
  addSoft('Otros', 'OTROSRow1');

  // Consentimientos: el radio Group4 de la plantilla viene pre-marcado 'Opción1'
  // INCLUSO en blanco → "sin responder" y "Opción1 elegido" son INDISTINGUIBLES
  // (verificado contra la plantilla real en Task 1). Por tanto NO se infiere el
  // consentimiento del PDF; lo fija el personal en la preview editable (Switches).
  void group4;
  const photoConsent: boolean | null = null;
  const exitConsent: boolean | null = null;
  warnings.push('Confirma manualmente los consentimientos de imagen y salidas (el PDF no los distingue con fiabilidad)');

  // Tutores
  const guardians: InscriptionGuardian[] = [];
  const gName1 = join(g(f, 'NOMBRERow1_2'), g(f, 'PRIMER APELLIDORow1_2'), g(f, 'SEGUNDO APELLIDORow1_2'));
  if (gName1) guardians.push({ fullName: gName1, relationship: relationshipFor(gName1), phone: g(f, 'TELÉFONORow1'), email: g(f, 'EMAILRow1'), isPrimary: true });
  const gName2 = join(g(f, 'NOMBRERow1_3'), g(f, 'PRIMER APELLIDORow1_3'), g(f, 'SEGUNDO APELLIDORow1_3'));
  if (gName2) guardians.push({ fullName: gName2, relationship: relationshipFor(gName2), phone: g(f, 'TELÉFONORow1_2'), email: g(f, 'EMAILRow1_2'), isPrimary: false });
  const gName3 = join(g(f, 'NOMBRERow1_4'), g(f, 'PRIMER APELLIDORow1_4'), g(f, 'SEGUNDO APELLIDORow1_4'));
  if (gName3) {
    const rel = g(f, 'RELACIÓN CON EL ALUMNORow1').toLowerCase();
    const relEnum: 'madre'|'padre'|'tutor'|'otro' = ['madre','padre','tutor'].includes(rel) ? (rel as any) : 'otro';
    guardians.push({ fullName: gName3, relationship: relEnum, phone: g(f, 'TELÉFONORow1_3'), email: g(f, 'EMAILRow1_3'), isPrimary: false });
  }
  if (guardians.length === 0) warnings.push('No se detectó ningún tutor/contacto');

  // Familia (profesión de tutores + hermanos en notas)
  const famNotes: string[] = [];
  const prof1 = g(f, 'PROFESIÓNRow1'); if (prof1) famNotes.push(`Profesión ${gName1 || 'contacto 1'}: ${prof1}`);
  const prof2 = g(f, 'PROFESIÓNRow1_2'); if (prof2) famNotes.push(`Profesión ${gName2 || 'contacto 2'}: ${prof2}`);
  const hermanos = g(f, 'HERMANOSAS en el caso de que los hubieraRow1'); if (hermanos) famNotes.push(`Hermanos/as: ${hermanos}`);

  // Banco: componer IBAN de ES + Cuenta bancaria 2..6; solo si hay algo
  const ibanParts = ['ES', 'Cuenta bancaria 2', 'Cuenta bancaria 3', 'Cuenta bancaria 4', 'Cuenta bancaria 5', 'Cuenta bancaria 6'].map((k) => g(f, k)).filter(Boolean);
  let bank: InscriptionBank | null = null;
  if (ibanParts.length > 0) {
    bank = {
      iban: ibanParts.join('').replace(/\s+/g, '').toUpperCase(),
      holder: g(f, 'TITULAR DE LA CUENTARow1'),
      nif: g(f, 'NIFNIERow1'),
      bankName: g(f, 'ENTIDAD BANCARIARow1'),
    };
  }

  return {
    student: { firstName, lastName, birthDate, address, city: '', notes: softStudent.join('\n'), photoConsent, exitConsent, medicalText },
    guardians,
    family: { displayName: lastName || firstName || 'Familia', notes: famNotes.join('\n') },
    bank,
    warnings,
  };
}
```

- [ ] **Step 4: Ejecutar el test (debe pasar)**

```bash
cd /opt/mw-secretaria/backend && npx jest inscription-field-map --silent 2>&1 | tail -15
```
Expected: PASS (3 tests).

- [ ] **Step 5: Commit + push**

```bash
BR=$(git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria branch --show-current)
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria add backend/src/modules/inscription/inscription-field-map.ts backend/src/modules/inscription/inscription-field-map.spec.ts
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria commit -m "$(cat <<'EOF'
feat(inscription): field-map puro 67 campos → estructura de inscripción

Alumno/tutores(guessGender)/salud/consentimientos(Group4)/banca/notas.
Compone fecha e IBAN, omite contactos y banco vacíos. Tests unit.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria push origin "$BR"
```

---

### Task 3: Service `preview` + controller + módulo registrado

**Files:**
- Create: `/opt/mw-secretaria/backend/src/modules/inscription/inscription.service.ts`
- Create: `/opt/mw-secretaria/backend/src/modules/inscription/inscription.controller.ts`
- Create: `/opt/mw-secretaria/backend/src/modules/inscription/inscription.module.ts`
- Modify: `/opt/mw-secretaria/backend/src/app.module.ts` (importar y registrar `InscriptionModule`)

**Interfaces:**
- Consumes: `parseInscriptionPdf` (T1), `mapFieldsToInscription` + `InscriptionPreview` (T2).
- Produces: `InscriptionService.preview(buffer): Promise<InscriptionPreview & { duplicateCandidateId: string | null }>`; endpoint `POST /api/secretaria/inscription/preview`.

- [ ] **Step 1: Implementar el service (solo `preview` en esta tarea)**

Crear `inscription.service.ts`:
```ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { parseInscriptionPdf } from './inscription-pdf.parser';
import { mapFieldsToInscription, InscriptionPreview } from './inscription-field-map';

export type InscriptionPreviewResult = InscriptionPreview & { duplicateCandidateId: string | null };

@Injectable()
export class InscriptionService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async preview(buffer: Buffer): Promise<InscriptionPreviewResult> {
    const { fields, group4 } = await parseInscriptionPdf(buffer);
    const mapped = mapFieldsToInscription(fields, group4);
    let duplicateCandidateId: string | null = null;
    if (mapped.student.firstName && mapped.student.lastName && mapped.student.birthDate) {
      const rows = await this.ds.query(
        `SELECT id FROM secretaria.students WHERE lower(first_name)=lower($1) AND lower(last_name)=lower($2) AND birth_date=$3::date LIMIT 1`,
        [mapped.student.firstName, mapped.student.lastName, mapped.student.birthDate],
      );
      if (rows.length) { duplicateCandidateId = rows[0].id; mapped.warnings.push('Ya existe un alumno con ese nombre y fecha de nacimiento'); }
    }
    return { ...mapped, duplicateCandidateId };
  }
}
```

- [ ] **Step 2: Implementar el controller (solo `preview`)**

Crear `inscription.controller.ts`:
```ts
import { Controller, Post, UseGuards, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';
import { InscriptionService } from './inscription.service';

@Controller('secretaria/inscription')
@UseGuards(SecretariaAuthGuard)
export class InscriptionController {
  constructor(private readonly svc: InscriptionService) {}

  @Post('preview')
  @Roles('secretaria_admin', 'direccion')
  @UseInterceptors(FileInterceptor('file'))
  async preview(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('Sube el PDF de inscripción');
    try {
      return await this.svc.preview(file.buffer);
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'No se pudo leer el PDF');
    }
  }
}
```

- [ ] **Step 3: Crear el módulo**

Crear `inscription.module.ts`:
```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { StaffRole } from '../../common/staff-role.entity';
import { InscriptionController } from './inscription.controller';
import { InscriptionService } from './inscription.service';

@Module({
  imports: [TypeOrmModule.forFeature([StaffRole]), JwtModule.register({})],
  controllers: [InscriptionController],
  providers: [InscriptionService],
})
export class InscriptionModule {}
```

- [ ] **Step 4: Registrar en `app.module.ts`**

En `/opt/mw-secretaria/backend/src/app.module.ts`: añadir el import arriba con los demás módulos:
```ts
import { InscriptionModule } from './modules/inscription/inscription.module';
```
y añadir `InscriptionModule` al array `imports` del `@Module` (junto a los otros feature modules, p.ej. tras `ImportModule`).

- [ ] **Step 5: Compilar el backend (verifica DI/typing)**

```bash
cd /opt/mw-secretaria/backend && npm run build 2>&1 | tail -15
```
Expected: build OK (exit 0), sin errores TS.

- [ ] **Step 6: Commit + push**

```bash
BR=$(git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria branch --show-current)
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria add backend/src/modules/inscription/inscription.service.ts backend/src/modules/inscription/inscription.controller.ts backend/src/modules/inscription/inscription.module.ts backend/src/app.module.ts
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria commit -m "$(cat <<'EOF'
feat(inscription): endpoint POST /inscription/preview (dry-run)

Parser+field-map+detección de duplicado por nombre+fecha; módulo
registrado. Roles secretaria_admin/direccion. Sin escritura.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria push origin "$BR"
```

---

### Task 4: Service `commit` + endpoint (transacción de alta)

**Files:**
- Modify: `/opt/mw-secretaria/backend/src/modules/inscription/inscription.service.ts` (añadir `commit`)
- Modify: `/opt/mw-secretaria/backend/src/modules/inscription/inscription.controller.ts` (añadir `POST /commit`)

**Interfaces:**
- Consumes: `InscriptionPreview` (T2) como payload revisado.
- Produces: `InscriptionService.commit(payload, academicYearId, confirmedDuplicateId?): Promise<{ studentId: string; created: boolean }>`; endpoint `POST /api/secretaria/inscription/commit`.

- [ ] **Step 1: Añadir `commit` al service**

En `inscription.service.ts` añadir (dentro de la clase) las constantes y el método. Al principio del fichero añadir `import { BadRequestException } from '@nestjs/common';` y `import { InscriptionPreview } from './inscription-field-map';` (ya importado el tipo; asegurar). Constantes a nivel de módulo:
```ts
const ESCUELA_SERVICE_ID = 'f01c8615-e6f1-4c61-adc7-058f75bff6ed';
const CRYPTO_KEY = process.env.SECRETARIA_CRYPTO_KEY || '';
```
Método:
```ts
async commit(
  payload: InscriptionPreview,
  academicYearId: string,
  confirmedDuplicateId?: string | null,
): Promise<{ studentId: string; created: boolean }> {
  if (!academicYearId) throw new BadRequestException('Falta el curso académico');
  if (confirmedDuplicateId) return { studentId: confirmedDuplicateId, created: false };
  const s = payload.student;
  if (!s.firstName || !s.lastName) throw new BadRequestException('Faltan nombre/apellidos del alumno');
  if (payload.student.medicalText && !CRYPTO_KEY) throw new BadRequestException('Falta SECRETARIA_CRYPTO_KEY en el servidor');

  return this.ds.transaction(async (m) => {
    // 1) Familia
    const famRows = await m.query(
      `INSERT INTO secretaria.families(display_name, notes) VALUES ($1,$2) RETURNING id`,
      [payload.family.displayName, payload.family.notes || null],
    );
    const familyId = famRows[0].id;

    // 2) Tutores
    for (const guard of payload.guardians) {
      await m.query(
        `INSERT INTO secretaria.guardians(family_id, full_name, relationship, phone, email, is_primary_contact)
         VALUES ($1,$2,$3::secretaria.guardian_relationship,$4,$5,$6)`,
        [familyId, guard.fullName, guard.relationship, guard.phone || null, guard.email || null, guard.isPrimary],
      );
    }

    // 3) Alumno (columnas de la entidad por SQL crudo para incluir médico/consentimientos)
    const stuRows = await m.query(
      `INSERT INTO secretaria.students(family_id, first_name, last_name, birth_date, address, city, notes,
         medical_notes_encrypted, photo_consent, exit_consent, is_active)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,
         CASE WHEN $8 <> '' THEN pgp_sym_encrypt($8,$9) ELSE NULL END,
         COALESCE($10, false), COALESCE($11, false), true)
       RETURNING id`,
      [familyId, s.firstName, s.lastName, s.birthDate, s.address || null, s.city || null, s.notes || null,
       s.medicalText || '', CRYPTO_KEY, s.photoConsent, s.exitConsent],
    );
    const studentId = stuRows[0].id;

    // 4) Matrícula ESCUELA 'preinscrito'
    await m.query(
      `INSERT INTO secretaria.enrollments(student_id, academic_year_id, service_id, status)
       VALUES ($1,$2,$3,'preinscrito')`,
      [studentId, academicYearId, ESCUELA_SERVICE_ID],
    );

    // 5) Banco (solo si viene IBAN)
    if (payload.bank && payload.bank.iban) {
      const iban = payload.bank.iban.replace(/\s+/g, '').toUpperCase();
      const last4 = iban.slice(-4);
      await m.query(
        `INSERT INTO secretaria.bank_accounts(family_id, iban_encrypted, iban_last4, holder_name, is_active)
         VALUES ($1, pgp_sym_encrypt($2,$3), $4, $5, true)`,
        [familyId, iban, CRYPTO_KEY, last4, payload.bank.holder || null],
      );
    }

    return { studentId, created: true };
  });
}
```

- [ ] **Step 2: Añadir el endpoint `POST /commit` al controller**

En `inscription.controller.ts` añadir el import `Body` a `@nestjs/common` y el método:
```ts
@Post('commit')
@Roles('secretaria_admin', 'direccion')
async commit(@Body() body: { payload: any; academicYearId: string; confirmedDuplicateId?: string | null }) {
  if (!body?.payload) throw new BadRequestException('Falta el payload de inscripción');
  return this.svc.commit(body.payload, body.academicYearId, body.confirmedDuplicateId);
}
```

- [ ] **Step 3: Compilar el backend**

```bash
cd /opt/mw-secretaria/backend && npm run build 2>&1 | tail -15
```
Expected: build OK (exit 0).

- [ ] **Step 4: Commit + push**

```bash
BR=$(git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria branch --show-current)
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria add backend/src/modules/inscription/inscription.service.ts backend/src/modules/inscription/inscription.controller.ts
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria commit -m "$(cat <<'EOF'
feat(inscription): endpoint POST /inscription/commit (transacción de alta)

Crea family+guardians+student(+médico cifrado/consentimientos)+matrícula
ESCUELA 'preinscrito'+banco si viene. Idempotente si duplicado confirmado.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria push origin "$BR"
```

---

### Task 5: Frontend — sección "Importar inscripción PDF" con preview editable

**Files:**
- Modify: `/opt/mw-secretaria/frontend/src/App.tsx` (nueva sección de menú + componente `InscripcionPdf`)

**Interfaces:**
- Consumes: `POST /inscription/preview` (T3), `POST /inscription/commit` (T4), `GET /catalog/years` (existente, para el selector de curso).
- Produces: vista `inscripcion-pdf` en el menú.

- [ ] **Step 1: Añadir el componente `InscripcionPdf` en App.tsx**

Añadir un componente función (junto a `Importador`, ~App.tsx:4235) que reutiliza el patrón de subida+preview. Usa `import { api } from './api'` (ya importado). Estructura:
```tsx
function InscripcionPdf() {
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [years, setYears] = React.useState<any[]>([]);
  const [yearId, setYearId] = React.useState<string | undefined>();
  const [form] = Form.useForm();

  React.useEffect(() => { api.get('/catalog/years').then((r) => {
    setYears(r.data);
    const active = r.data.find((y: any) => y.isActive); if (active) setYearId(active.id);
  }); }, []);

  const doPreview = async () => {
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api.post('/inscription/preview', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview(r.data);
      form.setFieldsValue(r.data); // rellena el formulario editable
    } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo leer el PDF'); }
    finally { setLoading(false); }
  };

  const doCommit = async () => {
    const edited = form.getFieldsValue(true);
    if (!yearId) { message.warning('Elige el curso académico'); return; }
    setLoading(true);
    try {
      const r = await api.post('/inscription/commit', { payload: edited, academicYearId: yearId, confirmedDuplicateId: null });
      message.success(r.data.created ? 'Alumno preinscrito creado' : 'Vinculado a alumno existente');
      setPreview(null); setFile(null); form.resetFields();
    } catch (e: any) { message.error(e?.response?.data?.message || 'No se pudo crear el alta'); }
    finally { setLoading(false); }
  };

  return (
    <div>
      <Alert type="info" showIcon style={{ marginBottom: 12 }}
        message="Sube la inscripción PDF rellenada; revisa y corrige los datos extraídos antes de confirmar. El alta queda como 'preinscrito' en ESCUELA." />
      <Space direction="vertical" style={{ width: '100%' }}>
        <input type="file" accept=".pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <Button type="primary" loading={loading} disabled={!file} onClick={doPreview}>Previsualizar</Button>
      </Space>
      {preview && (
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          {preview.warnings?.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message={<ul style={{ margin: 0 }}>{preview.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul>} />}
          <Divider orientation="left">Alumno</Divider>
          <Form.Item name={['student','firstName']} label="Nombre"><Input /></Form.Item>
          <Form.Item name={['student','lastName']} label="Apellidos"><Input /></Form.Item>
          <Form.Item name={['student','birthDate']} label="Fecha nacimiento (YYYY-MM-DD)"><Input /></Form.Item>
          <Form.Item name={['student','address']} label="Dirección"><Input /></Form.Item>
          <Form.Item name={['student','medicalText']} label="Datos médicos (se cifran)"><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name={['student','photoConsent']} label="Autoriza uso de imagen" valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name={['student','exitConsent']} label="Autoriza salidas" valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name={['student','notes']} label="Notas"><Input.TextArea rows={2} /></Form.Item>
          <Divider orientation="left">Tutores</Divider>
          <Form.List name="guardians">
            {(fields) => fields.map((fld) => (
              <Space key={fld.key} wrap>
                <Form.Item name={[fld.name,'fullName']} label="Nombre"><Input /></Form.Item>
                <Form.Item name={[fld.name,'relationship']} label="Relación"><Select style={{ width: 120 }} options={[{value:'madre'},{value:'padre'},{value:'tutor'},{value:'otro'}]} /></Form.Item>
                <Form.Item name={[fld.name,'phone']} label="Teléfono"><Input /></Form.Item>
                <Form.Item name={[fld.name,'email']} label="Email"><Input /></Form.Item>
              </Space>
            ))}
          </Form.List>
          <Divider orientation="left">Inscripción</Divider>
          <Form.Item label="Curso académico">
            <Select value={yearId} onChange={setYearId} style={{ width: 220 }}
              options={years.map((y) => ({ value: y.id, label: y.label + (y.isActive ? ' (activo)' : '') }))} />
          </Form.Item>
          <Popconfirm title="¿Crear el alta como preinscrito?" onConfirm={doCommit}>
            <Button type="primary" loading={loading}>Confirmar alta</Button>
          </Popconfirm>
        </Form>
      )}
    </div>
  );
}
```
(Usa componentes antd ya importados en App.tsx: `Form, Input, Select, Switch, Button, Alert, Divider, Space, Popconfirm, message`. Si `Switch` o `Popconfirm` no estuvieran importados, añadirlos al import de 'antd' del principio del fichero.)

- [ ] **Step 2: Registrar la vista en el menú y el switch**

En `App()`:
- En `LABELS` (~5906) añadir: `'inscripcion-pdf': { icon: <FileAddOutlined />, label: 'Importar inscripción PDF' },` (usa un icono ya importado de `@ant-design/icons`; si `FileAddOutlined` no está importado, usar `UploadOutlined` u otro ya presente).
- En `GROUPS` (~5935) añadir `'inscripcion-pdf'` al `children` del mismo grupo donde está `'importar'` (importación/administración).
- Si el menú filtra por rol, asegurar que `'inscripcion-pdf'` quede en `allowedKeys` para admin/dirección (mismo criterio que `'importar'`).
- En el `<Content>` (~6010-6042), junto a `{safeView === 'importar' && <Importador />}`, añadir: `{safeView === 'inscripcion-pdf' && <InscripcionPdf />}`.

- [ ] **Step 3: Build del frontend (verifica que compila)**

```bash
cd /opt/mw-secretaria/frontend && npm run build 2>&1 | tail -12
```
Expected: build OK (exit 0), sin errores TS/vite.

- [ ] **Step 4: Commit + push**

```bash
BR=$(git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria branch --show-current)
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria add frontend/src/App.tsx
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria commit -m "$(cat <<'EOF'
feat(inscription): sección frontend "Importar inscripción PDF"

Subir PDF → preview editable (alumno/tutores/salud/consentimientos) +
selector de curso → confirmar alta preinscrito. Reutiliza el patrón de Importador.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
git --git-dir=/root/secretaria-repo.git --work-tree=/opt/mw-secretaria push origin "$BR"
```

---

## Deployment + prueba E2E con el PDF real de Asier (GATED — lo hace el controlador tras la revisión final)

1. **Deploy frontend:** `cd /opt/mw-secretaria/frontend && npm run build && cp -r dist/* /opt/mw-secretaria/frontend-dist/`.
2. **Rebuild API:** `docker build -t mw-secretaria-api:latest /opt/mw-secretaria/backend && docker rm -f mw-secretaria-api && docker run -d --name mw-secretaria-api --network mw-panel_mw-network -p 127.0.0.1:3010:3010 --env-file /opt/mw-secretaria/backend/.env -v /opt/mw-panel/cambridge-mocks-data/data/database.db:/mocks/database.db:ro --restart unless-stopped mw-secretaria-api:latest`.
3. **Verificar:** `curl -s -o /dev/null -w "%{http_code}" https://secretaria.mundoworld.school/` = 200; `curl -s -o /dev/null -w "%{http_code}" https://mocks.mundoworld.school/` = 200 (Cambridge Mocks intacto).
4. **E2E con Asier (datos reales — NO volcar valores a logs/artefactos):** con un token válido de `secretaria_admin`, `POST /api/secretaria/inscription/preview` con `/opt/docs/inscripciones/inscripcion-asier-jose` → inspeccionar el JSON SOLO lo necesario para validar el mapeo (nombre, nº de tutores, que la fecha compone, consentimiento) sin pegarlo entero. Si el mapeo es correcto → `POST /commit` con `academicYearId` del curso indicado por Diego → verificar que se creó el alumno **preinscrito** en ESCUELA (`SELECT status FROM secretaria.enrollments WHERE student_id=...`). Si algo del mapeo falla, corregir el field-map y repetir. Confirmar con Diego el curso antes del commit real.

## Notas de ejecución

- **Base commit (Secretaría, main):** el controlador lo registra antes de la Task 1 para los review-packages.
- **Riesgo concentrado en Task 4** (transacción + cifrado + columnas fuera de la entidad): el build + el E2E con Asier lo validan.
- **jest** ya está configurado (existe `import/gender.spec.ts`); usar `npx jest <patrón>`.
