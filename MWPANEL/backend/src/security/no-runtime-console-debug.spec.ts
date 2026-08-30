import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const MODULES_ROOT = path.resolve(__dirname, '../modules');

function productionTypeScriptFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return productionTypeScriptFiles(fullPath);
    }
    if (
      entry.isFile() &&
      fullPath.endsWith('.ts') &&
      !/\.(spec|test)\.ts$/.test(fullPath)
    ) {
      return [fullPath];
    }
    return [];
  });
}

function isSandboxConsoleAdapter(node: ts.CallExpression, filePath: string): boolean {
  if (!filePath.endsWith('lessons/services/tsx-security.service.ts')) {
    return false;
  }

  // The sandbox intentionally forwards the evaluated component's console to
  // the host. It is an explicit adapter, not an application debug statement.
  return ts.isArrowFunction(node.parent) && node.parent.body === node;
}

describe('production runtime console policy', () => {
  it('contains no executable console.log/debug/info calls in backend modules', () => {
    const violations: string[] = [];

    for (const filePath of productionTypeScriptFiles(MODULES_ROOT)) {
      const sourceText = fs.readFileSync(filePath, 'utf8');
      const sourceFile = ts.createSourceFile(
        filePath,
        sourceText,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS,
      );

      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) {
          const callee = node.expression;
          const isDebugConsoleCall =
            ts.isPropertyAccessExpression(callee) &&
            ts.isIdentifier(callee.expression) &&
            callee.expression.text === 'console' &&
            ['log', 'debug', 'info'].includes(callee.name.text);

          if (isDebugConsoleCall && !isSandboxConsoleAdapter(node, filePath)) {
            const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
            violations.push(
              `${path.relative(MODULES_ROOT, filePath)}:${position.line + 1}`,
            );
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    expect(violations).toEqual([]);
  });
});
