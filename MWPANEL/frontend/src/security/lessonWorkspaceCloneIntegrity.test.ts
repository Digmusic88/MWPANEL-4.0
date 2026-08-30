import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('clonado de workspaces entre cursos', () => {
  const page = readFileSync(resolve(process.cwd(), 'src/pages/teacher/LessonsMainPage.tsx'), 'utf8')

  it('no envía identificadores académicos ficticios', () => {
    expect(page).not.toContain('next-year-placeholder')
  })

  it('obliga a seleccionar un curso real antes de clonar', () => {
    expect(page).toContain("apiClient.get('/academic-years')")
    expect(page).toContain('disabled: !cloneTargetYearId')
    expect(page).toContain('cloneWorkspace(workspaceToClone.id, cloneTargetYearId)')
  })
})
