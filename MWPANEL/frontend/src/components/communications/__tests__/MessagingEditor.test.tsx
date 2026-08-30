import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MessagingEditor, {
  isMeaningfulMessageHtml,
  sanitizeMessageHtml,
} from '../MessagingEditor';

describe('isMeaningfulMessageHtml', () => {
  it.each([
    '',
    '   ',
    '<p><br></p>',
    '<div>&nbsp;</div>',
    '<span>\u200B</span>',
  ])('considera vacío %j', value => {
    expect(isMeaningfulMessageHtml(value)).toBe(false);
  });

  it.each(['Hola', '<p>Hola</p>', '<ul><li>Tarea</li></ul>', '👍'])(
    'detecta contenido real en %j',
    value => {
      expect(isMeaningfulMessageHtml(value)).toBe(true);
    }
  );
});

describe('sanitizeMessageHtml', () => {
  it('conserva los formatos permitidos del editor', () => {
    expect(
      sanitizeMessageHtml(
        '<p><strong>Importante</strong></p><ul><li>Tarea</li></ul><a href="https://example.com">Enlace</a>'
      )
    ).toBe(
      '<p><strong>Importante</strong></p><ul><li>Tarea</li></ul><a href="https://example.com">Enlace</a>'
    );
  });

  it('elimina estilos, eventos y contenido incrustado no admitido', () => {
    const sanitized = sanitizeMessageHtml(
      '<div style="position:fixed" onclick="alert(1)"><img src="https://tracker.test/pixel"><font size="5" color="red">Hola</font></div>'
    );

    expect(sanitized).toBe('<div><font size="5">Hola</font></div>');
    expect(sanitized).not.toContain('style');
    expect(sanitized).not.toContain('onclick');
    expect(sanitized).not.toContain('<img');
  });

  it('elimina protocolos peligrosos de los enlaces', () => {
    expect(sanitizeMessageHtml('<a href="javascript:alert(1)">Abrir</a>')).toBe(
      '<a>Abrir</a>'
    );
  });
});

describe('MessagingEditor', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn(() => true),
    });
    Object.defineProperty(document, 'queryCommandState', {
      configurable: true,
      value: vi.fn(() => false),
    });
  });

  it('expone un campo multilinea y controles de escritura accesibles', async () => {
    const user = userEvent.setup();
    render(<MessagingEditor ariaLabel='Mensaje para Ana' onSend={vi.fn()} />);

    expect(
      screen.getByRole('textbox', { name: 'Mensaje para Ana' })
    ).toHaveAttribute('aria-multiline', 'true');
    expect(
      screen.getByRole('button', { name: 'Enviar mensaje' })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Insertar emoji' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mostrar formatos' }));
    expect(
      screen.getByRole('toolbar', { name: 'Formato del mensaje' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Negrita (Ctrl+B)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Lista numerada' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Insertar enlace' })
    ).toBeInTheDocument();
  });

  it('envía con Ctrl+Enter y limpia únicamente tras confirmar el envío', async () => {
    const onSend = vi.fn().mockResolvedValue(true);
    const onChange = vi.fn();
    render(<MessagingEditor onChange={onChange} onSend={onSend} />);

    const editor = screen.getByRole('textbox', { name: 'Mensaje' });
    editor.innerHTML = '<p>Hola equipo</p>';
    fireEvent.input(editor);
    fireEvent.keyDown(editor, { key: 'Enter', code: 'Enter', ctrlKey: true });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith('<p>Hola equipo</p>')
    );
    await waitFor(() => expect(editor.innerHTML).toBe(''));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('conserva el texto si el envío falla para permitir reintentar', async () => {
    const onSend = vi.fn().mockResolvedValue(false);
    render(<MessagingEditor onSend={onSend} />);

    const editor = screen.getByRole('textbox', { name: 'Mensaje' });
    editor.innerHTML = '<p>Mensaje importante</p>';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(editor.innerHTML).toBe('<p>Mensaje importante</p>');
  });

  it('permite enviar solo adjuntos cuando la pantalla lo habilita', async () => {
    const onSend = vi.fn().mockResolvedValue(true);
    render(<MessagingEditor onSend={onSend} allowSendWhenEmpty />);

    const sendButton = screen.getByRole('button', { name: 'Enviar mensaje' });
    expect(sendButton).toBeEnabled();
    fireEvent.click(sendButton);

    await waitFor(() => expect(onSend).toHaveBeenCalledWith(''));
  });
});
