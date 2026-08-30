import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Asistentes de comunicación sobrios', () => {
  it.each(['AIReplyAssistant.tsx', 'AIMessageComposer.tsx'])(
    '%s no contiene efectos visuales tipo IA generativa',
    (file) => {
      const source = readFileSync(
        resolve(process.cwd(), 'src/components/communications', file),
        'utf8',
      );
      expect(source).not.toMatch(/framer-motion|AnimatePresence|showParticles|backdropFilter|tipo Gemini|animaciones futuristas/i);
    },
  );
});
