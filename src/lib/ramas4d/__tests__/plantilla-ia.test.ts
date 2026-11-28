import { describe, it, expect } from 'vitest';
import {
  construirGrafoIA,
  huecosIA,
  siguienteAgenteActivo,
  type EntradaPlantillaIA,
  type AgenteIA,
  type BotIA,
  type HabilidadIA,
  type ConectorIA,
  type AstrauraCentral,
  type LlamadaIA,
  type EstadoAgente,
  type FiltroCerebro,
  type FiltroEstado,
} from '../plantillas/ia';

function astraura(parcial: Partial<AstrauraCentral> & Pick<AstrauraCentral, 'id' | 'titulo'>): AstrauraCentral {
  return {
    version: '1.0',
    estado: 'online',
    capacidades: ['analisis', 'generacion'],
    t_actividad: 1000,
    ...parcial,
  };
}

function agente(parcial: Partial<AgenteIA> & Pick<AgenteIA, 'id' | 'titulo' | 'cerebroId'>): AgenteIA {
  return {
    estado: 'activo' as EstadoAgente,
    habilidades: [],
    conectores: [],
    t_actividad: 2000,
    alcance: 'privado',
    dueno: 'usuario-1',
    ...parcial,
  };
}

function bot(parcial: Partial<BotIA> & Pick<BotIA, 'id' | 'titulo' | 'agentePadreId'>): BotIA {
  return {
    tarea: 'tarea de prueba',
    estado: 'activo' as EstadoAgente,
    t_inicio: 3000,
    t_actividad: 3000,
    ...parcial,
  };
}

function habilidad(parcial: Partial<HabilidadIA> & Pick<HabilidadIA, 'id' | 'titulo' | 'tipo'>): HabilidadIA {
  return {
    descripcion: 'descripción',
    agentesQueLaUsan: [],
    ...parcial,
  };
}

function conector(parcial: Partial<ConectorIA> & Pick<ConectorIA, 'id' | 'titulo' | 'tipo'>): ConectorIA {
  return {
    endpoint: 'https://api.ejemplo.com',
    agentesQueLoUsan: [],
    ...parcial,
  };
}

function llamada(parcial: Partial<LlamadaIA> & Pick<LlamadaIA, 'de' | 'a' | 'tipo' | 't_inicio'>): LlamadaIA {
  return {
    estado: 'completada',
    ...parcial,
  };
}

describe('siguienteAgenteActivo', () => {
  it('devuelve el agente activo más reciente', () => {
    const agentes = [
      agente({ id: 'a1', titulo: 'Agente 1', cerebroId: 'c1', t_actividad: 1000 }),
      agente({ id: 'a2', titulo: 'Agente 2', cerebroId: 'c1', t_actividad: 3000 }),
      agente({ id: 'a3', titulo: 'Agente 3', cerebroId: 'c1', estado: 'detenido', t_actividad: 5000 }),
    ];
    expect(siguienteAgenteActivo(agentes, 6000)).toBe('a2');
  });

  it('devuelve null si no hay agentes activos', () => {
    const agentes = [
      agente({ id: 'a1', titulo: 'Agente 1', cerebroId: 'c1', estado: 'detenido' }),
      agente({ id: 'a2', titulo: 'Agente 2', cerebroId: 'c1', estado: 'esperando' }),
    ];
    expect(siguienteAgenteActivo(agentes, 1000)).toBeNull();
  });

  it('devuelve null si la lista está vacía', () => {
    expect(siguienteAgenteActivo([], 1000)).toBeNull();
  });
});

