export interface SepaCreditorSettings {
  creditorName: string;
  creditorIban: string;
  creditorBic?: string;
  creditorId: string;
}

export interface SepaXmlItem {
  amount: number | string;
  endToEndRef: string;
  sequenceType: 'FRST' | 'RCUR' | 'FNAL' | 'OOFF';
  mandateRef: string;
  mandateDate: string | Date;
  holderName?: string;
  iban: string;
  familyName: string;
}

export interface SepaXmlBatch {
  id: string;
  chargeDate: string | Date;
  createdAt: string | Date;
  conceptTemplate?: string | null;
}

export function normalizeIban(raw: string): string {
  return (raw || '').replace(/\s+/g, '').toUpperCase();
}

function mod97Alphanumeric(value: string): number {
  const expanded = value.replace(/[A-Z]/g, (letter) => (letter.charCodeAt(0) - 55).toString());
  let remainder = 0;
  for (const digit of expanded) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder;
}

export function isValidIban(raw: string): boolean {
  const value = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(value)) return false;
  const rearranged = value.slice(4) + value.slice(0, 4);
  return mod97Alphanumeric(rearranged) === 1;
}

export function isValidSpanishCreditorId(raw: string): boolean {
  const value = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^ES\d{2}[A-Z0-9]{3}[A-Z0-9]{9}$/.test(value)) return false;
  // El sufijo comercial (posiciones 5-7) no interviene en el MOD 97-10.
  return mod97Alphanumeric(value.slice(7) + value.slice(0, 4)) === 1;
}

function requiredText(value: unknown, label: string, maxLength: number): string {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!text) throw new Error(`${label} es obligatorio`);
  if (text.length > maxLength) throw new Error(`${label} supera ${maxLength} caracteres`);
  return text;
}

function isoDate(value: string | Date, label: string): string {
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)
    || Number.isNaN(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== text) {
    throw new Error(`${label} no es una fecha válida`);
  }
  return text;
}

function madridDate(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function targetClosedDates(year: number): Set<string> {
  const easter = easterSunday(year);
  const shifted = (days: number) => {
    const value = new Date(easter);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  };
  return new Set([
    `${year}-01-01`, `${year}-05-01`, `${year}-12-25`, `${year}-12-26`,
    shifted(-2), shifted(1),
  ]);
}

function isTargetBusinessDay(value: Date): boolean {
  const weekday = value.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !targetClosedDates(value.getUTCFullYear()).has(value.toISOString().slice(0, 10));
}

export function minimumSepaCollectionDate(reference = new Date()): string {
  const today = madridDate(reference);
  const cursor = new Date(`${today}T00:00:00Z`);
  let businessDays = 0;
  while (businessDays < 3) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isTargetBusinessDay(cursor)) businessDays += 1;
  }
  return cursor.toISOString().slice(0, 10);
}

export function assertSepaCollectionLeadTime(value: string | Date, reference = new Date()): string {
  const date = isoDate(value, 'La fecha de cobro');
  const minimum = minimumSepaCollectionDate(reference);
  if (date < minimum) {
    throw new Error(`La fecha de cobro debe ser ${minimum} o posterior (mínimo 3 días hábiles interbancarios)`);
  }
  return date;
}

export function validateMandate(reference: unknown, signedAt: string | Date, now = new Date()): { reference: string; signedAt: string } {
  const normalizedReference = requiredText(reference, 'La referencia del mandato', 35);
  if (normalizedReference.startsWith('/') || normalizedReference.endsWith('/') || normalizedReference.includes('//')) {
    throw new Error('La referencia del mandato no puede empezar o terminar por / ni contener //');
  }
  const date = isoDate(signedAt, 'La fecha del mandato');
  if (date > madridDate(now)) throw new Error('La fecha del mandato no puede ser futura');
  return { reference: normalizedReference, signedAt: date };
}

function xml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function money(value: unknown): string {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Todos los adeudos deben tener un importe positivo');
  return amount.toFixed(2);
}

export function validateCreditorSettings(settings: SepaCreditorSettings): SepaCreditorSettings {
  const creditorName = requiredText(settings.creditorName, 'El nombre del acreedor', 70);
  const creditorIban = normalizeIban(settings.creditorIban);
  if (!isValidIban(creditorIban)) throw new Error('El IBAN del acreedor no es válido');
  const creditorId = requiredText(settings.creditorId, 'El identificador de acreedor', 35).replace(/\s+/g, '').toUpperCase();
  if (!isValidSpanishCreditorId(creditorId)) {
    throw new Error('El identificador de acreedor SEPA no tiene un formato español válido');
  }
  const creditorBic = String(settings.creditorBic || '').replace(/\s+/g, '').toUpperCase();
  if (creditorBic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(creditorBic)) {
    throw new Error('El BIC del acreedor no es válido');
  }
  return { creditorName, creditorIban, creditorId, creditorBic };
}

