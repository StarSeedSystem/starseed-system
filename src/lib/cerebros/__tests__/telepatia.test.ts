import { describe, it, expect } from 'vitest';
import * as telepatia from '../telepatia';

describe('telepatia', () => {
  describe('validarVinculo', () => {
    const valido = {
      destino: { tipo: 'cerebro', id: 'c1' },
      alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
      configuraciones: { servers: {} },
      fechaCreacion: '2023-01-01T00:00:00Z',
      fechaCaducidad: '2024-01-01T00:00:00Z'
    };

    it('rechaza no-objeto', () => {
      const r = telepatia.validarVinculo(null);
      expect(r.ok).toBe(false);
    });

    it('rechaza destino faltante', () => {
      const r = telepatia.validarVinculo({ alcance: { completo: true }, configuraciones: {} });
      expect(r.ok).toBe(false);
    });

    it('rechaza tipo o id vacío', () => {
      const r1 = telepatia.validarVinculo({ ...valido, destino: { tipo: '', id: '1' } });
      const r2 = telepatia.validarVinculo({ ...valido, destino: { tipo: 'cerebro', id: '' } });
      expect(r1.ok && r2.ok).toBe(false);
    });

    it('acepta vinculo válido', () => {
      const r = telepatia.validarVinculo(valido);
      if (!r.ok) throw new Error('Debería haber aceptado');
      expect(r.vinculo).toEqual(valido);
    });
  });

  describe('normalizarVinculos', () => {
    it('devuelve [] para null/undefined o sin telepatia', () => {
      expect(telepatia.normalizarVinculos(null)).toEqual([]);
      expect(telepatia.normalizarVinculos(undefined)).toEqual([]);
      expect(telepatia.normalizarVinculos({})).toEqual([]);
    });

    it('filtra vinculos inválidos', () => {
      const config = {
        telepatia: [
          { destino: { tipo: 'cerebro', id: '1' }, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] }, configuraciones: {}, fechaCreacion: '2023-01-01T00:00:00Z', fechaCaducidad: '2024-01-01T00:00:00Z' },
          { destino: { tipo: '', id: '2' }, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] }, configuraciones: {}, fechaCreacion: '2023-01-01T00:00:00Z', fechaCaducidad: '2024-01-01T00:00:00Z' }
        ]
      };
      const res = telepatia.normalizarVinculos(config);
      expect(res.length).toBe(1);
      expect(res[0].destino.id).toBe('1');
    });
  });

  describe('conVinculo', () => {
    const vinculo = {
      destino: { tipo: 'cerebro', id: '1' },
      alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
      configuraciones: { servers: {} },
      fechaCreacion: '2023-01-01T00:00:00Z',
      fechaCaducidad: '2024-01-01T00:00:00Z'
    };

    it('añade a config vacío', () => {
      const r = telepatia.conVinculo({}, vinculo);
      expect(r.telepatia).toEqual([vinculo]);
    });

    it('reemplaza vinculo existente por id', () => {
      const existente = { ...vinculo, destino: { tipo: 'cerebro', id: '1' } };
      const nuevo = { ...vinculo, destino: { tipo: 'cerebro', id: '1' }, configuraciones: { skills: {} } };
      const config = { telepatia: [existente] };
      const r = telepatia.conVinculo(config, nuevo);
      expect(r.telepatia).toHaveLength(1);
      expect((r.telepatia as telepatia.VinculoTelepatico[]).at(0)).toEqual(nuevo);
    });

    it('añade cuando el id no existe', () => {
      const existente = { ...vinculo, destino: { tipo: 'cerebro', id: '1' } };
      const nuevo = { ...vinculo, destino: { tipo: 'cerebro', id: '2' } };
      const config = { telepatia: [existente] };
      const r = telepatia.conVinculo(config, nuevo);
      expect((r.telepatia as telepatia.VinculoTelepatico[])).toHaveLength(2);
      expect((r.telepatia as telepatia.VinculoTelepatico[])).toContainEqual(existente);
      expect((r.telepatia as telepatia.VinculoTelepatico[])).toContainEqual(nuevo);
    });
  });

  describe('sinVinculo', () => {
    const vinculo = {
      destino: { tipo: 'cerebro', id: '1' },
      alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
      configuraciones: { servers: {} },
      fechaCreacion: '2023-01-01T00:00:00Z',
      fechaCaducidad: '2024-01-01T00:00:00Z'
    };

    it('elimina por id', () => {
      const config = { telepatia: [vinculo] };
      const r = telepatia.sinVinculo(config, '1');
      expect((r.telepatia as telepatia.VinculoTelepatico[])).toEqual([]);
    });

    it('hace nada si id no existe', () => {
      const config = { telepatia: [vinculo] };
      const r = telepatia.sinVinculo(config, '2');
      expect((r.telepatia as telepatia.VinculoTelepatico[])).toEqual([vinculo]);
    });

    it('devuelve config sin cambios si no tiene telepatia', () => {
      const config = { foo: 'bar' };
      const r = telepatia.sinVinculo(config, '1');
      expect(r).toEqual(config);
    });
  });

  describe('estaCaducado', () => {
    const vinculo = {
      destino: { tipo: 'cerebro', id: '1' },
      alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
      configuraciones: { servers: {} },
      fechaCreacion: '2023-01-01T00:00:00Z',
      fechaCaducidad: '2023-01-02T00:00:00Z'
    };

    it('devuelve true si vencido', () => {
      const ahora = new Date('2023-01-03T00:00:00Z').getTime();
      expect(telepatia.estaCaducado(vinculo, ahora)).toBe(true);
    });

    it('devuelve false si no vencido', () => {
      const ahora = new Date('2023-01-01T12:00:00Z').getTime();
      expect(telepatia.estaCaducado(vinculo, ahora)).toBe(false);
    });
  });

  describe('planSincronizacion', () => {
    const vinculo = {
      destino: { tipo: 'cerebro', id: '1' },
      alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] },
      configuraciones: { servers: {}, skills: {} },
      fechaCreacion: '2023-01-01T00:00:00Z',
      fechaCaducidad: '2030-01-01T00:00:00Z'
    };

    it('devuelve [] para vinculo vencido', () => {
      const vencido = { ...vinculo, fechaCaducidad: '2023-01-02T00:00:00Z' };
      const origen = { archivos: [], prefs: {} };
      const destino = { archivos: [], prefs: {} };
      expect(telepatia.planSincronizacion(vencido, origen, destino)).toEqual([]);
    });

    it('maneja alcance completo', () => {
      const origen = {
        archivos: [
          { name: 'f1.txt', content: 'c1', updated_at: '2023-01-01T00:00:00Z' },
          { name: 'f2.txt', content: 'c2' }
        ],
        prefs: { servers: { v: 'o' }, skills: { v: 'o' } }
      };
      const destino = {
        archivos: [
          { name: 'f1.txt', content: 'c1-old', updated_at: '2022-12-31T00:00:00Z' },
          { name: 'f3.txt', content: 'c3', updated_at: '2023-01-02T00:00:00Z' }
        ],
        prefs: { servers: { v: 'd' }, skills: { v: 'd' } }
      };
      const res = telepatia.planSincronizacion(vinculo, origen, destino);
      const opsArchivo = res.filter(op => op.tipo === 'archivo');
      expect(opsArchivo.length).toBeGreaterThanOrEqual(3);
    });
  });
});

