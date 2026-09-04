import { Controller, Get, Post, Put, Patch, Delete, Body, Param, UseGuards, Res, BadRequestException } from '@nestjs/common';
import { IsString, IsOptional, IsUUID, IsDateString, MaxLength } from 'class-validator';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';
import {
  assertSepaCollectionLeadTime,
  buildPain008Xml,
  isValidIban,
  minimumSepaCollectionDate,
  normalizeIban,
  validateCreditorSettings,
  validateMandate,
} from './sepa.helpers';

const cryptoKey = () => process.env.SECRETARIA_CRYPTO_KEY || '';

class BankAccountDto {
  @IsString() iban: string;
  @IsOptional() @IsString() @MaxLength(70) holderName?: string;
  @IsString() @MaxLength(35) mandateRef: string;
  @IsDateString() mandateDate: string;
}
class UpdateBankAccountDto {
  @IsOptional() @IsString() iban?: string;
  @IsOptional() @IsString() @MaxLength(70) holderName?: string;
  @IsOptional() @IsString() @MaxLength(35) mandateRef?: string;
  @IsOptional() @IsDateString() mandateDate?: string;
}
class SettingsDto {
  @IsOptional() @IsString() @MaxLength(70) creditorName?: string;
  @IsOptional() @IsString() creditorIban?: string;
  @IsOptional() @IsString() @MaxLength(11) creditorBic?: string;
  @IsOptional() @IsString() @MaxLength(35) creditorId?: string;
}
class CreateBatchDto {
  @IsDateString() chargeDate: string;
  @IsOptional() @IsString() @MaxLength(140) conceptTemplate?: string;
  @IsOptional() @IsUUID() academicYearId?: string;
  @IsOptional() @IsUUID() serviceId?: string;
}

