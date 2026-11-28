import { describe, it, expect } from 'vitest';
import {
  construirGrafoIA,
  filtroPorCerebro,
  filtroPorGrupo,
  filtroPorEstado,
  entidadesActivas,
  huecosIA,
  type EntradaPlantillaIA,
  type EntidadIA,
  type LlamadaIA,
  type PlantillaIA,
} from '../plantillas/ia';

function entidad(parcial: Partial<EntidadIA> & Pick<EntidadIA, 'id' | 'titulo' | 'tipo' | 'ref' | 'alcance' | 'dueno'>): EntidadIA {
  return {
    ...parcial,
  };
}

function llamada(parcial: Partial<LlamadaIA> & Pick<LlamadaIA, 'de' | 'a' | 't' | 'tipo'>): LlamadaIA {
  return {
    intensidad: 0.7,
    ...parcial,
  };
}

describe('huecosIA', () => {
  it('señala ausencia de Astraura en el centro', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'a1', titulo: 'Agente 1', tipo: 'agente', ref: '/a1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1' }),
      ],
      llamadas: [],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'astraura-ausente')).toBe(true);
  });

  it('señala entidades sin referencia', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'a1', titulo: 'Agente roto', tipo: 'agente', ref: '   ', alcance: 'privado', dueno: 'u1', cerebroId: 'c1' }),
      ],
      llamadas: [],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.entidadId === 'a1' && h.motivo === 'entidad-sin-ref')).toBe(true);
  });

  it('señala agentes sin cerebro asignado', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'a1', titulo: 'Agente sin cerebro', tipo: 'agente', ref: '/a1', alcance: 'privado', dueno: 'u1' }),
      ],
      llamadas: [],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.entidadId === 'a1' && h.motivo === 'agente-sin-cerebro')).toBe(true);
  });

  it('señala llamadas que referencian entidades inexistentes', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'a1', titulo: 'Agente 1', tipo: 'agente', ref: '/a1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1' }),
      ],
      llamadas: [llamada({ de: 'a1', a: 'inexistente', t: 1000, tipo: 'sincroniza' })],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'llamada-huerfana')).toBe(true);
  });

  it('señala habilidades sin conectores disponibles', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'h1', titulo: 'Habilidad sola', tipo: 'habilidad', ref: '/h1', alcance: 'privado', dueno: 'u1' }),
      ],
      llamadas: [],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.entidadId === 'h1' && h.motivo === 'habilidad-sin-conector')).toBe(true);
  });

  it('no marca hueco de habilidad si hay conectores', () => {
    const entrada: EntradaPlantillaIA = {
      ahora: 1000,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'h1', titulo: 'Habilidad', tipo: 'habilidad', ref: '/h1', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'c1', titulo: 'Conector', tipo: 'conector', ref: '/c1', alcance: 'privado', dueno: 'u1' }),
      ],
      llamadas: [],
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'habilidad-sin-conector')).toBe(false);
  });
});