const vinculoBase: telepatia.VinculoTelepatico = {
  id: 'v-ayuda',
  destino: { tipo: 'cerebro', id: 'b2' },
  alcance: { completo: false, memorias: ['memory.md'], carpetas: [], configuraciones: ['servers'] },
  configuraciones: {},
  fechaCreacion: '2023-01-01T00:00:00.000Z',
  fechaCaducidad: '2024-01-01T00:00:00.000Z',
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
    const grupo = { ...vinculoBase, destino: { tipo: 'grupo', id: 'g1' } };
    const comunidad = { ...vinculoBase, destino: { tipo: 'comunidad', id: 'c1' } };
    const pagina = { ...vinculoBase, destino: { tipo: 'pagina', id: 'p1' } };
    const entidades = [
      { id: 'g1', tipo: 'grupo', nombre: 'Jardín' },
      { id: 'c1', tipo: 'comunidad', nombre: 'Semilla' },
      { id: 'p1', tipo: 'pagina', nombre: 'Diario' },
    ];
    expect(telepatia.destinoEnPalabras(grupo, [], entidades)).toBe('Grupo «Jardín»');
    expect(telepatia.destinoEnPalabras(comunidad, [], entidades)).toBe('Comunidad «Semilla»');
    expect(telepatia.destinoEnPalabras(pagina, [], entidades)).toBe('Página «Diario»');
  });

  it('nombra la cuenta externa por su id', () => {
    const cuenta = { ...vinculoBase, destino: { tipo: 'cuenta', id: 'ana@ejemplo.org' } };
    expect(telepatia.destinoEnPalabras(cuenta)).toBe('Cuenta externa «ana@ejemplo.org»');
  });
});

