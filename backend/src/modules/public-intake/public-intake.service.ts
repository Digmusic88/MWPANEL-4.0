import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { normalizeStudentDocumentNumber } from '../students/student-document-number';

/** Id fijo del servicio ESCUELA (Escuela Alternativa) — igual que inscription.service.ts */
const ESCUELA_SERVICE_ID = 'f01c8615-e6f1-4c61-adc7-058f75bff6ed';
const CRYPTO_KEY = process.env.SECRETARIA_CRYPTO_KEY || '';
/** Carpeta donde se guardan los ficheros subidos por la web pública. Debe ser un
 *  volumen persistente montado en el contenedor (ver report/deploy). */
const UPLOAD_DIR =
  process.env.PREINSCRIPCION_UPLOAD_DIR || '/app/uploads/preinscripciones';

/** Mapa servicio web → service_code de secretaria.services */
const SERVICE_CODE_BY_WEB: Record<string, string> = {
  escuela: 'ESCUELA',
  ingles: 'INGLES',
  danza: 'DANZA',
  apoyo: 'APOYO',
};
const ALLOWED_SERVICIOS = Object.keys(SERVICE_CODE_BY_WEB);

type Persona = {
  nombre?: string;
  apellidos?: string;
  dni?: string;
  profesion?: string;
  telefono?: string;
  email?: string;
  relacion?: string;
};

type Direccion = { calle?: string; numero?: string; puerta?: string };
type Banco = { titular?: string; nif?: string; entidad?: string; iban?: string };

type Gustos = {
  asignaturaFavorita?: string;
  asignaturaMenos?: string;
  deporte?: string;
  musicaDanza?: string;
  otros?: string;
};

type Medico = {
  centroMedico?: string;
  pediatra?: string;
  telefonoPediatra?: string;
  alergias?: string;
  alergiasTratamiento?: string;
  intolerancias?: string;
  intoleranciasTratamiento?: string;
  contactoEmergencia?: string;
  telefonoEmergencia?: string;
  consentimientoUrgencia?: boolean;
};

type Ingles = {
  estudiadoAntes?: boolean;
  academiaPrevia?: string;
  nivelPrevio?: string;
  colegioActual?: string;
  cursoActual?: string;
  relacionPreviaIngles?: string;
  nivelMcer?: string;
};

type Danza = {
  danzaAntes?: boolean;
  academiaDanzaPrevia?: string;
  estilos?: string[];
};

type Apoyo = {
  colegioActual?: string;
  etapa?: string;
  cursoActual?: string;
  asignaturasApoyo?: string;
};

type Alumno = {
  nombre?: string;
  apellidos?: string;
  dniNiePasaporte?: string;
  ciudadNacimiento?: string;
  fechaNacimiento?: string; // YYYY-MM-DD
  telefono?: string;
  email?: string;
};

type Hijo = {
  alumno?: Alumno;
  servicios?: string[];
  gustos?: Gustos;
  dificultadesAprendizaje?: string;
  medico?: Medico;
  autorizaciones?: { imagen?: boolean; salidas?: boolean };
  ingles?: Ingles;
  danza?: Danza;
  apoyo?: Apoyo;
};

type Familia = {
  padre?: Persona;
  madre?: Persona;
  personaAutorizada?: Persona;
  direccion?: Direccion;
  banco?: Banco;
  hermanosInscritos?: string;
};

export interface PreinscripcionPayload {
  familia?: Familia;
  hijos?: Hijo[];
  firma?: { tipo?: string };
  webRef?: number | string;
}

/** Ficheros de UN hijo, ya agrupados por el controller a partir de los campos
 *  indexados `foto_<i>`/`tarjetaSanitaria_<i>`/`dni_<i>` (memoryStorage → .buffer). */
export interface HijoFiles {
  foto?: any;
  tarjetaSanitaria?: any;
  dni?: any;
}

/** Ficheros recibidos por AnyFilesInterceptor, ya agrupados por hijo (mismo
 *  índice que `payload.hijos`) + el PDF de inscripción (sin índice, va al
 *  primer hijo). */
export interface IntakeFiles {
  byHijo: HijoFiles[];
  pdf?: any;
}

