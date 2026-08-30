import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { message } from 'antd';
import BuildYearExpedientesButton from '../BuildYearExpedientesButton';

vi.mock('@services/apiClient', () => ({ default: { post: vi.fn() } }));
vi.mock('antd', async importOriginal => {
  const actual = await importOriginal<typeof import('antd')>();
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn() },
  };
});

describe('BuildYearExpedientesButton', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockReset();
  });

  it('dispara POST /academic-records/build/year/:id con el academicYearId', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: { students: 3, records: 3 } });
    render(<BuildYearExpedientesButton academicYearId='y1' />);
    const buildButton = screen.getByRole('button', {
      name: /Generar expedientes del año/i,
    });
    fireEvent.click(buildButton);
    // confirmar el Popconfirm
    const confirmButton = (await screen.findByText('Generar')).closest(
      'button'
    )!;
    fireEvent.click(confirmButton);
    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/academic-records/build/year/y1'
      );
      expect(message.success).toHaveBeenCalledWith(
        'Expedientes generados: 3 alumnos'
      );
      expect(buildButton).not.toHaveClass('ant-btn-loading');
    });
  });

  it('sin academicYearId no renderiza botón', () => {
    render(<BuildYearExpedientesButton academicYearId={undefined} />);
    expect(
      screen.queryByRole('button', { name: /Generar expedientes del año/i })
    ).toBeNull();
  });
});