describe('alcanceResumido', () => {
  it('dice cerebro completo', () => {
    expect(telepatia.alcanceResumido({ completo: true, memorias: [], carpetas: [], configuraciones: [] })).toBe('Cerebro completo');
  });

  it('cuenta memorias, carpetas y configuraciones reales', () => {
    const alcance: telepatia.AlcanceTelepatia = { completo: false, memorias: ['memory.md'], configuraciones: ['servers'], carpetas: [] };
    expect(telepatia.alcanceResumido(alcance)).toBe('1 memoria, 1 configuración');
    expect(telepatia.alcanceResumido({ completo: false, memorias: ['a', 'b'], carpetas: ['r1'], configuraciones: [] })).toBe('2 memorias, 1 carpeta');
  });

  it('avisa si no se eligió nada', () => {
    expect(telepatia.alcanceResumido({ completo: false, memorias: [], carpetas: [], configuraciones: [] })).toBe('Nada seleccionado');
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

describe('esConfiguracionDelCerebro', () => {
  it('las personalidades incluidas viven en el cerebro, no en el aparato', () => {
    expect(telepatia.esConfiguracionDelCerebro('includes.personalities')).toBe(true);
    expect(telepatia.esConfiguracionDelCerebro('servers')).toBe(false);
  });
});

describe('clavesDeAlcance', () => {
  it('con el cerebro completo comparte todas las configuraciones', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } };
    expect(telepatia.clavesDeAlcance(v)).toEqual([...telepatia.CONFIGURACIONES_TELEPATIA]);
  });

  it('con alcance elegido comparte solo las elegidas', () => {
    expect(telepatia.clavesDeAlcance(vinculoBase)).toEqual(['servers']);
  });

  it('no inventa configuraciones que no están en la lista del contrato', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: false, memorias: [], carpetas: [], configuraciones: ['servers'] } };
    for (const clave of telepatia.clavesDeAlcance(v)) {
      expect(telepatia.CONFIGURACIONES_TELEPATIA).toContain(clave as (typeof telepatia.CONFIGURACIONES_TELEPATIA)[number]);
    }
  });
});

describe('ambitoExterno', () => {
  it('el cerebro completo se comparte como cerebro', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'cerebro', ambitoId: 'b1' });
  });

  it('una sola memoria se comparte como memoria', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: false, memorias: ['memory.md'], carpetas: [], configuraciones: [] } };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'memoria', ambitoId: 'memory.md' });
  });

  it('una sola carpeta se comparte como carpeta', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: false, memorias: [], carpetas: ['c1'], configuraciones: [] } };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'carpeta', ambitoId: 'c1' });
  });

  it('varias cosas juntas se comparten como cerebro', () => {
    const v: telepatia.VinculoTelepatico = { ...vinculoBase, alcance: { completo: false, memorias: ['a', 'b'], carpetas: [], configuraciones: [] } };
    expect(telepatia.ambitoExterno(v, 'b1')).toEqual({ ambitoTipo: 'cerebro', ambitoId: 'b1' });
  });
});

describe('estadoConMotivo', () => {
  const ahora = Date.parse('2026-06-01T12:00:00.000Z');

  it('activo sin sincronizar lo dice sin inventar una fecha', () => {
    const v: telepatia.VinculoTelepatico = {
      ...vinculoBase,
      fechaCaducidad: '2030-01-01T00:00:00.000Z',
    };
    const result = telepatia.estadoConMotivo(v, ahora);
    expect(result.estado).toBe('activo');
    expect(result.motivo).toContain('todavía no se ha sincronizado');
  });

  it('caducado gana al estado guardado', () => {
    const v: telepatia.VinculoTelepatico = {
      ...vinculoBase,
      fechaCaducidad: '2026-05-01T00:00:00.000Z',
    };
    const result = telepatia.estadoConMotivo(v, ahora);
    expect(result.estado).toBe('caducado');
    expect(result.motivo).toContain('Caducó');
  });
});

describe('direccionEnPalabras', () => {
  it('traduce las tres direcciones', () => {
    expect(telepatia.direccionEnPalabras('enviar')).toBe('Enviar desde este cerebro');
    expect(telepatia.direccionEnPalabras('recibir')).toBe('Recibir en este cerebro');
    expect(telepatia.direccionEnPalabras('ambas')).toBe('En ambas direcciones');
  });

  it('maneja undefined', () => {
    expect(telepatia.direccionEnPalabras(undefined)).toBe('Sin dirección');
  });
});

describe('accesoEnPalabras', () => {
  it('traduce el acceso', () => {
    expect(telepatia.accesoEnPalabras('leer')).toBe('Solo lectura');
    expect(telepatia.accesoEnPalabras('escribir')).toBe('Lectura y escritura');
  });

  it('maneja undefined', () => {
    expect(telepatia.accesoEnPalabras(undefined)).toBe('Sin acceso definido');
  });
});