describe('construirGrafoIA', () => {
  const ahora = 5000;
  const entradaBase: EntradaPlantillaIA = {
    ahora,
    entidades: [
      entidad({ id: 'ast', titulo: 'Astraura Central', tipo: 'astraura', ref: '/astraura', alcance: 'privado', dueno: 'u1' }),
      entidad({ id: 'ag1', titulo: 'Agente Alfa', tipo: 'agente', ref: '/agentes/alfa', alcance: 'privado', dueno: 'u1', cerebroId: 'cerebro-1', estado: 'activo', peso: 0.9 }),
      entidad({ id: 'ag2', titulo: 'Agente Beta', tipo: 'agente', ref: '/agentes/beta', alcance: 'privado', dueno: 'u1', cerebroId: 'cerebro-2', estado: 'esperando', peso: 0.6 }),
      entidad({ id: 'bot1', titulo: 'Bot Gamma', tipo: 'bot', ref: '/bots/gamma', alcance: 'grupo', dueno: 'u1', grupoId: 'grupo-1', estado: 'activo', peso: 0.8 }),
      entidad({ id: 'hab1', titulo: 'Habilidad Voz', tipo: 'habilidad', ref: '/habilidades/voz', alcance: 'publico', dueno: 'u1' }),
      entidad({ id: 'con1', titulo: 'Conector Telegram', tipo: 'conector', ref: '/conectores/telegram', alcance: 'publico', dueno: 'u1' }),
    ],
    llamadas: [
      llamada({ de: 'ag1', a: 'hab1', t: ahora - 1000, tipo: 'usa', intensidad: 0.8 }),
      llamada({ de: 'ag2', a: 'con1', t: ahora - 500, tipo: 'sincroniza', intensidad: 0.9 }),
      llamada({ de: 'bot1', a: 'con1', t: ahora - 200, tipo: 'senal', intensidad: 0.7 }),
    ],
  };

  it('crea nodos de cada tipo con capas y etiquetas correctas', () => {
    const resultado = construirGrafoIA(entradaBase);

    expect(resultado.grafo.nodos.has('ia:ast')).toBe(true);
    const ast = resultado.grafo.nodos.get('ia:ast')!;
    expect(ast.tipo).toBe('astraura');
    expect(ast.capas).toContain('ia');
    expect(ast.capas).toContain('astraura');
    expect(ast.capas).toContain('nucleo');
    expect(ast.peso).toBe(1.0);

    expect(resultado.grafo.nodos.has('ia:ag1')).toBe(true);
    const ag1 = resultado.grafo.nodos.get('ia:ag1')!;
    expect(ag1.tipo).toBe('agente');
    expect(ag1.capas).toContain('cerebro:cerebro-1');
    expect(ag1.etiquetas).toContain('activo');
    expect(ag1.peso).toBe(0.9);

    expect(resultado.grafo.nodos.has('ia:bot1')).toBe(true);
    const bot1 = resultado.grafo.nodos.get('ia:bot1')!;
    expect(bot1.tipo).toBe('bot');
    expect(bot1.capas).toContain('grupo:grupo-1');
    expect(bot1.etiquetas).toContain('activo');

    expect(resultado.grafo.nodos.has('ia:hab1')).toBe(true);
    const hab1 = resultado.grafo.nodos.get('ia:hab1')!;
    expect(hab1.tipo).toBe('habilidad');
    expect(hab1.capas).toContain('luna');

    expect(resultado.grafo.nodos.has('ia:con1')).toBe(true);
    const con1 = resultado.grafo.nodos.get('ia:con1')!;
    expect(con1.tipo).toBe('conector');
    expect(con1.capas).toContain('luna');
  });

  it('conecta Astraura con agentes, bots, habilidades y conectores', () => {
    const resultado = construirGrafoIA(entradaBase);
    const astId = resultado.astrauraId!;

    expect(resultado.grafo.aristas.some((a) => a.de === astId && a.a === 'ia:ag1' && a.tipo === 'contiene')).toBe(true);
    expect(resultado.grafo.aristas.some((a) => a.de === astId && a.a === 'ia:bot1' && a.tipo === 'contiene')).toBe(true);
    expect(resultado.grafo.aristas.some((a) => a.de === astId && a.a === 'ia:hab1' && a.tipo === 'contiene')).toBe(true);
    expect(resultado.grafo.aristas.some((a) => a.de === astId && a.a === 'ia:con1' && a.tipo === 'contiene')).toBe(true);
  });

  it('crea aristas de llamada entre entidades', () => {
    const resultado = construirGrafoIA(entradaBase);

    expect(resultado.grafo.aristas.some((a) => a.de === 'ia:ag1' && a.a === 'ia:hab1' && a.tipo === 'usa')).toBe(true);
    expect(resultado.grafo.aristas.some((a) => a.de === 'ia:ag2' && a.a === 'ia:con1' && a.tipo === 'sincroniza')).toBe(true);
    expect(resultado.grafo.aristas.some((a) => a.de === 'ia:bot1' && a.a === 'ia:con1' && a.tipo === 'senal')).toBe(true);
  });

  it('registra padres para disposición radial', () => {
    const resultado = construirGrafoIA(entradaBase);
    const astId = resultado.astrauraId!;

    expect(resultado.padres.get(astId)).toBeNull();
    expect(resultado.padres.get('ia:ag1')).toBe(astId);
    expect(resultado.padres.get('ia:bot1')).toBe(astId);
  });

  it('devuelve astrauraId correcto', () => {
    const resultado = construirGrafoIA(entradaBase);
    expect(resultado.astrauraId).toBe('ia:ast');
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const resultado = construirGrafoIA(entradaBase);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en todos los nodos', () => {
    const resultado = construirGrafoIA(entradaBase);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(nodo.dueno).toBe('u1');
      expect(['privado', 'grupo', 'publico']).toContain(nodo.alcance);
    }
  });

  it('incluye huecos detectados', () => {
    const resultado = construirGrafoIA(entradaBase);
    expect(Array.isArray(resultado.huecos)).toBe(true);
  });
});

