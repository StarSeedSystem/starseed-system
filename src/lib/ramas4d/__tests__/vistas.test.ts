import { describe, it, expect, vi } from 'vitest';
import { validarVariacionPublica } from '../../variaciones/fuentes';
import { adaptadorDe } from '../../variaciones/familias';
import '../../variaciones/adaptadores';
import { SYNCED_KEYS, isNeverSyncedKey } from '../../settings-sync';
import {
  CLAVE_VISTAS,
  EVENTO_VISTAS,
  VISTA_DEFECTO,
  compartirVista,
  configuracionPublica,
  guardarVista,
  leerAlmacen,
  migrarAlmacen,
  normalizarConfig,
  permisoValido,
  serializarAlmacen,
  variacionDesdeVista,
} from '../vistas';

/** Monta un `window` mínimo en memoria: almacén local y eventos, sin tocar disco. */
function conVentana() {
  const datos: Record<string, string> = {};
  const eventos: string[] = [];
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (clave: string) => datos[clave] ?? null,
      setItem: (clave: string, valor: string) => { datos[clave] = valor; },
    },
    dispatchEvent: (evento: Event) => { eventos.push(evento.type); return true; },
  });
  return { datos, eventos, restaurar: () => vi.unstubAllGlobals() };
}

describe('vistas de Ramas 4D · guardado', () => {
  it('guarda por persona y por grupo bajo la clave del OS y avisa al sincronizador', () => {
    const { datos, eventos, restaurar } = conVentana();
    try {
      guardarVista({ ambito: 'grupo', idAmbito: 'sangha', config: VISTA_DEFECTO });
      guardarVista({ ambito: 'persona', idAmbito: 'maggasukha', config: { ...VISTA_DEFECTO, fondo: 'aurora' } });

      const almacen = JSON.parse(datos[CLAVE_VISTAS]);
      expect(almacen.v).toBe(2);
      expect(Object.keys(almacen.vistas).sort()).toEqual(['grupo:sangha', 'persona:maggasukha']);
      expect(almacen.vistas['persona:maggasukha'].config.fondo).toBe('aurora');
      expect(eventos).toEqual([EVENTO_VISTAS, EVENTO_VISTAS]);
    } finally {
      restaurar();
    }
  });

  it('devuelve un almacén vacío cuando no hay nada guardado o el JSON está roto', () => {
    const { datos, restaurar } = conVentana();
    try {
      expect(leerAlmacen()).toEqual({ v: 2, vistas: {} });
      datos[CLAVE_VISTAS] = '{no es json';
      expect(leerAlmacen()).toEqual({ v: 2, vistas: {} });
    } finally {
      restaurar();
    }
  });

  it('sin ventana (SSR) no lanza y devuelve un almacén vacío', () => {
    expect(leerAlmacen()).toEqual({ v: 2, vistas: {} });
  });
});

describe('vistas de Ramas 4D · migración de versiones', () => {
  it('migra una vista v1: traduce colorTema a token de acento y sonido a sonidoEspacial', () => {
    const almacen = migrarAlmacen({
      v: 1,
      vistas: {
        'persona:maggasukha': {
          plantilla: 'cerebros',
          perspectiva: 'grupo',
          colorTema: 'primary',
          sonido: true,
          fisica: { gravedad: 0.8, distancia: 12 },
        },
      },
    });

    const vista = almacen.vistas['persona:maggasukha'];
    expect(almacen.v).toBe(2);
    expect(vista.ambito).toBe('persona');
    expect(vista.config.plantilla).toBe('cerebros');
    expect(vista.config.perspectiva).toBe('grupo');
    expect(vista.config.colores.tokens.acento).toBe('primary');
    expect(vista.config.sonidoEspacial.activo).toBe(true);
    expect(vista.config.fisica.distancia).toBe(12);
    expect(vista.config.fisica.velocidad).toBe(1);
  });

  it('saca el ámbito y el id de la clave cuando la vista antigua no los trae', () => {
    const { vistas } = migrarAlmacen({ v: 1, vistas: { 'grupo:sangha': { plantilla: 'politica' } } });

    expect(vistas['grupo:sangha']).toMatchObject({ ambito: 'grupo', idAmbito: 'sangha' });
  });

  it('una vista v2 se conserva al serializar y volver a migrar', () => {
    const original = migrarAlmacen({
      v: 2,
      vistas: {
        'grupo:sangha': {
          ambito: 'grupo',
          idAmbito: 'sangha',
          config: { plantilla: 'politica', etiquetas: { visibles: false, tamano: 2, estilo: 'destacada' } },
        },
      },
    });

    const recuperado = migrarAlmacen(JSON.parse(serializarAlmacen(original)));
    expect(recuperado).toEqual(original);
    expect(recuperado.vistas['grupo:sangha'].config.etiquetas.estilo).toBe('destacada');
  });

  it('ante un valor ausente devuelve un almacén vacío y la vista de fábrica', () => {
    expect(migrarAlmacen(null)).toEqual({ v: 2, vistas: {} });
    expect(VISTA_DEFECTO.plantilla).toBe('educacion');
    expect(VISTA_DEFECTO.fisica.velocidad).toBeGreaterThan(0);
  });
});

