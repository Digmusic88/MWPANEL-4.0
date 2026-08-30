export type LegacyFieldRect = readonly [
  page: number,
  x: number,
  y: number,
  width: number,
  height: number,
];

/**
 * Widget positions in the original four-page digital enrolment template.
 *
 * Flattening a PDF removes its AcroForm fields but keeps the rendered text in
 * these positions.  Keeping the layout next to the parser lets us recover that
 * text without guessing labels or importing data from unrelated PDFs.
 */
export const LEGACY_FIELD_RECTS: Readonly<Record<string, LegacyFieldRect>> = {
  NOMBRERow1: [0, 30.24, 616.92, 215.16, 18.24],
  'PRIMER APELLIDORow1': [0, 247.32, 617.141, 161.4, 18.24],
  'SEGUNDO APELLIDORow1': [0, 410.52, 617.141, 161.04, 18.24],
  'DÍALUGAR Y FECHA DE NACIMIENTO': [0, 356.16, 586.181, 52.56, 17.4],
  'MESLUGAR Y FECHA DE NACIMIENTO': [0, 410.52, 586.181, 52.56, 17.4],
  'AÑOLUGAR Y FECHA DE NACIMIENTO': [0, 465, 586.181, 52.44, 17.4],
  'CIUDADLUGAR Y FECHA DE NACIMIENTO': [0, 192.84, 586.181, 161.4, 17.4],
  'CALLEDIRECCIÓN DE RESIDENCIA HABITUAL': [0, 193.08, 548.76, 269.76, 23.4],
  'NDIRECCIÓN DE RESIDENCIA HABITUAL': [0, 465.249, 548.76, 106.339, 23.4],
  'EMAIL DEL ALUMNOADIRECCIÓN DE RESIDENCIA HABITUAL': [0, 301.68, 518.16, 269.88, 16.92],
  'TELÉFONODIRECCIÓN DE RESIDENCIA HABITUAL': [0, 192.84, 518.16, 106.92, 16.92],
  'DIFICULTADES DE APRENDIZAJE DIAGNOSTICADASRow1': [0, 30.84, 111, 540.12, 45.84],
  PEDIATRARow1: [1, 30.12, 581.16, 269.4, 11.16],
  'ALERGIAS CONOCIDAS obligado certificado médicoRow1': [1, 30.84, 494.28, 267.96, 58.8],
  'TRATAMIENTO en caso de reacciónRow1': [1, 302.88, 494.28, 268.08, 58.8],
  'INTOLERANCIAS ALIMENTICIAS certificado médicoRow1': [1, 30.84, 406.32, 267.96, 58.8],
  'TRATAMIENTO en caso de reacciónRow1_2': [1, 302.88, 406.32, 268.08, 58.8],
  'CONTACTO EN CASO DE EMERGENCIARow1': [1, 30.24, 347.28, 269.16, 17.04],
  'TELÉFONORow1_4': [1, 302.28, 347.28, 269.28, 17.04],
  'CENTRO MEDICORow1': [1, 30.12, 619.56, 541.56, 11.16],
  NUMEROTELEFONORow1_2: [1, 302.16, 581.16, 269.52, 11.16],
  'ASIGNATURA FAVORITARow1': [0, 30.24, 208.68, 269.52, 17.4],
  'ASIGNATURA QUE LE GUSTA MENOSRow1': [0, 301.68, 208.68, 269.88, 17.4],
  DEPORTERow1: [0, 30.24, 178.08, 160.68, 16.92],
  'MÚSICADANZARow1': [0, 192.84, 178.08, 161.4, 16.92],
  OTROSRow1: [0, 356.16, 178.08, 215.4, 16.92],
  NOMBRERow1_2: [0, 30.24, 453.72, 215.16, 18.24],
  'PRIMER APELLIDORow1_2': [0, 247.32, 453.72, 161.4, 18.24],
  'SEGUNDO APELLIDORow1_2': [0, 410.52, 453.72, 161.04, 18.24],
  'TELÉFONORow1': [0, 247.32, 423.12, 161.4, 17.04],
  EMAILRow1: [0, 410.52, 423.12, 161.04, 17.04],
  'PROFESIÓNRow1': [0, 30.24, 423.12, 215.16, 17.04],
  NOMBRERow1_3: [0, 30.24, 367.68, 215.16, 18.24],
  'PRIMER APELLIDORow1_3': [0, 247.32, 367.68, 161.4, 18.24],
  'SEGUNDO APELLIDORow1_3': [0, 410.52, 367.68, 161.04, 18.24],
  'TELÉFONORow1_2': [0, 247.32, 337.08, 161.4, 17.04],
  EMAILRow1_2: [0, 410.52, 337.08, 161.04, 17.04],
  'PROFESIÓNRow1_2': [0, 30.24, 337.08, 215.16, 17.04],
  NOMBRERow1_4: [0, 30.24, 282.84, 215.16, 18.24],
  'PRIMER APELLIDORow1_4': [0, 247.32, 282.84, 161.4, 18.24],
  'SEGUNDO APELLIDORow1_4': [0, 410.52, 282.84, 161.04, 18.24],
  'RELACIÓN CON EL ALUMNORow1': [0, 30.24, 251.88, 215.16, 17.4],
  'TELÉFONORow1_3': [0, 247.32, 251.88, 161.4, 17.4],
  EMAILRow1_3: [0, 410.52, 251.88, 161.04, 17.4],
  'HERMANOSAS en el caso de que los hubieraRow1': [3, 30.24, 603.72, 541.32, 17.04],
  'TITULAR DE LA CUENTARow1': [2, 30.24, 533.52, 269.16, 17.04],
  NIFNIERow1: [2, 302.28, 533.52, 269.28, 17.04],
  'ENTIDAD BANCARIARow1': [2, 30.24, 481.32, 214.8, 17.04],
  ES: [2, 272.977, 481.78, 26.729, 16.44],
  'Cuenta bancaria 2': [2, 301.456, 481.338, 52.56, 16.44],
  'Cuenta bancaria 3': [2, 355.99, 481.541, 52.56, 16.44],
  'Cuenta bancaria 4': [2, 410.518, 481.338, 52.56, 16.44],
  'Cuenta bancaria 5': [2, 464.828, 481.338, 52.56, 16.44],
  'Cuenta bancaria 6': [2, 519.021, 481.454, 52.56, 16.44],
};

