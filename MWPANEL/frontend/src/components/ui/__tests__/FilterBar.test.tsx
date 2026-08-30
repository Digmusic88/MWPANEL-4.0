import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { FilterBar } from '../FilterBar';

describe('FilterBar', () => {
  it('llama a onChange al escribir en la búsqueda', () => {
    const onChange = vi.fn();
    render(<FilterBar search={{ value: '', onChange, placeholder: 'Buscar' }} />);
    fireEvent.change(screen.getByPlaceholderText('Buscar'), { target: { value: 'ab' } });
    expect(onChange).toHaveBeenCalledWith('ab');
  });

  it('muestra el botón Limpiar cuando se pasa onClear y lo invoca', () => {
    const onClear = vi.fn();
    render(<FilterBar onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: /limpiar/i }));
    expect(onClear).toHaveBeenCalled();
  });

  it('renderiza los filtros hijos', () => {
    render(<FilterBar><span>filtro-x</span></FilterBar>);
    expect(screen.getByText('filtro-x')).toBeInTheDocument();
  });
});
