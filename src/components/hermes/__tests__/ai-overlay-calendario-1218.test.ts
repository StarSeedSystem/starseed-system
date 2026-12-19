import { describe, it, expect } from 'vitest';
import { destinoDeOrden } from '../ai-overlay';

describe('ai-overlay 1218: órdenes de voz/texto abren la app Calendario', () => {
  it('«abre calendario» navega a /calendario', () => {
    expect(destinoDeOrden('abre calendario')).toEqual({ path: '/calendario', label: 'Calendario' });
  });

  it('«ve a sincrómetro» navega a /calendario', () => {
    expect(destinoDeOrden('ve a sincrómetro')).toEqual({ path: '/calendario', label: 'Calendario' });
  });

  it('«sincrometro» sin tilde también abre /calendario', () => {
    expect(destinoDeOrden('navega al sincrometro')).toEqual({ path: '/calendario', label: 'Calendario' });
  });

  it('nunca manda la orden al calendario antiguo del Hub', () => {
    expect(destinoDeOrden('abre calendario')?.path).not.toBe('/hub?tab=calendar');
    expect(destinoDeOrden('abre sincrómetro')?.path).not.toBe('/hub?tab=calendar');
  });

  it('ignora textos sin orden de navegación', () => {
    expect(destinoDeOrden('calendario')).toBeNull();
    expect(destinoDeOrden('recuerda que el calendario es rojo')).toBeNull();
  });
});
