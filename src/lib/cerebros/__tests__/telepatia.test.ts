import { describe, it, expect } from 'vitest';
import * as telepatia from '../telepatia';
import type { VinculoTelepatico } from '../telepatia';

function vinculosDe(config: Record<string, unknown>): VinculoTelepatico[] {
  return Array.isArray(config.telepatia) ? (config.telepatia as VinculoTelepatico[]) : [];
}

const vinculoValido: VinculoTelepatico = {
  id: 'v1',
  destino: { tipo: 'cerebro', id: 'b1' },
  alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
  direccion: 'ambas',
  acceso: 'escribir',
  auto: true,
  estado: 'activo',
  creadoEn: '2023-01-01T00:00:00Z',
  expiraEn: null,
  ultimaSync: null
};

describe('validarVinculo', () => {
  it('acepta vinculo válido', () => {
    const r = telepatia.validarVinculo(vinculoValido);
    expect(r.ok).toBe(true);
  });

  it('rechaza no objeto', () => {
    expect(telepatia.validarVinculo(null).ok).toBe(false);
  });

  it('rechaza id vacío', () => {
    const v = { ...vinculoValido, id: '' };
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('rechaza destino tipo inválido', () => {
    const v = { ...vinculoValido, destino: { tipo: 's', id: '1' } } as any;
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('rechaza destino sin tipo', () => {
    const v = { ...vinculoValido, destino: { id: '1' } } as any;
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('rechaza alcance inválido (sin completo)', () => {
    const v = { ...vinculoValido, alcance: { completo: false, memorias: [], carpetas: [], configuraciones: [] } };
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('rechaza alcance no completo sin elementos', () => {
    const v = {
      ...vinculoValido,
      alcance: { completo: false, memorias: [], carpetas: [], configuraciones: [] },
      estado: 'activo' as const
    };
    const result = telepatia.validarVinculo(v);
    expect(result.ok).toBe(false);
  });

  it('acepta alcance no completo con memorias', () => {
    const v: VinculoTelepatico = {
      ...vinculoValido,
      alcance: { completo: false, memorias: ['memory.md'], carpetas: [], configuraciones: [] }
    };
    expect(telepatia.validarVinculo(v).ok).toBe(true);
  });

  it('rechaza configuración fuera de lista', () => {
    const v = {
      ...vinculoValido,
      alcance: { completo: false, memorias: ['m1'], carpetas: [], configuraciones: ['no-existe'] }
    };
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('rechaza fecha ISO inválida', () => {
    const v = { ...vinculoValido, creadoEn: '2023-01-01' };
    expect(telepatia.validarVinculo(v).ok).toBe(false);
  });

  it('acepta tipo de destino grupo/comunidad/pagina', () => {
    const v1 = { ...vinculoValido, destino: { tipo: 'grupo' as const, id: 'g1' } };
    const v2 = { ...vinculoValido, destino: { tipo: 'comunidad' as const, id: 'c1' } };
    const v3 = { ...vinculoValido, destino: { tipo: 'pagina' as const, id: 'p1' } };
    expect(telepatia.validarVinculo(v1).ok).toBe(true);
    expect(telepatia.validarVinculo(v2).ok).toBe(true);
    expect(telepatia.validarVinculo(v3).ok).toBe(true);
  });

  it('acepta tipo de destino cuenta', () => {
    const v = { ...vinculoValido, destino: { tipo: 'cuenta' as const, id: 'ana@ejemplo.org' } };
    expect(telepatia.validarVinculo(v).ok).toBe(true);
  });
});

describe('normalizarVinculos', () => {
  it('devuelve [] para null', () => {
    expect(telepatia.normalizarVinculos(null)).toEqual([]);
  });

  it('devuelve [] para undefined', () => {
    expect(telepatia.normalizarVinculos(undefined)).toEqual([]);
  });

  it('devuelve [] para entrada no objeto', () => {
    expect(telepatia.normalizarVinculos('bad' as any)).toEqual([]);
    expect(telepatia.normalizarVinculos(123 as any)).toEqual([]);
    expect(telepatia.normalizarVinculos([] as any)).toEqual([]);
  });

  it('devuelve [] sin telepatia', () => {
    expect(telepatia.normalizarVinculos({})).toEqual([]);
  });

  it('filtra inválidos', () => {
    const config = { telepatia: [vinculoValido, { id: '' } as any] };
    const res = telepatia.normalizarVinculos(config);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('v1');
  });
});

describe('conVinculo', () => {
  it('añade vínculo', () => {
    const cfg = telepatia.conVinculo({}, vinculoValido);
    expect(vinculosDe(cfg)).toHaveLength(1);
  });

  it('reemplaza por id', () => {
    const v2 = { ...vinculoValido, auto: false };
    const cfg1 = telepatia.conVinculo({}, vinculoValido);
    const cfg2 = telepatia.conVinculo(cfg1, v2);
    expect(vinculosDe(cfg2)).toHaveLength(1);
    expect(vinculosDe(cfg2)[0].auto).toBe(false);
  });
});

describe('sinVinculo', () => {
  it('elimina por id', () => {
    const cfg = { telepatia: [vinculoValido] };
    const out = telepatia.sinVinculo(cfg, 'v1');
    expect(vinculosDe(out)).toHaveLength(0);
  });
});

describe('estaCaducado', () => {
  it('detecta caducidad', () => {
    const v = { ...vinculoValido, expiraEn: '2020-01-01T00:00:00Z' };
    expect(telepatia.estaCaducado(v, Date.now())).toBe(true);
  });

  it('no caduca sin expiraEn', () => {
    expect(telepatia.estaCaducado(vinculoValido, Date.now())).toBe(false);
  });
});

describe('planSincronizacion', () => {
  it('vacío si estado pausado', () => {
    const v = { ...vinculoValido, estado: 'pausado' as const };
    const ops = telepatia.planSincronizacion(v, { archivos: [], prefs: {} }, { archivos: [], prefs: {} });
    expect(ops).toEqual([]);
  });

  it('vacío si caducado', () => {
    const v = { ...vinculoValido, expiraEn: '2000-01-01T00:00:00Z' };
    const ops = telepatia.planSincronizacion(v, { archivos: [], prefs: {} }, { archivos: [], prefs: {} });
    expect(ops).toEqual([]);
  });

  it('sincroniza archivos por updated_at', () => {
    const origen = {
      archivos: [
        { name: 'f1.txt', content: 'c1', updated_at: '2023-01-01T00:00:00Z' },
        { name: 'f2.txt', content: 'c2' }
      ],
      prefs: {} as Record<string, unknown>
    };
    const destino = {
      archivos: [
        { name: 'f1.txt', content: 'old', updated_at: '2022-12-31T00:00:00Z' },
        { name: 'f3.txt', content: 'c3', updated_at: '2023-01-02T00:00:00Z' }
      ],
      prefs: {} as Record<string, unknown>
    };
    const ops = telepatia.planSincronizacion(vinculoValido, origen, destino);
    const archivos = ops.filter(o => o.tipo === 'archivo');
    expect(archivos).toContainEqual({ tipo: 'archivo', nombre: 'f1.txt', de: 'origen', a: 'destino' });
    expect(archivos).toContainEqual({ tipo: 'archivo', nombre: 'f2.txt', de: 'origen', a: 'destino' });
    expect(archivos).toContainEqual({ tipo: 'archivo', nombre: 'f3.txt', de: 'destino', a: 'origen' });
  });

  it('respeta dirección enviar', () => {
    const v = { ...vinculoValido, direccion: 'enviar' as const };
    const origen = { archivos: [{ name: 'a', content: '', updated_at: '2023-01-02T00:00:00Z' }], prefs: {} };
    const destino = { archivos: [{ name: 'a', content: '', updated_at: '2023-01-01T00:00:00Z' }], prefs: {} };
    const ops = telepatia.planSincronizacion(v, origen, destino);
    expect(ops.every(o => o.a === 'destino')).toBe(true);
  });

  it('acceso leer impide destino→origen', () => {
    const v = { ...vinculoValido, acceso: 'leer' as const };
    const origen = { archivos: [{ name: 'a', content: '', updated_at: '2023-01-01T00:00:00Z' }], prefs: {} };
    const destino = { archivos: [{ name: 'a', content: '', updated_at: '2023-01-02T00:00:00Z' }], prefs: {} };
    const ops = telepatia.planSincronizacion(v, origen, destino);
    expect(ops.every(o => o.de !== 'destino')).toBe(true);
  });

  it('respeta alcance memorias', () => {
    const v = {
      ...vinculoValido,
      alcance: { completo: false, memorias: ['keep.txt'], carpetas: [], configuraciones: [] }
    };
    const origen = {
      archivos: [
        { name: 'keep.txt', content: '', updated_at: '2023-01-02T00:00:00Z' },
        { name: 'skip.txt', content: '', updated_at: '2023-01-02T00:00:00Z' }
      ],
      prefs: {}
    };
    const destino = {
      archivos: [{ name: 'keep.txt', content: '', updated_at: '2023-01-01T00:00:00Z' }],
      prefs: {}
    };
    const ops = telepatia.planSincronizacion(v, origen, destino);
    const nombres = ops.filter(o => o.tipo === 'archivo').map(o => o.nombre);
    expect(nombres).toContain('keep.txt');
    expect(nombres).not.toContain('skip.txt');
  });

  it('genera operación carpeta', () => {
    const v = {
      ...vinculoValido,
      alcance: { completo: false, memorias: [], carpetas: ['c1'], configuraciones: [] }
    };
    const ops = telepatia.planSincronizacion(v, { archivos: [], prefs: {} }, { archivos: [], prefs: {} });
    expect(ops.some(o => o.tipo === 'carpeta' && o.nombre === 'c1')).toBe(true);
  });
});

const vinculoBase: VinculoTelepatico = {
  id: 'v-ayuda',
  destino: { tipo: 'cerebro', id: 'b2' },
  alcance: { completo: false, memorias: ['memory.md'], carpetas: [], configuraciones: ['servers'] },
  direccion: 'ambas',
  acceso: 'leer',
  auto: true,
  estado: 'activo',
  creadoEn: '2023-01-01T00:00:00.000Z',
  expiraEn: null,
  ultimaSync: null,
};

describe('destinoEnPalabras', () => {
  it('usa el nombre del cerebro cuando existe', () => {
    expect(telepatia.destinoEnPalabras(vinculoBase, [{ id: 'b2', name: 'Cerebro de viaje' }])).toBe('Cerebro de viaje');
  });

  it('dice que no lo encuentra en vez de inventar un nombre', () => {
    expect(telepatia.destinoEnPalabras(vinculoBase, [])).toContain('no encontrado');
    expect(telepatia.destinoEnPalabras(vinculoBase, [])).toContain('b2');
  });

  it('nombra grupos, comunidades y páginas de misEntidades', () => {
    const grupo = { ...vinculoBase, destino: { tipo: 'grupo', id: 'g1' } } as const;
    const comunidad = { ...vinculoBase, destino: { tipo: 'comunidad', id: 'c1' } } as const;
    const pagina = { ...vinculoBase, destino: { tipo: 'pagina', id: 'p1' } } as const;
    const entidades = [
      { id: 'g1', tipo: 'grupo', nombre: 'Jardín' },
      { id: 'c1', tipo: 'comunidad', nombre: 'Semilla' },
      { id: 'p1', tipo: 'pagina', nombre: 'Diario' },
    ];
    expect(telepatia.destinoEnPalabras(grupo, [], entidades)).toBe('Grupo «Jardín»');
    expect(telepatia.destinoEnPalabras(comunidad, [], entidades)).toBe('Comunidad «Semilla»');
    expect(telepatia.destinoEnPalabras(pagina, [], entidades)).toBe('Página «Diario»');
  });

  it('nombra la cuenta externa por su nombre', () => {
    const cuenta = { ...vinculoBase, destino: { tipo: 'cuenta', id: 'ana@ejemplo.org' } } as const;
    expect(telepatia.destinoEnPalabras(cuenta)).toBe('Cuenta externa «ana@ejemplo.org»');
  });
});

describe('alcanceResumido', () => {
  it('dice cerebro completo', () => {
    expect(telepatia.alcanceResumido({ completo: true, memorias: [], carpetas: [], configuraciones: [] })).toBe('Cerebro completo');
  });

  it('cuenta memorias, carpetas y configuraciones reales', () => {
    expect(telepatia.alcanceResumido(vinculoBase.alcance)).toBe('1 memoria, 1 configuración');
    expect(telepatia.alcanceResumido({ completo: false, memorias: ['a', 'b'], carpetas: ['r1'], configuraciones: [] })).toBe('2 memorias, 1 carpeta');
  });

  it('avisa si no se eligió nada', () => {
    expect(telepatia.alcanceResumido({ completo: false, memorias: [], carpetas: [], configuraciones: [] })).toBe('Nada seleccionado');
  });
});

describe('palabras de dirección y acceso', () => {
  it('traduce las tres direcciones', () => {
    expect(telepatia.direccionEnPalabras('enviar')).toBe('Enviar desde este cerebro');
    expect(telepatia.direccionEnPalabras('recibir')).toBe('Recibir en este cerebro');
    expect(telepatia.direccionEnPalabras('ambas')).toBe('En ambas direcciones');
  });

  it('traduce el acceso', () => {
    expect(telepatia.accesoEnPalabras('leer')).toBe('Solo lectura');
    expect(telepatia.accesoEnPalabras('escribir')).toBe('Lectura y escritura');
  });
});

describe('estadoConMotivo', () => {
  const ahora = Date.parse('2026-06-01T12:00:00.000Z');

  it('activo sin sincronizar lo dice sin inventar una fecha', () => {
    expect(telepatia.estadoConMotivo(vinculoBase, ahora)).toEqual({
      estado: 'activo',
      motivo: 'Activo; todavía no se ha sincronizado.',
    });
  });

  it('pausado y pendiente explican el motivo', () => {
    expect(telepatia.estadoConMotivo({ ...vinculoBase, estado: 'pausado' }, ahora).motivo).toContain('Pausado');
    expect(telepatia.estadoConMotivo({ ...vinculoBase, estado: 'pendiente' }, ahora).motivo).toContain('Esperando');
  });

  it('caducado gana al estado guardado', () => {
    const v = { ...vinculoBase, expiraEn: '2026-05-01T00:00:00.000Z' };
    const r = telepatia.estadoConMotivo(v, ahora);
    expect(r.estado).toBe('caducado');
    expect(r.motivo).toContain('Caducó');
  });

  it('con última sincronización la muestra', () => {
    const v = { ...vinculoBase, ultimaSync: '2026-06-01T10:30:00.000Z' };
    expect(telepatia.estadoConMotivo(v, ahora).motivo).toContain('última sincronización');
  });

  it('una fecha ilegible es "sin medida", nunca un cero', () => {
    const v = { ...vinculoBase, ultimaSync: 'no-es-fecha' };
    expect(telepatia.estadoConMotivo(v, ahora).motivo).toContain('sin medida');
  });
});

describe('etiquetaConfiguracion', () => {
  it('traduce las claves del contrato', () => {
    expect(telepatia.etiquetaConfiguracion('servers')).toBe('Servidores');
    expect(telepatia.etiquetaConfiguracion('includes.personalities')).toBe('Personalidades incluidas');
  });

  it('devuelve la clave si no la conoce', () => {
    expect(telepatia.etiquetaConfiguracion('otra')).toBe('otra');
  });
});

describe('clavesDeAlcance', () => {
  it('con el cerebro completo comparte todas las configuraciones', () => {
    const v = { ...vinculoBase, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } };
    expect(telepatia.clavesDeAlcance(v)).toEqual([...telepatia.CONFIGURACIONES_TELEPATIA]);
  });

  it('con alcance elegido comparte solo las elegidas', () => {
    expect(telepatia.clavesDeAlcance(vinculoBase)).toEqual(['servers']);
  });

  it('no inventa configuraciones que no están en la lista del contrato', () => {
    const v = {
      ...vinculoBase,
      alcance: { completo: false, memorias: [], carpetas: [], configuraciones: ['servers'] }
    };
    for (const clave of telepatia.clavesDeAlcance(v)) {
      expect(telepatia.CONFIGURACIONES_TELEPATIA).toContain(clave as (typeof telepatia.CONFIGURACIONES_TELEPATIA)[number]);
    }
  });
});

describe('esConfiguracionDelCerebro', () => {
  it('las personalidades incluidas viven en el cerebro, no en el aparato', () => {
    expect(telepatia.esConfiguracionDelCerebro('includes.personalities')).toBe(true);
    expect(telepatia.esConfiguracionDelCerebro('servers')).toBe(false);
  });
});

describe('ambitoExterno', () => {
  it('el cerebro completo se comparte como cerebro', () => {
    const v = { ...vinculoBase, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'cerebro', ambitoId: 'b1' });
  });

  it('una sola memoria se comparte como memoria', () => {
    const v = {
      ...vinculoBase,
      alcance: { completo: false, memorias: ['memory.md'], carpetas: [], configuraciones: [] }
    };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'memoria', ambitoId: 'memory.md' });
  });

  it('una sola carpeta se comparte como carpeta', () => {
    const v = {
      ...vinculoBase,
      alcance: { completo: false, memorias: [], carpetas: ['c1'], configuraciones: [] }
    };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'carpeta', ambitoId: 'c1' });
  });

  it('varias cosas juntas se comparten como cerebro', () => {
    const v = {
      ...vinculoBase,
      alcance: { completo: false, memorias: ['a', 'b'], carpetas: [], configuraciones: [] }
    };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'cerebro', ambitoId: 'b1' });
  });
});