import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('HTML procedente de otros usuarios', () => {
  it.each([
    'src/pages/student/BlogPage.tsx',
    'src/pages/family/BlogPage.tsx',
    'src/pages/communications/GroupChatsPage.tsx',
    'src/pages/communications/MessagesPage.tsx',
    'src/pages/communications/ConversationsPage.tsx',
    'src/pages/admin/EmailNotificationsPage.tsx',
    'src/components/communications/ActivityCenter.tsx',
    'src/components/communications/ConversationView.tsx',
    'src/components/communications/MessagesBell.tsx',
    'src/components/layout/MobileMessagesList.tsx',
    'src/components/lessons/LessonsResourceViewer.tsx',
    'src/components/student-reports/StudentReportsDashboard.tsx',
  ])(
    '%s no renderiza HTML crudo o lo sanea antes de insertarlo',
    relativePath => {
      const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
      const dangerousHtmlRenders =
        source.match(/dangerouslySetInnerHTML\s*=/g) ?? [];
      const sanitizedHtmlRenders =
        source.match(
          /dangerouslySetInnerHTML\s*=\s*\{\{\s*__html:\s*DOMPurify\.sanitize\(/g
        ) ?? [];

      // El texto renderizado normalmente queda escapado por React. Si un componente
      // necesita HTML crudo, cada uso debe declarar y sanear su asignación inline.
      expect(sanitizedHtmlRenders).toHaveLength(dangerousHtmlRenders.length);
    }
  );
});
