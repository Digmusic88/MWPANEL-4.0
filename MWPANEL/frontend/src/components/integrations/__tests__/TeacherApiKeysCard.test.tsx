import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TeacherApiKeysCard from '../TeacherApiKeysCard';
import personalApiKeysService from '@services/personalApiKeysService';
import { ApiKeySummary } from '@/types/personalApiKey';

vi.mock('@services/personalApiKeysService', () => ({
  default: {
    list: vi.fn(),
    create: vi.fn(),
    revoke: vi.fn(),
  },
}));

const summary: ApiKeySummary = {
  id: 'key-1',
  name: 'Hermes del portátil',
  prefix: 'mw_live_',
  scopes: ['teacher:read:*'],
  createdAt: '2026-08-30T10:00:00.000Z',
  lastUsedAt: null,
  expiresAt: null,
  revokedAt: null,
};

describe('TeacherApiKeysCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(personalApiKeysService.list).mockResolvedValue([summary]);
    vi.mocked(personalApiKeysService.revoke).mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it('lista únicamente metadatos y nunca una clave completa', async () => {
    render(<TeacherApiKeysCard />);

    expect(await screen.findByText('Hermes del portátil')).toBeInTheDocument();
    expect(screen.getByText(/mw_live_/)).toBeInTheDocument();
    expect(screen.getByText('teacher:read:*')).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue('mw_secret_once')
    ).not.toBeInTheDocument();
    expect(personalApiKeysService.list).toHaveBeenCalledOnce();
  });

  it('muestra la clave recién creada una sola vez, permite copiarla y la elimina al cerrar', async () => {
    const apiKey = 'mw_secret_once';
    vi.mocked(personalApiKeysService.list).mockResolvedValue([]);
    vi.mocked(personalApiKeysService.create).mockResolvedValue({
      apiKey,
      key: summary,
    });

    render(<TeacherApiKeysCard />);

    const generateButton = await screen.findByRole('button', {
      name: /^Generar clave$/i,
    });
    fireEvent.click(generateButton);

    const createDialog = await screen.findByRole('dialog', {
      name: /Generar una clave API/i,
    });
    const nameInput = within(createDialog).getByLabelText(
      'Nombre de la conexión'
    );
    fireEvent.change(nameInput, {
      target: { value: '  Hermes del portátil  ' },
    });
    fireEvent.click(
      within(createDialog).getByRole('button', { name: /^Generar clave$/i })
    );

    await waitFor(() => {
      expect(personalApiKeysService.create).toHaveBeenCalledWith(
        'Hermes del portátil'
      );
    });

    const secretInput = await screen.findByLabelText(
      'Clave API recién generada'
    );
    expect(secretInput).toHaveValue(apiKey);
    fireEvent.click(screen.getByRole('button', { name: /Copiar clave/i }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(apiKey)
    );

    expect(window.localStorage.setItem).not.toHaveBeenCalled();
    expect(window.sessionStorage.setItem).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Ya la he guardado/i }));
    await waitFor(() => {
      expect(
        screen.queryByLabelText('Clave API recién generada')
      ).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue(apiKey)).not.toBeInTheDocument();
    });
  });

  it('revoca una clave activa y actualiza su estado en pantalla', async () => {
    render(<TeacherApiKeysCard />);

    const revokeButton = await screen.findByRole('button', {
      name: 'Revocar clave Hermes del portátil',
    });
    fireEvent.click(revokeButton);

    const confirmationTitle = await screen.findByText(
      '¿Revocar esta clave API?'
    );
    const popover = confirmationTitle.closest('.ant-popover-inner');
    expect(popover).not.toBeNull();
    fireEvent.click(
      within(popover as HTMLElement).getByRole('button', { name: /^Revocar$/i })
    );

    await waitFor(() => {
      expect(personalApiKeysService.revoke).toHaveBeenCalledWith('key-1');
      expect(screen.getByText('Revocada')).toBeInTheDocument();
    });
    expect(revokeButton).toBeDisabled();
  });
});
