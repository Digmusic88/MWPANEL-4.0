import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AcademicProceduresPanel from '../AcademicProceduresPanel'
import OfficialDocumentsPanel from '../OfficialDocumentsPanel'

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe('paneles auxiliares del expediente', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any
    apiClient.get.mockReset()
    apiClient.get.mockResolvedValue({ data: [] })
  })

  it('desmonta documentos oficiales sin ejecutar una Promise como cleanup', async () => {
    const apiClient = (await import('@services/apiClient')).default as any
    const view = render(<OfficialDocumentsPanel studentId="student-1" recordId="record-1" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalled())
    expect(() => view.unmount()).not.toThrow()
  })

  it('desmonta procedimientos sin ejecutar una Promise como cleanup', async () => {
    const apiClient = (await import('@services/apiClient')).default as any
    const view = render(<AcademicProceduresPanel studentId="student-1" recordId="record-1" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalled())
    expect(() => view.unmount()).not.toThrow()
  })

  it('ignora documentos de una selección anterior que llegan tarde', async () => {
    const apiClient = (await import('@services/apiClient')).default as any
    const first = deferred<any>(); const second = deferred<any>()
    apiClient.get.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)
    const view = render(<OfficialDocumentsPanel studentId="student-1" recordId="record-1" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(1))
    view.rerender(<OfficialDocumentsPanel studentId="student-2" recordId="record-2" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2))
    await act(async () => second.resolve({ data: [{ id: 'new', type: 'student-2-document', status: 'draft', signatures: [] }] }))
    expect(await screen.findByText('student-2-document')).toBeInTheDocument()
    await act(async () => first.resolve({ data: [{ id: 'old', type: 'student-1-document', status: 'draft', signatures: [] }] }))
    expect(screen.queryByText('student-1-document')).not.toBeInTheDocument()
  })

  it('ignora procedimientos de una selección anterior que llegan tarde', async () => {
    const apiClient = (await import('@services/apiClient')).default as any
    const first = deferred<any>(); const second = deferred<any>()
    apiClient.get.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)
    const view = render(<AcademicProceduresPanel studentId="student-1" recordId="record-1" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(1))
    view.rerender(<AcademicProceduresPanel studentId="student-2" recordId="record-2" />)
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2))
    await act(async () => second.resolve({ data: [{ id: 'new', reference: 'PROC-STUDENT-2', type: 'transfer', status: 'filed' }] }))
    expect(await screen.findByText('PROC-STUDENT-2')).toBeInTheDocument()
    await act(async () => first.resolve({ data: [{ id: 'old', reference: 'PROC-STUDENT-1', type: 'transfer', status: 'filed' }] }))
    expect(screen.queryByText('PROC-STUDENT-1')).not.toBeInTheDocument()
  })
})
