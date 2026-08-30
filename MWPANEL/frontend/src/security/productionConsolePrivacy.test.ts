import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const sourceRoot = join(process.cwd(), 'src')

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    if (!['.ts', '.tsx'].includes(extname(entry.name))) return []
    if (/\.(?:test|spec)\.[^.]+$/.test(entry.name) || path.includes('/__tests__/')) return []
    return [path]
  })
}

describe('privacidad de la consola de producción', () => {
  it('no vuelca datos de aplicación mediante console.log', () => {
    const offenders = sourceFiles(sourceRoot)
      .filter((file) => readFileSync(file, 'utf8').includes('console.log('))
      .map((file) => relative(sourceRoot, file))
    expect(offenders).toEqual([])
  })

  it('el reparador TSX elimina las trazas en lugar de reintroducirlas', () => {
    const source = readFileSync(join(sourceRoot, 'utils/tsxAutoFixer.ts'), 'utf8')
    expect(source).toContain("replacement: '/* traza de depuración eliminada */'")
    expect(source).not.toContain('Mantiene console.log')
  })
})
