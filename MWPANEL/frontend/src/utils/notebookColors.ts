// Color por apartado: paleta fija para nombres comunes + hash estable como fallback
// (espejo del SECTION_COLORS/SECTION_PALETTE de Secretaría).
const PALETTE: Record<string, string> = {
  vocabulary: '#1E88E5', grammar: '#8E24AA', reading: '#43A047', writing: '#F4511E',
  listening: '#00897B', speaking: '#FB8C00',
  contenido: '#1E88E5', actividades: '#43A047', deberes: '#F4511E',
};
const FALLBACK = ['#1E88E5', '#8E24AA', '#43A047', '#F4511E', '#00897B', '#FB8C00', '#3949AB', '#C0CA33'];

export function sectionColor(name: string): string {
  const key = (name || '').trim().toLowerCase();
  if (PALETTE[key]) return PALETTE[key];
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

// Color de acento por ASIGNATURA/grupo (hash estable) para el tile del calendario:
// da a cada asignatura un color propio y facilita escanear la semana de un vistazo.
export function subjectColor(name: string): string {
  const key = (name || '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 37 + key.charCodeAt(i)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}
