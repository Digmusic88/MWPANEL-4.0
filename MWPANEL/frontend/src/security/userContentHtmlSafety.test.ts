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
  ])('%s sanea todo el HTML antes de renderizarlo', relativePath => {
    const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
    const htmlAssignments = source.match(/__html:\s*[^}\n]+/g) ?? [];

    expect(htmlAssignments.length).toBeGreaterThan(0);
    expect(htmlAssignments.every(assignment => assignment.includes('DOMPurify.sanitize('))).toBe(true);
  });
});