describe('filtroPorCerebro', () => {
  const plantilla = construirGrafoIA({
    ahora: 1000,
    entidades: [
      entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
      entidad({ id: 'ag1', titulo: 'Agente C1', tipo: 'agente', ref: '/ag1', alcance: 'privado', dueno: 'u1', cerebroId: 'cerebro-1' }),
      entidad({ id: 'ag2', titulo: 'Agente C2', tipo: 'agente', ref: '/ag2', alcance: 'privado', dueno: 'u1', cerebroId: 'cerebro-2' }),
      entidad({ id: 'bot1', titulo: 'Bot', tipo: 'bot', ref: '/bot1', alcance: 'grupo', dueno: 'u1', grupoId: 'grupo-1' }),
    ],
    llamadas: [],
  });

  it('devuelve solo entidades del cerebro especificado', () => {
    const ids = filtroPorCerebro(plantilla, 'cerebro-1');
    expect(ids).toContain('ia:ag1');
    expect(ids).not.toContain('ia:ag2');
    expect(ids).not.toContain('ia:bot1');
  });

  it('devuelve array vacío si el cerebro no existe', () => {
    const ids = filtroPorCerebro(plantilla, 'inexistente');
    expect(ids).toEqual([]);
  });
});

describe('filtroPorGrupo', () => {
  const plantilla = construirGrafoIA({
    ahora: 1000,
    entidades: [
      entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
      entidad({ id: 'ag1', titulo: 'Agente', tipo: 'agente', ref: '/ag1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1' }),
      entidad({ id: 'bot1', titulo: 'Bot G1', tipo: 'bot', ref: '/bot1', alcance: 'grupo', dueno: 'u1', grupoId: 'grupo-1' }),
      entidad({ id: 'bot2', titulo: 'Bot G2', tipo: 'bot', ref: '/bot2', alcance: 'grupo', dueno: 'u1', grupoId: 'grupo-2' }),
    ],
    llamadas: [],
  });

  it('devuelve solo entidades del grupo especificado', () => {
    const ids = filtroPorGrupo(plantilla, 'grupo-1');
    expect(ids).toContain('ia:bot1');
    expect(ids).not.toContain('ia:bot2');
    expect(ids).not.toContain('ia:ag1');
  });
});

describe('filtroPorEstado', () => {
  const plantilla = construirGrafoIA({
    ahora: 1000,
    entidades: [
      entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
      entidad({ id: 'ag1', titulo: 'Activo', tipo: 'agente', ref: '/ag1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1', estado: 'activo' }),
      entidad({ id: 'ag2', titulo: 'Esperando', tipo: 'agente', ref: '/ag2', alcance: 'privado', dueno: 'u1', cerebroId: 'c1', estado: 'esperando' }),
      entidad({ id: 'bot1', titulo: 'Detenido', tipo: 'bot', ref: '/bot1', alcance: 'grupo', dueno: 'u1', grupoId: 'g1', estado: 'detenido' }),
    ],
    llamadas: [],
  });

  it('devuelve solo entidades con el estado especificado', () => {
    const activos = filtroPorEstado(plantilla, 'activo');
    expect(activos).toContain('ia:ag1');
    expect(activos).not.toContain('ia:ag2');
    expect(activos).not.toContain('ia:bot1');

    const esperando = filtroPorEstado(plantilla, 'esperando');
    expect(esperando).toContain('ia:ag2');
    expect(esperando).not.toContain('ia:ag1');
  });
});

describe('entidadesActivas', () => {
  it('devuelve agentes y bots con actividad reciente (< 5 min)', () => {
    const ahora = Date.now();
    const plantilla = construirGrafoIA({
      ahora,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'ag1', titulo: 'Activo ahora', tipo: 'agente', ref: '/ag1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1', t_actividad: ahora - 1000 }),
        entidad({ id: 'ag2', titulo: 'Activo hace 10 min', tipo: 'agente', ref: '/ag2', alcance: 'privado', dueno: 'u1', cerebroId: 'c1', t_actividad: ahora - 10 * 60 * 1000 }),
        entidad({ id: 'bot1', titulo: 'Bot activo', tipo: 'bot', ref: '/bot1', alcance: 'grupo', dueno: 'u1', grupoId: 'g1', t_actividad: ahora - 2 * 60 * 1000 }),
      ],
      llamadas: [],
    });

    const activos = entidadesActivas(plantilla);
    expect(activos).toContain('ia:ag1');
    expect(activos).toContain('ia:bot1');
    expect(activos).not.toContain('ia:ag2');
    expect(activos).not.toContain('ia:ast');
  });

  it('devuelve array vacío si no hay actividad reciente', () => {
    const ahora = Date.now();
    const plantilla = construirGrafoIA({
      ahora,
      entidades: [
        entidad({ id: 'ast', titulo: 'Astraura', tipo: 'astraura', ref: '/ast', alcance: 'privado', dueno: 'u1' }),
        entidad({ id: 'ag1', titulo: 'Inactivo', tipo: 'agente', ref: '/ag1', alcance: 'privado', dueno: 'u1', cerebroId: 'c1', t_actividad: ahora - 60 * 60 * 1000 }),
      ],
      llamadas: [],
    });

    const activos = entidadesActivas(plantilla);
    expect(activos).toEqual([]);
  });
});