@Controller('secretaria/sepa')
@UseGuards(SecretariaAuthGuard)
export class SepaController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  private async transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    const runner = this.ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const result = await work(runner.manager);
      await runner.commitTransaction();
      return result;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  private async activeYearId(): Promise<string | undefined> {
    const y = await this.ds.query(`SELECT id FROM secretaria.academic_years WHERE is_active=true LIMIT 1`);
    return y[0]?.id;
  }

  // ---------------- Configuración del acreedor ----------------
  @Get('settings') @Roles('secretaria_admin','secretaria_staff','direccion')
  async getSettings() {
    const rows = await this.ds.query(`SELECT key, value FROM secretaria.org_settings WHERE key LIKE 'creditor_%'`);
    const m: any = {}; for (const r of rows) m[r.key] = r.value;
    return {
      creditorName: m.creditor_name || '', creditorIban: m.creditor_iban || '', creditorBic: m.creditor_bic || '', creditorId: m.creditor_id || '',
      minimumCollectionDate: minimumSepaCollectionDate(),
    };
  }

  @Put('settings') @Roles('secretaria_admin')
  async putSettings(@Body() b: SettingsDto) {
    const current = await this.getSettings();
    try {
      validateCreditorSettings({ ...current, ...b });
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }
    const map: [string, any][] = [
      ['creditor_name', b.creditorName], ['creditor_iban', b.creditorIban ? normalizeIban(b.creditorIban) : b.creditorIban],
      ['creditor_bic', b.creditorBic], ['creditor_id', b.creditorId],
    ];
    for (const [k, v] of map) {
      if (v === undefined) continue;
      await this.ds.query(`INSERT INTO secretaria.org_settings(key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2`, [k, v]);
    }
    return this.getSettings();
  }

  // ---------------- Cuentas bancarias / mandatos por familia ----------------
  @Get('families/:familyId/bank-accounts') @Roles('secretaria_admin','secretaria_staff','direccion')
  async bankAccounts(@Param('familyId') familyId: string) {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta la clave de cifrado necesaria para validar las cuentas bancarias');
    const rows = await this.ds.query(`
      SELECT id, holder_name AS "holderName", iban_last4 AS "ibanLast4",
             sepa_mandate_ref AS "mandateRef", sepa_mandate_date AS "mandateDate", is_active AS "isActive", created_at AS "createdAt",
             pgp_sym_decrypt(iban_encrypted, $2) AS iban
      FROM secretaria.bank_accounts WHERE family_id=$1 AND student_id IS NULL ORDER BY created_at DESC`, [familyId, key]);
    return rows.map((row: any) => {
      const { iban, ...safe } = row;
      return { ...safe, isIbanValid: isValidIban(iban) };
    });
  }

  @Get('readiness') @Roles('secretaria_admin','secretaria_staff','direccion')
  async readiness() {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta la clave de cifrado necesaria para validar las cuentas bancarias');
    const rows = await this.ds.query(`
      SELECT ba.id, ba.family_id AS "familyId", f.display_name AS "familyName",
             ba.iban_last4 AS "ibanLast4", ba.holder_name AS "holderName",
             ba.sepa_mandate_ref AS "mandateRef", ba.sepa_mandate_date AS "mandateDate",
             pgp_sym_decrypt(ba.iban_encrypted, $1) AS iban
      FROM secretaria.bank_accounts ba
      JOIN secretaria.families f ON f.id=ba.family_id
      WHERE ba.is_active AND ba.student_id IS NULL
      ORDER BY f.display_name, ba.created_at DESC`, [key]);
    const accounts = rows.map((row: any) => {
      const issues: string[] = [];
      if (!isValidIban(row.iban)) issues.push('iban_invalido');
      if (!String(row.mandateRef || '').trim()) issues.push('mandato_sin_referencia');
      if (!row.mandateDate) issues.push('mandato_sin_fecha');
      const { iban, ...safe } = row;
      return { ...safe, issues };
    }).filter((row: any) => row.issues.length > 0);
    return {
      totalActiveAccounts: rows.length,
      invalidIbanCount: accounts.filter((row: any) => row.issues.includes('iban_invalido')).length,
      incompleteMandateCount: accounts.filter((row: any) => row.issues.some((issue: string) => issue.startsWith('mandato_'))).length,
      accounts,
    };
  }

  @Post('families/:familyId/bank-accounts') @Roles('secretaria_admin','secretaria_staff')
  async addBankAccount(@Param('familyId') familyId: string, @Body() b: BankAccountDto) {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta SECRETARIA_CRYPTO_KEY en el servidor');
    const iban = normalizeIban(b.iban);
    if (!isValidIban(iban)) throw new BadRequestException('IBAN no válido');
    let mandate: { reference: string; signedAt: string };
    try {
      mandate = validateMandate(b.mandateRef, b.mandateDate);
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }
    const last4 = iban.slice(-4);
    const r = await this.ds.query(`
      INSERT INTO secretaria.bank_accounts(family_id, iban_encrypted, iban_last4, holder_name, sepa_mandate_ref, sepa_mandate_date, is_active)
      VALUES ($1::uuid, pgp_sym_encrypt($2,$3), $4, $5, $6, $7::date, true) RETURNING id`,
      [familyId, iban, key, last4, b.holderName || null, mandate.reference, mandate.signedAt]);
    return { ok: true, id: r[0].id, ibanLast4: last4 };
  }

  @Patch('bank-accounts/:id') @Roles('secretaria_admin','secretaria_staff')
  async updateBankAccount(@Param('id') id: string, @Body() b: UpdateBankAccountDto) {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta la clave de cifrado necesaria para actualizar la cuenta bancaria');
    const current = await this.ds.query(`
      SELECT id, holder_name AS "holderName", sepa_mandate_ref AS "mandateRef", sepa_mandate_date AS "mandateDate"
      FROM secretaria.bank_accounts WHERE id=$1 AND student_id IS NULL`, [id]);
    if (!current[0]) throw new BadRequestException('Cuenta familiar no encontrada');

    let iban: string | null = null;
    let last4: string | null = null;
    if (b.iban !== undefined) {
      iban = normalizeIban(b.iban);
      if (!isValidIban(iban)) throw new BadRequestException('El nuevo IBAN no es válido');
      last4 = iban.slice(-4);
    }

    let mandateRef = current[0].mandateRef;
    let mandateDate = current[0].mandateDate ? String(current[0].mandateDate).slice(0, 10) : null;
    if (b.mandateRef !== undefined || b.mandateDate !== undefined) {
      mandateRef = b.mandateRef !== undefined ? b.mandateRef : mandateRef;
      mandateDate = b.mandateDate !== undefined ? b.mandateDate : mandateDate;
      if (!String(mandateRef || '').trim() || !mandateDate) {
        throw new BadRequestException('Para completar el mandato hacen falta la referencia y la fecha de firma');
      }
      try {
        const mandate = validateMandate(mandateRef, mandateDate);
        mandateRef = mandate.reference;
        mandateDate = mandate.signedAt;
      } catch (error: any) {
        throw new BadRequestException(error.message);
      }
    }

    const holderName = b.holderName === undefined ? current[0].holderName : (b.holderName.trim() || null);
    await this.ds.query(`
      UPDATE secretaria.bank_accounts
      SET iban_encrypted=CASE WHEN $2::text IS NULL THEN iban_encrypted ELSE pgp_sym_encrypt($2,$3) END,
          iban_last4=COALESCE($4,iban_last4), holder_name=$5,
          sepa_mandate_ref=$6, sepa_mandate_date=$7::date
      WHERE id=$1 AND student_id IS NULL`,
      [id, iban, key, last4, holderName, mandateRef, mandateDate]);
    return { ok: true, ibanLast4: last4 || undefined };
  }

  @Delete('bank-accounts/:id') @Roles('secretaria_admin','secretaria_staff')
  async deactivateBankAccount(@Param('id') id: string) {
    await this.ds.query(`UPDATE secretaria.bank_accounts SET is_active=false WHERE id=$1`, [id]);
    return { ok: true };
  }

  // ---------------- Remesas SEPA ----------------
  @Get('batches') @Roles('secretaria_admin','secretaria_staff','direccion')
  batches() {
    return this.ds.query(`
      SELECT b.id, b.charge_date AS "chargeDate", b.concept_template AS "conceptTemplate", b.status, b.totals, b.created_at AS "createdAt",
             (SELECT count(*) FROM secretaria.sepa_batch_items i WHERE i.batch_id=b.id) AS "itemCount"
      FROM secretaria.sepa_batches b ORDER BY b.created_at DESC`);
  }

  @Get('batches/:id') @Roles('secretaria_admin','secretaria_staff','direccion')
  async batch(@Param('id') id: string) {
    const b = await this.ds.query(`SELECT id, charge_date AS "chargeDate", concept_template AS "conceptTemplate", status, totals, created_at AS "createdAt" FROM secretaria.sepa_batches WHERE id=$1`, [id]);
    if (!b[0]) throw new BadRequestException('Remesa no encontrada');
    const items = await this.ds.query(`
      SELECT i.id, i.amount, i.end_to_end_ref AS "endToEndRef", i.sequence_type AS "sequenceType", i.status,
             f.display_name AS "familyName", ba.iban_last4 AS "ibanLast4", ba.holder_name AS "holderName"
      FROM secretaria.sepa_batch_items i
      JOIN secretaria.families f ON f.id=i.family_id
      LEFT JOIN secretaria.bank_accounts ba ON ba.id=i.bank_account_id
      WHERE i.batch_id=$1 ORDER BY f.display_name`, [id]);
    return { ...b[0], items };
  }

  // Crea una remesa con los recibos PENDIENTES (sin remesa) de familias con cuenta+mandato.
  @Post('batches') @Roles('secretaria_admin','secretaria_staff')
  async createBatch(@Body() b: CreateBatchDto) {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta la clave de cifrado necesaria para validar las cuentas bancarias');
    try {
      validateCreditorSettings(await this.getSettings());
      assertSepaCollectionLeadTime(b.chargeDate);
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }

    return this.transaction(async (manager) => {
      const yearId = b.academicYearId || (await manager.query(
        `SELECT id FROM secretaria.academic_years WHERE is_active=true LIMIT 1`,
      ))[0]?.id;
      if (!yearId) throw new BadRequestException('No hay un curso académico activo');

      // Bloquear los recibos elegibles evita que dos peticiones concurrentes creen
      // remesas distintas con los mismos cargos.
      const candidates = await manager.query(`
        SELECT c.id AS "chargeId", c.amount_due AS "amountDue",
               st.family_id AS "familyId", f.display_name AS "familyName",
               ba.id AS "bankAccountId", ba.sepa_mandate_ref AS "mandateRef",
               ba.sepa_mandate_date AS "mandateDate",
               pgp_sym_decrypt(ba.iban_encrypted, $3) AS iban
        FROM secretaria.charges c
        JOIN secretaria.enrollments e ON e.id=c.enrollment_id
        JOIN secretaria.students st ON st.id=e.student_id
        JOIN secretaria.families f ON f.id=st.family_id
        JOIN LATERAL (
          SELECT bk.id, bk.iban_encrypted, bk.sepa_mandate_ref, bk.sepa_mandate_date
          FROM secretaria.bank_accounts bk
          WHERE bk.family_id=st.family_id AND bk.is_active AND bk.student_id IS NULL
            AND NULLIF(BTRIM(bk.sepa_mandate_ref),'') IS NOT NULL
            AND bk.sepa_mandate_date IS NOT NULL
          ORDER BY bk.created_at DESC LIMIT 1
        ) ba ON true
        WHERE e.academic_year_id=$1 AND c.status='pendiente' AND c.sepa_batch_id IS NULL
          AND c.amount_due > 0
          AND e.status='matriculado'
          AND ($2::uuid IS NULL OR e.service_id=$2::uuid)
          AND (c.due_date IS NULL OR c.due_date <= $4::date)
          AND (c.period IS NULL OR c.period <= to_char($4::date, 'YYYY-MM'))
        ORDER BY st.family_id, c.id
        FOR UPDATE OF c SKIP LOCKED`, [yearId, b.serviceId || null, key, b.chargeDate]);

      if (!candidates.length) {
        return { ok: false, error: 'No hay recibos domiciliables pendientes con cuenta familiar y mandato completos' };
      }

      const families = new Map<string, any>();
      for (const row of candidates) {
        if (!isValidIban(row.iban)) {
          throw new BadRequestException('Hay una cuenta familiar domiciliable con IBAN no válido; corrígela antes de crear la remesa');
        }
        const current = families.get(row.familyId) || {
          familyId: row.familyId,
          familyName: row.familyName,
          bankAccountId: row.bankAccountId,
          mandateRef: row.mandateRef,
          mandateDate: row.mandateDate,
          chargeIds: [],
          amount: 0,
        };
        current.chargeIds.push(row.chargeId);
        current.amount += Number(row.amountDue);
        families.set(row.familyId, current);
      }

      const batch = await manager.query(
        `INSERT INTO secretaria.sepa_batches(charge_date, concept_template, status) VALUES ($1,$2,'borrador') RETURNING id`,
        [b.chargeDate, b.conceptTemplate?.trim() || null]);
      const batchId = batch[0].id;
      let sum = 0;

      for (const family of families.values()) {
        const prior = await manager.query(`
          SELECT 1
          FROM secretaria.sepa_batch_items i
          JOIN secretaria.sepa_batches previous ON previous.id=i.batch_id
          WHERE i.bank_account_id=$1 AND previous.status IN ('generada','enviada','procesada')
          LIMIT 1`, [family.bankAccountId]);
        const sequence = prior.length ? 'RCUR' : 'FRST';
        const endToEnd = `${batchId.slice(0, 8)}-${family.familyId.slice(0, 8)}`;
        await manager.query(
          `INSERT INTO secretaria.sepa_batch_items(batch_id, family_id, bank_account_id, amount, end_to_end_ref, sequence_type, status)
           VALUES ($1,$2,$3,$4,$5,$6,'incluida')`,
          [batchId, family.familyId, family.bankAccountId, family.amount, endToEnd, sequence]);
        const linked = await manager.query(`
          UPDATE secretaria.charges SET sepa_batch_id=$1
          WHERE id = ANY($2::uuid[]) AND status='pendiente' AND sepa_batch_id IS NULL
          RETURNING id`, [batchId, family.chargeIds]);
        if (linked.length !== family.chargeIds.length) {
          throw new BadRequestException('Los recibos cambiaron durante la creación de la remesa; no se ha guardado ningún cambio');
        }
        sum += family.amount;
      }

      const count = families.size;
      const roundedSum = Number(sum.toFixed(2));
      await manager.query(`UPDATE secretaria.sepa_batches SET totals=$2 WHERE id=$1`, [batchId, JSON.stringify({ count, sum: roundedSum })]);
      return { ok: true, batchId, count, sum: roundedSum };
    });
  }

  // Descarga del fichero SEPA Core vigente pain.008.001.08
  @Get('batches/:id/xml') @Roles('secretaria_admin','secretaria_staff','direccion')
  async batchXml(@Param('id') id: string, @Res() res: any) {
    const key = cryptoKey();
    if (!key) throw new BadRequestException('Falta la clave de cifrado necesaria para generar la remesa');
    const cfg = await this.getSettings();
    const b = await this.ds.query(`
      SELECT id, charge_date AS "chargeDate", concept_template AS "conceptTemplate", status, created_at AS "createdAt"
      FROM secretaria.sepa_batches WHERE id=$1`, [id]);
    if (!b[0]) throw new BadRequestException('Remesa no encontrada');
    try {
      assertSepaCollectionLeadTime(b[0].chargeDate);
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }
    const items = await this.ds.query(`
      SELECT i.amount, i.end_to_end_ref AS "endToEndRef", i.sequence_type AS "sequenceType",
             ba.sepa_mandate_ref AS "mandateRef", ba.sepa_mandate_date AS "mandateDate", ba.holder_name AS "holderName",
             pgp_sym_decrypt(ba.iban_encrypted, $2) AS iban, f.display_name AS "familyName"
      FROM secretaria.sepa_batch_items i
      JOIN secretaria.bank_accounts ba ON ba.id=i.bank_account_id
      JOIN secretaria.families f ON f.id=i.family_id
      WHERE i.batch_id=$1 ORDER BY i.sequence_type, f.display_name`, [id, key]);
    let doc: string;
    try {
      doc = buildPain008Xml(b[0], cfg, items);
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }
    await this.ds.query(`UPDATE secretaria.sepa_batches SET status='generada' WHERE id=$1 AND status='borrador'`, [id]);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="remesa-${String(b[0].chargeDate).slice(0, 10)}-${id.slice(0, 8)}.xml"`);
    res.send(doc);
  }

  // Confirma el cobro de la remesa: marca recibos pagados (método domiciliación) y la remesa como procesada.
  @Post('batches/:id/confirm') @Roles('secretaria_admin','secretaria_staff')
  async confirmBatch(@Param('id') id: string) {
    return this.transaction(async (manager) => {
      const batches = await manager.query(`SELECT charge_date, status FROM secretaria.sepa_batches WHERE id=$1 FOR UPDATE`, [id]);
      if (!batches[0]) throw new BadRequestException('Remesa no encontrada');
      if (batches[0].status === 'procesada') return { ok: true, paid: 0, alreadyProcessed: true };
      if (!['generada', 'enviada'].includes(batches[0].status)) {
        throw new BadRequestException('Descarga y revisa el XML antes de confirmar el cobro');
      }

      const items = await manager.query(`
        SELECT id, family_id AS "familyId", amount
        FROM secretaria.sepa_batch_items WHERE batch_id=$1 ORDER BY family_id FOR UPDATE`, [id]);
      const charges = await manager.query(`
        SELECT c.id, c.amount_due AS "amountDue", c.status, st.family_id AS "familyId"
        FROM secretaria.charges c
        JOIN secretaria.enrollments e ON e.id=c.enrollment_id
        JOIN secretaria.students st ON st.id=e.student_id
        WHERE c.sepa_batch_id=$1 ORDER BY st.family_id, c.id FOR UPDATE OF c`, [id]);
      if (!items.length || !charges.length) throw new BadRequestException('La remesa no contiene recibos vinculados');
      if (charges.some((charge: any) => charge.status !== 'pendiente')) {
        throw new BadRequestException('Algún recibo de la remesa cambió de estado; revisa la remesa antes de confirmar');
      }

      const byFamily = new Map<string, any[]>();
      for (const charge of charges) {
        const list = byFamily.get(charge.familyId) || [];
        list.push(charge);
        byFamily.set(charge.familyId, list);
      }
      const cents = (value: any) => Math.round(Number(value) * 100);
      for (const item of items) {
        const familyCharges = byFamily.get(item.familyId) || [];
        const chargeTotal = familyCharges.reduce((total, charge) => total + cents(charge.amountDue), 0);
        if (!familyCharges.length || chargeTotal !== cents(item.amount)) {
          throw new BadRequestException('El total de la remesa ya no coincide con sus recibos; no se ha confirmado ningún cobro');
        }
      }
      if (items.length !== byFamily.size) {
        throw new BadRequestException('Las familias de la remesa ya no coinciden con sus recibos; no se ha confirmado ningún cobro');
      }

      const paidAt = String(batches[0].charge_date).slice(0, 10);
      for (const item of items) {
        const familyCharges = byFamily.get(item.familyId)!;
        const payment = await manager.query(`
          INSERT INTO secretaria.payments(family_id, amount, paid_at, method, sepa_batch_id)
          VALUES ($1,$2,$3,'domiciliacion',$4) RETURNING id`, [item.familyId, item.amount, paidAt, id]);
        for (const charge of familyCharges) {
          await manager.query(`
            INSERT INTO secretaria.payment_allocations(payment_id, charge_id, amount)
            VALUES ($1,$2,$3)`, [payment[0].id, charge.id, charge.amountDue]);
        }
      }
      const updated = await manager.query(`
        UPDATE secretaria.charges SET status='pagado'
        WHERE sepa_batch_id=$1 AND status='pendiente' RETURNING id`, [id]);
      if (updated.length !== charges.length) {
        throw new BadRequestException('Los recibos cambiaron durante la confirmación; no se ha guardado ningún cobro');
      }
      await manager.query(`UPDATE secretaria.sepa_batches SET status='procesada' WHERE id=$1`, [id]);
      return { ok: true, paid: updated.length };
    });
  }

  // Elimina una remesa en borrador y libera sus recibos
  @Delete('batches/:id') @Roles('secretaria_admin','secretaria_staff')
  async deleteBatch(@Param('id') id: string) {
    return this.transaction(async (manager) => {
      const batches = await manager.query(`SELECT status FROM secretaria.sepa_batches WHERE id=$1 FOR UPDATE`, [id]);
      if (!batches[0]) throw new BadRequestException('Remesa no encontrada');
      if (batches[0].status !== 'borrador') {
        throw new BadRequestException('Solo se puede eliminar una remesa en borrador; un XML generado podría haberse enviado al banco');
      }
      await manager.query(`UPDATE secretaria.charges SET sepa_batch_id=NULL WHERE sepa_batch_id=$1`, [id]);
      await manager.query(`DELETE FROM secretaria.sepa_batches WHERE id=$1`, [id]);
      return { ok: true };
    });
  }
}