describe('huecosIA', () => {
  const ahora = 10000;
  const astrauraBase = astraura({ id: 'astra-1', titulo: 'Astraura Central' });

  it('señala Astraura sin capacidades', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: { ...astrauraBase, capacidades: [] },
      agentes: [],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'astraura-sin-capacidades')).toBe(true);
  });

  it('señala agente sin habilidades', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente sin habilidades', cerebroId: 'c1', habilidades: [] })],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'agente-sin-habilidades')).toBe(true);
  });

  it('señala agente sin conectores', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente sin conectores', cerebroId: 'c1', conectores: [] })],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'agente-sin-conectores')).toBe(true);
  });

  it('señala bot huérfano (agente padre no existe)', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [],
      bots: [bot({ id: 'bot-1', titulo: 'Bot huérfano', agentePadreId: 'ag-inexistente' })],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'bot-huerfano')).toBe(true);
  });

  it('señala habilidad sin agentes que la usen', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [],
      bots: [],
      habilidades: [habilidad({ id: 'hab-1', titulo: 'Habilidad huérfana', tipo: 'analisis', agentesQueLaUsan: [] })],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'habilidad-sin-agentes')).toBe(true);
  });

  it('señala conector sin agentes que lo usen', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [],
      bots: [],
      habilidades: [],
      conectores: [conector({ id: 'con-1', titulo: 'Conector huérfano', tipo: 'mcp', agentesQueLoUsan: [] })],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'conector-sin-agentes')).toBe(true);
  });

  it('señala llamada rota (nodo origen no existe)', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [llamada({ de: 'ag-inexistente', a: 'hab-1', tipo: 'habilidad', t_inicio: 100 })],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'llamada-rota')).toBe(true);
  });

  it('señala llamada rota (nodo destino no existe)', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1' })],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [llamada({ de: 'ag-1', a: 'hab-inexistente', tipo: 'habilidad', t_inicio: 100 })],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'llamada-rota')).toBe(true);
  });

  it('no marca huecos si todo está correcto', () => {
    const hab = habilidad({ id: 'hab-1', titulo: 'Habilidad análisis', tipo: 'analisis', agentesQueLaUsan: ['ag-1'] });
    const con = conector({ id: 'con-1', titulo: 'Conector MCP', tipo: 'mcp', agentesQueLoUsan: ['ag-1'] });
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente completo', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [bot({ id: 'bot-1', titulo: 'Bot válido', agentePadreId: 'ag-1' })],
      habilidades: [hab],
      conectores: [con],
      llamadas: [
        llamada({ de: 'ag-1', a: 'hab-1', tipo: 'habilidad', t_inicio: 100 }),
        llamada({ de: 'hab-1', a: 'astra-1', tipo: 'astraura', t_inicio: 200 }),
      ],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.length).toBe(0);
  });
});