export interface PreinscripcionStudentResult {
  studentId: string;
  enrollmentIds: string[];
}

export interface PreinscripcionResult {
  ok: true;
  familyId: string;
  /** Solicitud persistida para el centro de notificaciones de Secretaría. */
  submissionId?: string;
  /** studentId del primer hijo — mantiene compatible el handoff de la web (json.studentId). */
  studentId: string;
  /** enrollmentIds de TODOS los hijos, aplanados. */
  enrollmentIds: string[];
  students: PreinscripcionStudentResult[];
}

const s = (v: any): string => (v == null ? '' : String(v)).trim();
const join = (...parts: any[]) => parts.map((p) => s(p)).filter(Boolean).join(' ');

@Injectable()
export class PublicIntakeService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private composeMedical(hijo: Hijo): string {
    const m = hijo.medico || {};
    const parts: string[] = [];
    const add = (label: string, v: any) => {
      const val = s(v);
      if (val) parts.push(`${label}: ${val}`);
    };
    add('Centro médico', m.centroMedico);
    add('Pediatra', m.pediatra);
    add('Tel. pediatra', m.telefonoPediatra);
    add('Alergias', m.alergias);
    add('Tratamiento alergias', m.alergiasTratamiento);
    add('Intolerancias', m.intolerancias);
    add('Tratamiento intolerancias', m.intoleranciasTratamiento);
    add('Contacto emergencia', m.contactoEmergencia);
    add('Tel. emergencia', m.telefonoEmergencia);
    if (typeof m.consentimientoUrgencia === 'boolean') {
      add('Consentimiento actuación urgente', m.consentimientoUrgencia ? 'Sí' : 'No');
    }
    return parts.join('\n');
  }

  private composeInterests(hijo: Hijo): string {
    const g = hijo.gustos || {};
    const parts: string[] = [];
    const add = (label: string, v: any) => {
      const val = s(v);
      if (val) parts.push(`${label}: ${val}`);
    };
    add('Asignatura favorita', g.asignaturaFavorita);
    add('Asignatura que le gusta menos', g.asignaturaMenos);
    add('Deporte', g.deporte);
    add('Música/Danza', g.musicaDanza);
    add('Otros', g.otros);
    add('Dificultades de aprendizaje', hijo.dificultadesAprendizaje);
    return parts.join('\n');
  }

  /** Texto legible por programa, guardado en `enrollments.notes` de esa matrícula.
   *  Escuela no tiene preguntas propias → null (sin notas). */
  private composeProgramNotes(web: string, hijo: Hijo): string | null {
    const parts: string[] = [];
    const add = (label: string, v: any) => {
      const val = s(v);
      if (val) parts.push(`${label}: ${val}`);
    };
    if (web === 'ingles') {
      const i = hijo.ingles || {};
      add('Nivel MCER', i.nivelMcer);
      add('Colegio actual', i.colegioActual);
      add('Curso', i.cursoActual);
      add('Academia previa', i.academiaPrevia);
      add('Nivel previo', i.nivelPrevio);
      add('Relación previa', i.relacionPreviaIngles);
      return parts.length ? parts.join(' · ') : null;
    }
    if (web === 'danza') {
      const d = hijo.danza || {};
      const estilos = Array.isArray(d.estilos)
        ? d.estilos.map((x) => s(x)).filter(Boolean).join(', ')
        : '';
      if (estilos) parts.push(`Estilos: ${estilos}`);
      add('Academia previa', d.academiaDanzaPrevia);
      return parts.length ? parts.join(' · ') : null;
    }
    if (web === 'apoyo') {
      const a = hijo.apoyo || {};
      add('Colegio', a.colegioActual);
      add('Etapa', a.etapa);
      add('Curso', a.cursoActual);
      add('Asignaturas de apoyo', a.asignaturasApoyo);
      return parts.length ? parts.join(' · ') : null;
    }
    return null; // escuela u otro sin preguntas propias
  }

  /** Guardian a partir de una persona web; null si no hay ni nombre ni apellidos. */
  private guardianFrom(
    per: Persona | undefined,
    relationship: 'padre' | 'madre' | 'otro',
    isPrimary: boolean,
  ) {
    if (!per) return null;
    const fullName = join(per.nombre, per.apellidos);
    if (!fullName) return null;
    return {
      fullName,
      relationship,
      nif: s(per.dni) || null,
      phone: s(per.telefono) || null,
      email: s(per.email) || null,
      profession: s(per.profesion) || null,
      isPrimary,
    };
  }

  async createPreinscripcion(
    payload: PreinscripcionPayload,
    files: IntakeFiles,
  ): Promise<PreinscripcionResult> {
    const hijosRaw = Array.isArray(payload.hijos) ? payload.hijos : [];
    if (hijosRaw.length === 0) {
      throw new BadRequestException('Debe indicar al menos un hijo/a');
    }
    const MAX_HIJOS = 12;
    if (hijosRaw.length > MAX_HIJOS) {
      throw new BadRequestException('Demasiados hijos en una sola preinscripción');
    }

    // Validación + normalización por hijo
    const prepared = hijosRaw.map((hijo, idx) => {
      const alumno = hijo.alumno || {};
      const nombre = s(alumno.nombre);
      const apellidos = s(alumno.apellidos);
      if (!nombre && !apellidos) {
        throw new BadRequestException(
          `Faltan nombre y apellidos del alumno (hijo #${idx + 1})`,
        );
      }
      const servicios = Array.from(
        new Set((hijo.servicios || []).map((x) => s(x).toLowerCase())),
      ).filter((x) => ALLOWED_SERVICIOS.includes(x));
      if (servicios.length === 0) {
        throw new BadRequestException(
          `Debe indicar al menos un servicio válido (escuela/ingles/danza/apoyo) para el hijo #${idx + 1}`,
        );
      }
      const medicalText = this.composeMedical(hijo);
      return { hijo, nombre, apellidos, servicios, medicalText };
    });

    const iban = s(payload.familia?.banco?.iban).replace(/\s+/g, '').toUpperCase();
    const anyMedical = prepared.some((p) => !!p.medicalText);
    if ((anyMedical || iban) && !CRYPTO_KEY) {
      throw new BadRequestException('Falta SECRETARIA_CRYPTO_KEY en el servidor');
    }

    // Año académico activo (FK obligatoria en enrollments)
    const yearRows = await this.ds.query(
      `SELECT id FROM secretaria.academic_years WHERE is_active=true LIMIT 1`,
    );
    const academicYearId = yearRows[0]?.id;
    if (!academicYearId) {
      throw new BadRequestException('No hay curso académico activo en Secretaría');
    }

    // Resolver service_id por cada servicio distinto usado por cualquier hijo
    const unionServicios = Array.from(new Set(prepared.flatMap((p) => p.servicios)));
    const serviceIdByWeb = new Map<string, string>();
    for (const web of unionServicios) {
      const code = SERVICE_CODE_BY_WEB[web];
      if (code === 'ESCUELA') {
        serviceIdByWeb.set(web, ESCUELA_SERVICE_ID);
      } else {
        const r = await this.ds.query(
          `SELECT id FROM secretaria.services WHERE code=$1::secretaria.service_code LIMIT 1`,
          [code],
        );
        if (r[0]?.id) serviceIdByWeb.set(web, r[0].id);
      }
    }
    const unresolvedServices = unionServicios.filter((web) => !serviceIdByWeb.has(web));
    if (unresolvedServices.length > 0) {
      throw new BadRequestException(
        `No se pudieron resolver los servicios: ${unresolvedServices.join(', ')}`,
      );
    }

    const familia = payload.familia || {};
    const firstHijo = prepared[0];
    const displayName =
      [firstHijo.apellidos, firstHijo.nombre].filter(Boolean).join(' / ') || 'Familia';
    const siblings = s(familia.hermanosInscritos) || null;
    const webRef = s(payload.webRef);
    const familyNotes = `Preinscripción web${webRef ? ` #${webRef}` : ''}`;

    // Dirección compartida por toda la familia (nueva forma: familia.direccion)
    const address = join(
      familia.direccion?.calle,
      familia.direccion?.numero,
      familia.direccion?.puerta,
    ) || null;

    const guardians = [
      this.guardianFrom(familia.padre, 'padre', true),
      this.guardianFrom(familia.madre, 'madre', false),
      this.guardianFrom(familia.personaAutorizada, 'otro', false),
    ].filter(Boolean) as Array<{
      fullName: string;
      relationship: string;
      nif: string | null;
      phone: string | null;
      email: string | null;
      profession: string | null;
      isPrimary: boolean;
    }>;
    // Garantizar un único contacto primario
    let primaryTaken = false;
    for (const g of guardians) {
      if (g.isPrimary && !primaryTaken) primaryTaken = true;
      else g.isPrimary = false;
    }
    if (!primaryTaken && guardians.length) guardians[0].isPrimary = true;

    // Paths absolutos de ficheros escritos a disco durante la transacción. Se
    // declara FUERA del callback para poder limpiarlos si la transacción
    // hace rollback (evita ficheros huérfanos sin fila en student_documents).
    const writtenFilePaths: string[] = [];

    try {
      return await this.ds.transaction(async (m) => {
      // 1) Familia (una sola, para todos los hijos)
      const famRows = await m.query(
        `INSERT INTO secretaria.families(display_name, siblings, notes) VALUES ($1,$2,$3) RETURNING id`,
        [displayName, siblings, familyNotes],
      );
      const familyId = famRows[0].id;

      // La solicitud se registra en la misma transacción que la familia y los
      // alumnos. Así la campana nunca puede mostrar una solicitud incompleta.
      const submissionRows = await m.query(
        `INSERT INTO secretaria.web_intake_submissions(family_id, web_ref)
         VALUES ($1,$2) RETURNING id`,
        [familyId, webRef || null],
      );
      const submissionId = submissionRows[0].id;

      // 2) Tutores / contactos (una sola vez)
      for (const g of guardians) {
        await m.query(
          `INSERT INTO secretaria.guardians(family_id, full_name, relationship, nif, phone, email, profession, is_primary_contact)
           VALUES ($1,$2,$3::secretaria.guardian_relationship,$4,$5,$6,$7,$8)`,
          [familyId, g.fullName, g.relationship, g.nif, g.phone, g.email, g.profession, g.isPrimary],
        );
      }

      // 3) Cuenta bancaria (una sola, solo si viene IBAN)
      if (iban) {
        const last4 = iban.slice(-4);
        await m.query(
          `INSERT INTO secretaria.bank_accounts(family_id, iban_encrypted, iban_last4, holder_name, is_active)
           VALUES ($1, pgp_sym_encrypt($2,$3), $4, $5, true)`,
          [familyId, iban, CRYPTO_KEY, last4, s(familia.banco?.titular) || null],
        );
      }

      // 4) Un alumno + sus matrículas + sus documentos, por cada hijo
      const students: PreinscripcionStudentResult[] = [];
      const allEnrollmentIds: string[] = [];
      let firstStudentId: string | null = null;

      for (let i = 0; i < prepared.length; i++) {
        const p = prepared[i];
        const alumno = p.hijo.alumno || {};
        const interests = this.composeInterests(p.hijo);
        const birthDate = s(alumno.fechaNacimiento) || null;
        const photoConsent = p.hijo.autorizaciones?.imagen === true;
        const exitConsent = p.hijo.autorizaciones?.salidas === true;

        const stuRows = await m.query(
          `INSERT INTO secretaria.students(family_id, first_name, last_name, document_number, birth_date, birth_place, email, phone, address, city, interests, notes,
             medical_notes_encrypted, photo_consent, exit_consent, is_active)
           VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12,
             CASE WHEN $13 <> '' THEN pgp_sym_encrypt($13,$14) ELSE NULL END,
             COALESCE($15,false), COALESCE($16,false), true)
           RETURNING id`,
          [
            familyId,
            p.nombre || null,
            p.apellidos || null,
            normalizeStudentDocumentNumber(alumno.dniNiePasaporte),
            birthDate,
            s(alumno.ciudadNacimiento) || null,
            s(alumno.email) || null,
            s(alumno.telefono) || null,
            address,
            null, // city — no se recoge por separado en la web
            interests || null,
            null, // notes del alumno
            p.medicalText,
            CRYPTO_KEY,
            photoConsent,
            exitConsent,
          ],
        );
        const studentId = stuRows[0].id;
        if (i === 0) firstStudentId = studentId;

        await m.query(
          `INSERT INTO secretaria.web_intake_submission_students(submission_id, student_id)
           VALUES ($1,$2)`,
          [submissionId, studentId],
        );

        // Matrículas 'preinscrito' (una por servicio elegido por ESTE hijo),
        // con notas específicas del programa.
        const enrollmentIds: string[] = [];
        for (const web of p.servicios) {
          const serviceId = serviceIdByWeb.get(web);
          if (!serviceId) continue; // no se pudo resolver; se omite con seguridad
          const notes = this.composeProgramNotes(web, p.hijo);
          const er = await m.query(
            `INSERT INTO secretaria.enrollments(student_id, academic_year_id, service_id, status, notes)
             VALUES ($1,$2,$3,'preinscrito',$4)
             ON CONFLICT (student_id, academic_year_id, service_id) DO NOTHING
             RETURNING id`,
            [studentId, academicYearId, serviceId, notes],
          );
          if (er[0]?.id) {
            enrollmentIds.push(er[0].id);
            allEnrollmentIds.push(er[0].id);
          }
        }

        // Documentos de este hijo (+ el PDF de inscripción, solo para el primero)
        const hijoFiles = files.byHijo?.[i] || {};
        const uploads: Array<{ file: any; code: string }> = [];
        if (hijoFiles.foto) uploads.push({ file: hijoFiles.foto, code: 'foto' });
        if (hijoFiles.tarjetaSanitaria) {
          uploads.push({ file: hijoFiles.tarjetaSanitaria, code: 'tarjeta_sanitaria' });
        }
        if (hijoFiles.dni) uploads.push({ file: hijoFiles.dni, code: 'otro' }); // no hay tipo 'dni'
        if (i === 0 && files.pdf) uploads.push({ file: files.pdf, code: 'inscripcion' });

        if (uploads.length) {
          const destDir = path.join(UPLOAD_DIR, studentId);
          fs.mkdirSync(destDir, { recursive: true });
          for (const u of uploads) {
            // Resolver document_type_id por código; si no existe (p.ej. 'otro' no
            // sembrado), se omite la fila de documento pero NO se aborta la solicitud.
            const dt = await m.query(
              `SELECT id FROM secretaria.document_types WHERE code=$1::secretaria.document_code LIMIT 1`,
              [u.code],
            );
            const typeId = dt[0]?.id;
            const orig = s(u.file.originalname) || `${u.code}`;
            const safeName = `${u.code}_${orig}`.replace(/[^\w.\-]+/g, '_').slice(0, 180);
            const absPath = path.join(destDir, safeName);
            const relPath = path.join('preinscripciones', studentId, safeName);
            fs.writeFileSync(absPath, u.file.buffer);
            writtenFilePaths.push(absPath);
            if (typeId) {
              await m.query(
                `INSERT INTO secretaria.student_documents(student_id, document_type_id, academic_year_id, status, file_path)
                 VALUES ($1,$2,$3,'recibido',$4)
                 ON CONFLICT (student_id, document_type_id, academic_year_id)
                 DO UPDATE SET status='recibido', file_path=EXCLUDED.file_path`,
                [studentId, typeId, academicYearId, relPath],
              );
            }
          }
        }

        students.push({ studentId, enrollmentIds });
      }

      return {
        ok: true as const,
        familyId,
        submissionId,
        studentId: firstStudentId as string,
        enrollmentIds: allEnrollmentIds,
        students,
      };
      });
    } catch (err) {
      // Rollback de la transacción: los ficheros ya escritos a disco quedan
      // huérfanos (ninguna fila de student_documents los referencia). Los
      // borramos best-effort antes de relanzar el error original.
      for (const p of writtenFilePaths) {
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // best-effort: si falla el borrado no ocultamos el error original
        }
      }
      throw err;
    }
  }
}