describe('vistas de Ramas 4D · saneamiento de la configuración', () => {
  it('descarta tipos rotos y acota los valores fuera de rango', () => {
    const config = normalizarConfig({
      plantilla: '',
      capas: ['ia', 7, null],
      fisica: { gravedad: 'alta', velocidad: -3 },
      sonidoEspacial: { volumen: 9 },
    });

    expect(config.plantilla).toBe('educacion');
    expect(config.capas).toEqual(['ia']);
    expect(config.fisica.gravedad).toBe(0.5);
    expect(config.fisica.velocidad).toBe(-3);
    expect(config.sonidoEspacial.volumen).toBe(1);
  });

  it('solo acepta colores personalizados hexadecimales, no CSS arbitrario', () => {
    const config = normalizarConfig({
      colores: { personalizados: { corto: '#0af', seis: '#00aaff', css: 'red', url: 'url(x)', raro: '#12' } },
    });

    expect(config.colores.personalizados).toEqual({ corto: '#0af', seis: '#00aaff' });
  });

  it('solo acepta nombres de token del tema, no expresiones CSS', () => {
    const config = normalizarConfig({
      colores: { tokens: { acento: 'chart-1', arista: 'primary)), url(x', fondo: 'red;' } },
    });

    expect(config.colores.tokens).toEqual({ acento: 'chart-1' });
  });

  it('no arrastra claves ajenas a la configuración (referencias ni contenido)', () => {
    const config = normalizarConfig({ ...VISTA_DEFECTO, ref: '/privado/memoria', contenido: 'secreto', idAmbito: 'otra-persona' });

    expect(config).not.toHaveProperty('ref');
    expect(config).not.toHaveProperty('contenido');
    expect(config).not.toHaveProperty('idAmbito');
  });
});

describe('vistas de Ramas 4D · compartir con permiso', () => {
  it('solo comparte la configuración, nunca el ámbito ni datos privados', () => {
    const config = normalizarConfig({ ...VISTA_DEFECTO, ref: '/privado', contenido: 'secreto', idAmbito: 'otra-persona' });

    const compartida = compartirVista(config, 'grupo');
    expect(compartida?.permiso).toBe('grupo');
    expect(compartida?.config).toEqual(configuracionPublica(config));
    expect(compartida?.config).not.toHaveProperty('ref');
    expect(compartida?.config).not.toHaveProperty('contenido');
    expect(compartida?.config).not.toHaveProperty('idAmbito');
  });

  it('rechaza permisos que no existen', () => {
    expect(permisoValido('publico')).toBe(true);
    expect(permisoValido('privado')).toBe(false);
    expect(compartirVista(VISTA_DEFECTO, 'privado')).toBeNull();
  });

  it('exporta la vista como variación pública válida y sin datos privados', () => {
    const variacion = variacionDesdeVista(VISTA_DEFECTO, 'Vista cristal', 'maggasukha');

    expect(validarVariacionPublica(variacion)).toBe(true);
    expect(variacion.elemento).toBe('vista:ramas4d');
    expect(variacion.familia).toBe('ramas4d');
    expect(variacion.payload).toEqual(VISTA_DEFECTO);
    expect(JSON.stringify(variacion)).not.toContain('/privado');
  });
});

describe('vistas de Ramas 4D · cuenta y registro de variaciones', () => {
  it('las vistas viajan con la cuenta', () => {
    expect(SYNCED_KEYS as readonly string[]).toContain(CLAVE_VISTAS);
    expect(isNeverSyncedKey(CLAVE_VISTAS)).toBe(false);
  });

  it('el adaptador valida la vista exportada y quita lo ajeno', () => {
    const adaptador = adaptadorDe('vista:ramas4d');
    const valida = adaptador?.validar({ ...VISTA_DEFECTO, ref: '/privado' });
    expect(valida).toEqual({ ok: true, payload: VISTA_DEFECTO });
    expect(adaptador?.validar('texto')?.ok).toBe(false);
    expect(adaptador?.validar({ ...VISTA_DEFECTO, perspectiva: 'otra' })?.ok).toBe(false);
  });

  it('captura, aplica y deshace la vista propia', () => {
    const { restaurar } = conVentana();
    try {
      const adaptador = adaptadorDe('vista:ramas4d');
      guardarVista({ ambito: 'persona', idAmbito: 'yo', config: VISTA_DEFECTO });
      const cambio = adaptador?.aplicar('vista:ramas4d', { ...VISTA_DEFECTO, fondo: 'aurora' });
      expect(adaptador?.capturar('vista:ramas4d')).toMatchObject({ fondo: 'aurora' });
      cambio?.deshacer();
      expect(adaptador?.capturar('vista:ramas4d')).toMatchObject({ fondo: 'noche' });
      expect(adaptador?.capturar('vista:otra')).toBeNull();
    } finally {
      restaurar();
    }
  });
});