describe('construirGrafoIA', () => {
  const ahora = 5000;
  const astrauraBase = astraura({ id: 'astra-1', titulo: 'Astraura Central' });
  const hab = habilidad({ id: 'hab-1', titulo: 'Habilidad análisis', tipo: 'analisis', agentesQueLaUsan: ['ag-1'] });
  const con = conector({ id: 'con-1', titulo: 'Conector MCP', tipo: 'mcp', agentesQueLoUsan: ['ag-1'] });

  it('crea nodo de Astraura en el centro con capas correctas', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente 1', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:astraura:astra-1')).toBe(true);
    const nodoAstra = resultado.grafo.nodos.get('ia:astraura:astra-1')!;
    expect(nodoAstra.tipo).toBe('proceso');
    expect(nodoAstra.capas).toContain('ia');
    expect(nodoAstra.capas).toContain('astraura');
    expect(nodoAstra.capas).toContain('centro');
    expect(nodoAstra.tema).toBe('ia');
    expect(nodoAstra.categoria).toBe('astraura-central');
  });

  it('crea nodos de agente como cometas vinculados a Astraura', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente cometa', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:agente:ag-1')).toBe(true);
    const nodoAg = resultado.grafo.nodos.get('ia:agente:ag-1')!;
    expect(nodoAg.tipo).toBe('agente');
    expect(nodoAg.capas).toContain('ia');
    expect(nodoAg.capas).toContain('agente');
    expect(nodoAg.capas).toContain('c1');
    expect(nodoAg.tema).toBe('ia');
    expect(nodoAg.categoria).toBe('agente-ia');
    expect(nodoAg.ref).toBe('/agent/agentes/ag-1');
  });

  it('crea arista de contención Astraura → agente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'ia:astraura:astra-1' && a.a === 'ia:agente:ag-1' && a.tipo === 'contiene',
      ),
    ).toBe(true);
  });

  it('crea nodos de habilidad como lunas vinculadas a su agente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:habilidad:hab-1')).toBe(true);
    const nodoHab = resultado.grafo.nodos.get('ia:habilidad:hab-1')!;
    expect(nodoHab.tipo).toBe('habilidad');
    expect(nodoHab.capas).toContain('ia');
    expect(nodoHab.capas).toContain('habilidad');
    expect(nodoHab.capas).toContain('analisis');
    expect(nodoHab.tema).toBe('ia');
    expect(nodoHab.categoria).toBe('habilidad-ia');
  });

  it('crea arista de uso agente → habilidad', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'ia:agente:ag-1' && a.a === 'ia:habilidad:hab-1' && a.tipo === 'usa',
      ),
    ).toBe(true);
  });

  it('crea nodos de conector como lunas vinculadas a su agente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:conector:con-1')).toBe(true);
    const nodoCon = resultado.grafo.nodos.get('ia:conector:con-1')!;
    expect(nodoCon.tipo).toBe('conector');
    expect(nodoCon.capas).toContain('ia');
    expect(nodoCon.capas).toContain('conector');
    expect(nodoCon.capas).toContain('mcp');
    expect(nodoCon.tema).toBe('ia');
    expect(nodoCon.categoria).toBe('conector-ia');
  });

  it('crea arista de uso agente → conector', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'ia:agente:ag-1' && a.a === 'ia:conector:con-1' && a.tipo === 'usa',
      ),
    ).toBe(true);
  });

  it('crea nodos de bot como cometas vinculados a su agente padre', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [bot({ id: 'bot-1', titulo: 'Bot trabajador', agentePadreId: 'ag-1' })],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:bot:bot-1')).toBe(true);
    const nodoBot = resultado.grafo.nodos.get('ia:bot:bot-1')!;
    expect(nodoBot.tipo).toBe('bot');
    expect(nodoBot.capas).toContain('ia');
    expect(nodoBot.capas).toContain('bot');
    expect(nodoBot.capas).toContain('ag-1');
    expect(nodoBot.tema).toBe('ia');
    expect(nodoBot.categoria).toBe('bot-ia');
  });

  it('crea arista de contención agente → bot', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [bot({ id: 'bot-1', titulo: 'Bot', agentePadreId: 'ag-1' })],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'ia:agente:ag-1' && a.a === 'ia:bot:bot-1' && a.tipo === 'contiene',
      ),
    ).toBe(true);
  });

  it('crea nodos de llamada como partículas entre nodos', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente 1', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [llamada({ de: 'ag-1', a: 'hab-1', tipo: 'habilidad', t_inicio: 100 })],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    const idLlamada = 'ia:llamada:ag-1->hab-1:100';
    expect(resultado.grafo.nodos.has(idLlamada)).toBe(true);
    const nodoLlam = resultado.grafo.nodos.get(idLlamada)!;
    expect(nodoLlam.tipo).toBe('proceso');
    expect(nodoLlam.capas).toContain('ia');
    expect(nodoLlam.capas).toContain('llamada');
    expect(nodoLlam.capas).toContain('habilidad');
    expect(nodoLlam.tema).toBe('ia');
    expect(nodoLlam.categoria).toBe('llamada-ia');
  });

  it('crea aristas de señal para llamadas: origen → llamada → destino', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente 1', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [llamada({ de: 'ag-1', a: 'hab-1', tipo: 'habilidad', t_inicio: 100 })],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    const idLlamada = 'ia:llamada:ag-1->hab-1:100';
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'ia:agente:ag-1' && a.a === idLlamada && a.tipo === 'senal',
      ),
    ).toBe(true);
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === idLlamada && a.a === 'ia:habilidad:hab-1' && a.tipo === 'senal',
      ),
    ).toBe(true);
  });

  it('filtra agentes por cerebro cuando se especifica filtroGrupo', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [
        agente({ id: 'ag-1', titulo: 'Agente cerebro A', cerebroId: 'cerebro-a', habilidades: ['hab-1'], conectores: ['con-1'] }),
        agente({ id: 'ag-2', titulo: 'Agente cerebro B', cerebroId: 'cerebro-b', habilidades: ['hab-1'], conectores: ['con-1'] }),
      ],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
      filtroGrupo: 'cerebro-a',
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:agente:ag-1')).toBe(true);
    expect(resultado.grafo.nodos.has('ia:agente:ag-2')).toBe(false);
  });

  it('filtra agentes por estado cuando se especifica filtroEstado', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [
        agente({ id: 'ag-1', titulo: 'Activo', cerebroId: 'c1', estado: 'activo', habilidades: ['hab-1'], conectores: ['con-1'] }),
        agente({ id: 'ag-2', titulo: 'Detenido', cerebroId: 'c1', estado: 'detenido', habilidades: ['hab-1'], conectores: ['con-1'] }),
      ],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
      filtroEstado: 'activo',
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.grafo.nodos.has('ia:agente:ag-1')).toBe(true);
    expect(resultado.grafo.nodos.has('ia:agente:ag-2')).toBe(false);
  });

  it('calcula el peso de nodos según actividad reciente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [
        agente({ id: 'ag-1', titulo: 'Reciente', cerebroId: 'c1', t_actividad: ahora - 1000, habilidades: ['hab-1'], conectores: ['con-1'] }),
        agente({ id: 'ag-2', titulo: 'Antiguo', cerebroId: 'c1', t_actividad: ahora - 1000 * 60 * 60 * 48, habilidades: ['hab-1'], conectores: ['con-1'] }),
      ],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    const pesoReciente = resultado.grafo.nodos.get('ia:agente:ag-1')!.peso;
    const pesoAntiguo = resultado.grafo.nodos.get('ia:agente:ag-2')!.peso;
    expect(pesoReciente).toBeGreaterThan(pesoAntiguo);
  });

  it('devuelve siguientePaso como el agente activo más reciente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [
        agente({ id: 'ag-1', titulo: 'Agente 1', cerebroId: 'c1', t_actividad: ahora - 1000, habilidades: ['hab-1'], conectores: ['con-1'] }),
        agente({ id: 'ag-2', titulo: 'Agente 2', cerebroId: 'c1', t_actividad: ahora - 5000, habilidades: ['hab-1'], conectores: ['con-1'] }),
      ],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.siguientePaso).toBe('ag-1');
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en nodos de agente', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: { ...astrauraBase, id: 'astra-1' },
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', dueno: 'usuario-x', alcance: 'grupo', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [bot({ id: 'bot-1', titulo: 'Bot', agentePadreId: 'ag-1' })],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    for (const nodo of resultado.grafo.nodos.values()) {
      if (nodo.tipo === 'agente') {
        expect(nodo.dueno).toBe('usuario-x');
        expect(nodo.alcance).toBe('grupo');
      } else {
        // Astraura, bots, habilidades, conectores, llamadas son del sistema
        expect(nodo.dueno).toBe('sistema');
      }
    }
  });

  it('estructura padres para disposición radial: Astraura → agentes → habilidades/conectores/bots', () => {
    const entrada: EntradaPlantillaIA = {
      astraura: astrauraBase,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente', cerebroId: 'c1', habilidades: ['hab-1'], conectores: ['con-1'] })],
      bots: [bot({ id: 'bot-1', titulo: 'Bot', agentePadreId: 'ag-1' })],
      habilidades: [hab],
      conectores: [con],
      llamadas: [],
      ahora,
    };
    const resultado = construirGrafoIA(entrada);

    expect(resultado.padres.get('ia:astraura:astra-1')).toBeNull();
    expect(resultado.padres.get('ia:agente:ag-1')).toBe('ia:astraura:astra-1');
    expect(resultado.padres.get('ia:habilidad:hab-1')).toBe('ia:agente:ag-1');
    expect(resultado.padres.get('ia:conector:con-1')).toBe('ia:agente:ag-1');
    expect(resultado.padres.get('ia:bot:bot-1')).toBe('ia:agente:ag-1');
  });
});

