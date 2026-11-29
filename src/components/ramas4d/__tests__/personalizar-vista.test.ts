import { describe, it, expect } from 'vitest';
import {
  alternarCapa,
  claveDeVista,
  conColorPersonalizado,
  conColorToken,
  conForma,
  conIcono,
  configuracionDeVista,
  esHexValido,
  quitarColorPersonalizado,
} from '../personalizar-vista';
import { VISTA_DEFECTO, type AlmacenVistas, type VistaConfig } from '@/lib/ramas4d/vistas';

const base = (): VistaConfig => ({
  ...VISTA_DEFECTO,
  capas: [],
  formasPorTipo: {},
  iconosPorTipo: {},
  colores: { tokens: { acento: 'primary' }, personalizados: {} },
});

describe('personalizar-vista · ámbito', () => {
  it('compone la clave por persona o grupo sin perder el id', () => {
    expect(claveDeVista('persona', 'yo')).toBe('persona:yo');
    expect(claveDeVista('grupo', 'astronomia')).toBe('grupo:astronomia');
  });

  it('devuelve la vista guardada y, si no existe, la de fábrica', () => {
    const guardada = { ...base(), plantilla: 'cerebros' };
    const almacen: AlmacenVistas = {
      v: 2,
      vistas: {
        'grupo:astronomia': { ambito: 'grupo', idAmbito: 'astronomia', config: guardada },
      },
    };
    expect(configuracionDeVista(almacen, 'grupo', 'astronomia').plantilla).toBe('cerebros');
    expect(configuracionDeVista(almacen, 'persona', 'yo').plantilla).toBe(VISTA_DEFECTO.plantilla);
  });
});

describe('personalizar-vista · capas', () => {
  it('añade una capa una sola vez y la quita al repetir', () => {
    const conUna = alternarCapa(base(), 'privado');
    expect(conUna.capas).toEqual(['privado']);
    expect(alternarCapa(conUna, 'privado').capas).toEqual([]);
  });

  it('ignora capas vacías y no muta la configuración original', () => {
    const original = base();
    expect(alternarCapa(original, '   ').capas).toEqual([]);
    alternarCapa(original, 'educativo');
    expect(original.capas).toEqual([]);
  });
});

describe('personalizar-vista · formas e iconos', () => {
  it('guarda la forma del tipo y vuelve a automática al elegir auto', () => {
    const conEsfera = conForma(base(), 'neurona', 'esfera');
    expect(conEsfera.formasPorTipo.neurona).toBe('esfera');
    expect(conForma(conEsfera, 'neurona', 'auto').formasPorTipo.neurona).toBeUndefined();
  });

  it('guarda el icono del tipo y lo limpia sin tocar otros tipos', () => {
    const conDos = conIcono(conIcono(base(), 'neurona', 'estrella'), 'archivo', 'archivo');
    expect(conDos.iconosPorTipo).toEqual({ neurona: 'estrella', archivo: 'archivo' });
    expect(conIcono(conDos, 'neurona', 'auto').iconosPorTipo).toEqual({ archivo: 'archivo' });
  });
});

describe('personalizar-vista · colores', () => {
  it('acepta solo hex de 3 o 6 dígitos', () => {
    expect(esHexValido('#10b981')).toBe(true);
    expect(esHexValido('#ABC')).toBe(true);
    expect(esHexValido('10b981')).toBe(false);
    expect(esHexValido('#12345')).toBe(false);
    expect(esHexValido('rgb(1,2,3)')).toBe(false);
  });

  it('cambia y quita el token de un color', () => {
    const conToken = conColorToken(base(), 'acento', 'accent');
    expect(conToken.colores.tokens.acento).toBe('accent');
    expect(conColorToken(conToken, 'acento', '').colores.tokens.acento).toBeUndefined();
  });

  it('guarda el color propio en minúsculas y descarta lo que no es hex', () => {
    const conPropio = conColorPersonalizado(base(), 'acento', '#10B981');
    expect(conPropio.colores.personalizados.acento).toBe('#10b981');
    const original = base();
    expect(conColorPersonalizado(original, 'acento', 'rojo')).toBe(original);
  });

  it('quita solo el color propio indicado', () => {
    const dos = conColorPersonalizado(conColorPersonalizado(base(), 'acento', '#10b981'), 'fondo', '#0a0f1d');
    expect(quitarColorPersonalizado(dos, 'acento').colores.personalizados).toEqual({ fondo: '#0a0f1d' });
  });
});