export const LEGACY_TEMPLATE = {
  pages: 4,
  pageSize: { width: 595.2, height: 841.8 },
  /** Static headings used as a geometric fingerprint before positional import. */
  layoutAnchors: [
    { page: 0, text: 'INFORMACION DEL ALUMNO/A', x: 31.027, y: 652.15 },
    { page: 1, text: 'MEDICAL INFORMATION', x: 336.467, y: 754.348 },
    { page: 2, text: 'DATOS BANCARIOS', x: 344.214, y: 765.371 },
    { page: 3, text: 'AUTORIZACION DE SALIDAS Y USO DE IMAGEN', x: 233.53, y: 757.162 },
  ],
  textMarkersByPage: [
    ['INSCRIPCION CURSO ESCOLAR', 'SCHOOL ENROLLMENT FORM', 'INFORMACION DEL ALUMNO/A', 'STUDENT INFORMATION'],
    ['DATOS MEDICOS', 'MEDICAL INFORMATION'],
    ['DATOS BANCARIOS', 'BANK INFORMATION'],
    ['AUTORIZACION DE SALIDAS Y USO DE IMAGEN', 'AUTHORIZATION FOR SCHOOL OUTINGS AND IMAGE USE'],
  ],
  acroFormSentinels: [
    'NOMBRERow1',
    'PRIMER APELLIDORow1',
    'DÍALUGAR Y FECHA DE NACIMIENTO',
    'CENTRO MEDICORow1',
    'TITULAR DE LA CUENTARow1',
    'HERMANOSAS en el caso de que los hubieraRow1',
  ],
} as const;