describe('huecosIA maneja astraura null/undefined de forma segura', () => {
  const ahora = 10000;

  it('detecta hueco cuando astraura es undefined', () => {
    const entrada = {
      agentes: [],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'astraura-sin-capacidades')).toBe(true);
    expect(huecos.find((h) => h.motivo === 'astraura-sin-capacidades')?.detalle).toBe('No hay Astraura central configurada');
  });

  it('detecta hueco cuando astraura es null', () => {
    const entrada = {
      astraura: null,
      agentes: [],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'astraura-sin-capacidades')).toBe(true);
  });

  it('detecta huecos correctamente cuando astraura tiene capacidades', () => {
    const astrauraValida: import('../plantillas/ia').AstrauraCentral = {
      id: 'astra-1',
      titulo: 'Astraura',
      version: '1.0',
      estado: 'online',
      capacidades: ['analisis'],
      t_actividad: 1000,
    };
    const entrada = {
      astraura: astrauraValida,
      agentes: [agente({ id: 'ag-1', titulo: 'Agente sin habilidades', cerebroId: 'c1', habilidades: [] })],
      bots: [],
      habilidades: [],
      conectores: [],
      llamadas: [],
      ahora,
    };
    const huecos = huecosIA(entrada);
    expect(huecos.some((h) => h.motivo === 'agente-sin-habilidades')).toBe(true);
  });
});