export function buildPain008Xml(batch: SepaXmlBatch, rawSettings: SepaCreditorSettings, items: SepaXmlItem[]): string {
  if (!items.length) throw new Error('La remesa no tiene apuntes');
  const settings = validateCreditorSettings(rawSettings);
  const batchId = requiredText(batch.id, 'El identificador de remesa', 64).replace(/-/g, '');
  const messageId = `MW-${batchId.slice(0, 20)}`;
  const createdAt = new Date(batch.createdAt);
  if (Number.isNaN(createdAt.getTime())) throw new Error('La fecha de creación de la remesa no es válida');
  const creationDateTime = createdAt.toISOString().slice(0, 19);
  const collectionDate = isoDate(batch.chargeDate, 'La fecha de cobro');
  const conceptTemplate = batch.conceptTemplate
    ? requiredText(batch.conceptTemplate, 'El concepto', 140)
    : null;

  const validatedItems = items.map((item) => {
    const iban = normalizeIban(item.iban);
    if (!isValidIban(iban)) throw new Error('La remesa contiene una cuenta deudora con IBAN no válido');
    return {
      ...item,
      amountText: money(item.amount),
      endToEndRef: requiredText(item.endToEndRef, 'La referencia EndToEnd', 35),
      mandateRef: requiredText(item.mandateRef, 'La referencia de mandato', 35),
      mandateDate: isoDate(item.mandateDate, 'La fecha de mandato'),
      debtorName: requiredText(item.holderName || item.familyName, 'El titular de la cuenta', 70),
      familyName: requiredText(item.familyName, 'El nombre de la familia', 70),
      iban,
    };
  });

  const total = (values: typeof validatedItems) => values.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2);
  const bySequence = new Map<string, typeof validatedItems>();
  for (const item of validatedItems) {
    const list = bySequence.get(item.sequenceType) || [];
    list.push(item);
    bySequence.set(item.sequenceType, list);
  }

  const paymentBlocks = Array.from(bySequence.entries()).map(([sequence, sequenceItems], index) => {
    const paymentInfoId = `${messageId}-${sequence}-${index}`;
    const transactions = sequenceItems.map((item) => {
      const concept = conceptTemplate || requiredText(`Cuota ${item.familyName}`, 'El concepto', 140);
      return `      <DrctDbtTxInf>
        <PmtId><EndToEndId>${xml(item.endToEndRef)}</EndToEndId></PmtId>
        <InstdAmt Ccy="EUR">${item.amountText}</InstdAmt>
        <DrctDbtTx><MndtRltdInf><MndtId>${xml(item.mandateRef)}</MndtId><DtOfSgntr>${item.mandateDate}</DtOfSgntr></MndtRltdInf></DrctDbtTx>
        <DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt>
        <Dbtr><Nm>${xml(item.debtorName)}</Nm></Dbtr>
        <DbtrAcct><Id><IBAN>${item.iban}</IBAN></Id></DbtrAcct>
        <RmtInf><Ustrd>${xml(concept)}</Ustrd></RmtInf>
      </DrctDbtTxInf>`;
    }).join('\n');
    return `    <PmtInf>
      <PmtInfId>${xml(paymentInfoId)}</PmtInfId>
      <PmtMtd>DD</PmtMtd>
      <NbOfTxs>${sequenceItems.length}</NbOfTxs>
      <CtrlSum>${total(sequenceItems)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${sequence}</SeqTp></PmtTpInf>
      <ReqdColltnDt>${collectionDate}</ReqdColltnDt>
      <Cdtr><Nm>${xml(settings.creditorName)}</Nm></Cdtr>
      <CdtrAcct><Id><IBAN>${settings.creditorIban}</IBAN></Id></CdtrAcct>
      <CdtrAgt><FinInstnId>${settings.creditorBic ? `<BICFI>${settings.creditorBic}</BICFI>` : '<Othr><Id>NOTPROVIDED</Id></Othr>'}</FinInstnId></CdtrAgt>
      <ChrgBr>SLEV</ChrgBr>
      <CdtrSchmeId><Id><PrvtId><Othr><Id>${xml(settings.creditorId)}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>
${transactions}
    </PmtInf>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrDrctDbtInitn>
    <GrpHdr>
      <MsgId>${xml(messageId)}</MsgId>
      <CreDtTm>${creationDateTime}</CreDtTm>
      <NbOfTxs>${validatedItems.length}</NbOfTxs>
      <CtrlSum>${total(validatedItems)}</CtrlSum>
      <InitgPty><Nm>${xml(settings.creditorName)}</Nm></InitgPty>
    </GrpHdr>
${paymentBlocks}
  </CstmrDrctDbtInitn>
</Document>
`;
}
