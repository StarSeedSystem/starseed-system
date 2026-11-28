import { describe, it, expect } from 'vitest';
import {
  construirGrafoPolitica,
  huecosPolitica,
  siguientePasoRecomendado,
  brilloDeVotos,
  tipoDeFase,
  type EntradaPlantillaPolitica,
  type PropuestaPolitica,
  type EnmiendaPolitica,
  type DebatePolitico,
  type VotoPolitico,
  type AlineacionPartido,
  type AsambleaPolitica,
} from '../plantillas/politica';

function propuesta(parcial: Partial<PropuestaPolitica> & Pick<PropuestaPolitica, 'id' | 'titulo' | 'fase'>): PropuestaPolitica {
  return {
    autorId: 'autor-1',
    enmiendas: [],
    debates: [],
    votos: [],
    alineaciones: [],
    ...parcial,
  };
}

function enmienda(id: string, propuestaId: string, estado: EnmiendaPolitica['estado'] = 'pendiente'): EnmiendaPolitica {
  return { id, propuestaId, titulo: `Enmienda ${id}`, autorId: 'autor-1', estado, t_creado: Date.now() };
}

function debate(id: string, propuestaId: string, estado: DebatePolitico['estado'] = 'abierto'): DebatePolitico {
  return { id, propuestaId, titulo: `Debate ${id}`, participantes: ['p1', 'p2'], estado, t_inicio: Date.now() };
}

function voto(id: string, propuestaId: string, tipo: VotoPolitico['tipo'] = 'a-favor', peso: number = 1): VotoPolitico {
  return { id, propuestaId, participanteId: `p${id}`, tipo, peso, t: Date.now() };
}

function alineacion(partidoId: string, propuestaId: string, posicion: AlineacionPartido['posicion'] = 'a-favor'): AlineacionPartido {
  return { id: `${partidoId}-${propuestaId}`, partidoId, propuestaId, posicion, intensidad: 0.8 };
}

function asamblea(id: string, nombre: string): AsambleaPolitica {
  return { id, nombre, slug: id, quorum: { alcanzado: 10, total: 20 }, miembros: 20 };
}

describe('brilloDeVotos', () => {
  it('calcula brillo según balance de votos sin pasar de 1', () => {
    expect(brilloDeVotos(0, 0, 0)).toBeCloseTo(0.2);
    expect(brilloDeVotos(5, 0, 0)).toBeCloseTo(0.7);
    expect(brilloDeVotos(10, 5, 3)).toBeCloseTo(0.567);
    expect(brilloDeVotos(0, 10, 0)).toBeCloseTo(0.1);
    expect(brilloDeVotos(100, 100, 50)).toBeCloseTo(0.5);
  });

  it('maneja total = 0 sin división por cero (devuelve 0.2)', () => {
    const brillo = brilloDeVotos(0, 0, 0);
    expect(brillo).toBeCloseTo(0.2);
  });

  it('nunca devuelve valores fuera del rango 0-1 inclusivo', () => {
    const casos = [
      [0, 0, 100],
      [100, 0, 100],
      [0, 100, 100],
      [100, 0, 0],
      [50, 50, 50],
      [200, 0, 200],
      [0, 200, 0],
      [-10, 0, 0],
      [0, -10, 0],
    ];
    for (const [aFavor, enContra, abstencion] of casos) {
      const brillo = brilloDeVotos(aFavor, enContra, abstencion);
      expect(brillo).toBeGreaterThanOrEqual(0);
      expect(brillo).toBeLessThanOrEqual(1);
    }
  });
});

describe('tipoDeFase', () => {
  it('mapea cada fase a su tipo de nodo', () => {
    expect(tipoDeFase('propuesta')).toBe('propuesta');
    expect(tipoDeFase('enmienda')).toBe('enmienda');
    expect(tipoDeFase('debate')).toBe('proceso');
    expect(tipoDeFase('votacion')).toBe('proceso');
    expect(tipoDeFase('decision')).toBe('entidad');
    expect(tipoDeFase('ejecucion')).toBe('proyecto');
    expect(tipoDeFase('archivada')).toBe('archivo');
  });
});

describe('siguientePasoRecomendado', () => {
  it('elige la primera propuesta en fase "propuesta" con enmiendas pendientes', () => {
    const propuestas = [
      propuesta({ id: 'p1', titulo: 'P1', fase: 'enmienda', enmiendas: ['e1'] }),
      propuesta({ id: 'p2', titulo: 'P2', fase: 'propuesta' }),
    ];
    expect(siguientePasoRecomendado(propuestas)).toBe('p2');
  });

  it('salta propuesta en debate y devuelve la que está en votación', () => {
    const propuestas = [
      propuesta({ id: 'p1', titulo: 'P1', fase: 'debate' }),
      propuesta({ id: 'p2', titulo: 'P2', fase: 'votacion' }),
    ];
    expect(siguientePasoRecomendado(propuestas)).toBe('p2');
  });

  it('devuelve null cuando no hay propuestas accionables', () => {
    const propuestas = [
      propuesta({ id: 'p1', titulo: 'P1', fase: 'decision' }),
      propuesta({ id: 'p2', titulo: 'P2', fase: 'ejecucion' }),
      propuesta({ id: 'p3', titulo: 'P3', fase: 'archivada' }),
    ];
    expect(siguientePasoRecomendado(propuestas)).toBeNull();
  });
});

describe('huecosPolitica', () => {
  it('señala propuestas sin autor', () => {
    const propuestas = [{ ...propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta' }), autorId: '' }];
    const huecos = huecosPolitica(propuestas, [], [], []);
    expect(huecos.some((h) => h.entidadId === 'p1' && h.motivo === 'propuesta-sin-autor')).toBe(true);
  });

  it('señala enmiendas que referencian propuestas inexistentes', () => {
    const propuestas = [propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta' })];
    const enmiendas = [enmienda('e1', 'p-inexistente')];
    const huecos = huecosPolitica(propuestas, enmiendas, [], []);
    expect(huecos.some((h) => h.entidadId === 'e1' && h.motivo === 'enmienda-huerfana')).toBe(true);
  });

  it('señala debates sin participantes', () => {
    const propuestas = [propuesta({ id: 'p1', titulo: 'P1', fase: 'debate' })];
    const debates = [{ ...debate('d1', 'p1'), participantes: [] }];
    const huecos = huecosPolitica(propuestas, [], debates, []);
    expect(huecos.some((h) => h.entidadId === 'd1' && h.motivo === 'debate-sin-participantes')).toBe(true);
  });

  it('señala votos que referencian propuestas inexistentes', () => {
    const propuestas = [propuesta({ id: 'p1', titulo: 'P1', fase: 'votacion' })];
    const votos = [voto('v1', 'p-inexistente')];
    const huecos = huecosPolitica(propuestas, [], [], votos);
    expect(huecos.some((h) => h.entidadId === 'v1' && h.motivo === 'voto-huerfano')).toBe(true);
  });

  it('señala alineaciones de partidos inexistentes', () => {
    const propuestas = [propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta' })];
    const alineaciones = [alineacion('partido-inexistente', 'p1')];
    const asambleas = [asamblea('a1', 'Asamblea 1')];
    const huecos = huecosPolitica(propuestas, [], [], [], alineaciones, asambleas);
    expect(huecos.some((h) => h.entidadId === 'partido-inexistente-p1' && h.motivo === 'alineacion-sin-partido')).toBe(true);
  });

  it('no marca huecos en datos consistentes', () => {
    const propuestas = [propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta', enmiendas: ['e1'] })];
    const enmiendas = [enmienda('e1', 'p1')];
    const debates = [debate('d1', 'p1')];
    const votos = [voto('v1', 'p1')];
    const alineaciones = [alineacion('partido-1', 'p1')];
    const asambleas = [asamblea('partido-1', 'Partido 1')];
    const huecos = huecosPolitica(propuestas, enmiendas, debates, votos, alineaciones, asambleas);
    expect(huecos.length).toBe(0);
  });
});

describe('construirGrafoPolitica', () => {
  it('crea nodos de propuesta, enmienda, debate, voto, decisión y ejecución con aristas correctas', () => {
    const ahora = 5000;
    const entrada: EntradaPlantillaPolitica = {
      ahora,
      dueno: 'maggasukha',
      alcance: 'publico',
      propuestas: [
        propuesta({
          id: 'p1',
          titulo: 'Ley de Transparencia',
          fase: 'votacion',
          autorId: 'autor-1',
          enmiendas: ['e1', 'e2'],
          debates: ['d1'],
          votos: ['v1', 'v2', 'v3'],
          alineaciones: ['a1'],
        }),
        propuesta({
          id: 'p2',
          titulo: 'Reforma Electoral',
          fase: 'propuesta',
          autorId: 'autor-2',
        }),
      ],
      enmiendas: [
        enmienda('e1', 'p1', 'aprobada'),
        enmienda('e2', 'p1', 'rechazada'),
      ],
      debates: [
        debate('d1', 'p1', 'cerrado'),
      ],
      votos: [
        voto('v1', 'p1', 'a-favor', 1),
        voto('v2', 'p1', 'en-contra', 1),
        voto('v3', 'p1', 'abstencion', 1),
      ],
      alineaciones: [
        alineacion('partido-1', 'p1', 'a-favor'),
      ],
      asambleas: [
        asamblea('partido-1', 'Partido Progreso'),
      ],
    };

    const resultado = construirGrafoPolitica(entrada);

    // Núcleo central
    expect(resultado.grafo.nodos.has('pol:nucleo:politica')).toBe(true);
    const nucleo = resultado.grafo.nodos.get('pol:nucleo:politica')!;
    expect(nucleo.tipo).toBe('proyecto');
    expect(nucleo.capas).toContain('politica');
    expect(nucleo.capas).toContain('nucleo');
    expect(resultado.padres.get('pol:nucleo:politica')).toBeNull();

    // Propuestas
    expect(resultado.grafo.nodos.has('pol:propuesta:p1')).toBe(true);
    expect(resultado.grafo.nodos.has('pol:propuesta:p2')).toBe(true);
    const p1 = resultado.grafo.nodos.get('pol:propuesta:p1')!;
    expect(p1.tipo).toBe('propuesta');
    expect(p1.etiquetas).toContain('fase:votacion');
    expect(p1.etiquetas).toContain('autor:autor-1');
    expect(resultado.padres.get('pol:propuesta:p1')).toBe('pol:nucleo:politica');

    // Enmiendas
    expect(resultado.grafo.nodos.has('pol:enmienda:e1')).toBe(true);
    expect(resultado.grafo.nodos.has('pol:enmienda:e2')).toBe(true);
    const e1 = resultado.grafo.nodos.get('pol:enmienda:e1')!;
    expect(e1.tipo).toBe('enmienda');
    expect(e1.etiquetas).toContain('estado:aprobada');
    expect(resultado.padres.get('pol:enmienda:e1')).toBe('pol:propuesta:p1');

    // Debates
    expect(resultado.grafo.nodos.has('pol:debate:d1')).toBe(true);
    const d1 = resultado.grafo.nodos.get('pol:debate:d1')!;
    expect(d1.tipo).toBe('proceso');
    expect(d1.etiquetas).toContain('estado:cerrado');
    expect(resultado.padres.get('pol:debate:d1')).toBe('pol:propuesta:p1');

    // Votos (como partículas)
    expect(resultado.grafo.nodos.has('pol:voto:v1')).toBe(true);
    expect(resultado.grafo.nodos.has('pol:voto:v2')).toBe(true);
    expect(resultado.grafo.nodos.has('pol:voto:v3')).toBe(true);
    const v1 = resultado.grafo.nodos.get('pol:voto:v1')!;
    expect(v1.tipo).toBe('proceso');
    expect(v1.etiquetas).toContain('tipo:a-favor');
    expect(v1.etiquetas).toContain('peso:1');

    // Alineaciones
    expect(resultado.grafo.nodos.has('pol:alineacion:partido-1-p1')).toBe(true);
    const a1 = resultado.grafo.nodos.get('pol:alineacion:partido-1-p1')!;
    expect(a1.tipo).toBe('entidad');
    expect(a1.etiquetas).toContain('posicion:a-favor');

    // Asambleas/Partidos
    expect(resultado.grafo.nodos.has('pol:asamblea:partido-1')).toBe(true);
    const asambleaNodo = resultado.grafo.nodos.get('pol:asamblea:partido-1')!;
    expect(asambleaNodo.tipo).toBe('entidad');
    expect(asambleaNodo.etiquetas).toContain('miembros:20');

    // Aristas de contención: núcleo -> propuestas
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:nucleo:politica' && a.a === 'pol:propuesta:p1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas: propuesta -> enmiendas
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:propuesta:p1' && a.a === 'pol:enmienda:e1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas: propuesta -> debates
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:propuesta:p1' && a.a === 'pol:debate:d1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas: propuesta -> votos
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:propuesta:p1' && a.a === 'pol:voto:v1' && a.tipo === 'vota',
      ),
    ).toBe(true);

    // Aristas: alineación -> propuesta
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:alineacion:partido-1-p1' && a.a === 'pol:propuesta:p1' && a.tipo === 'participa',
      ),
    ).toBe(true);

// Aristas: asamblea -> alineación
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'pol:asamblea:partido-1' && a.a === 'pol:alineacion:partido-1-p1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Siguiente paso: p2 está en fase "propuesta" (accionable), p1 está en "votacion"
    expect(resultado.siguientePaso).toBe('p2');
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const entrada: EntradaPlantillaPolitica = {
      ahora: 1,
      propuestas: [propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta', autorId: 'a1' })],
      enmiendas: [],
      debates: [],
      votos: [],
      alineaciones: [],
      asambleas: [],
    };
    const resultado = construirGrafoPolitica(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en todos los nodos', () => {
    const entrada: EntradaPlantillaPolitica = {
      ahora: 100,
      dueno: 'usuario-x',
      alcance: 'grupo',
      propuestas: [propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta', autorId: 'a1' })],
      enmiendas: [],
      debates: [],
      votos: [],
      alineaciones: [],
      asambleas: [],
    };
    const resultado = construirGrafoPolitica(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(nodo.dueno).toBe('usuario-x');
      expect(nodo.alcance).toBe('grupo');
    }
  });

  it('calcula pesos según fase y actividad', () => {
    const entrada: EntradaPlantillaPolitica = {
      ahora: 2000,
      propuestas: [
        propuesta({ id: 'p1', titulo: 'P1', fase: 'propuesta', autorId: 'a1' }),
        propuesta({ id: 'p2', titulo: 'P2', fase: 'votacion', autorId: 'a1' }),
        propuesta({ id: 'p3', titulo: 'P3', fase: 'decision', autorId: 'a1' }),
        propuesta({ id: 'p4', titulo: 'P4', fase: 'ejecucion', autorId: 'a1' }),
        propuesta({ id: 'p5', titulo: 'P5', fase: 'archivada', autorId: 'a1' }),
      ],
      enmiendas: [],
      debates: [],
      votos: [],
      alineaciones: [],
      asambleas: [],
    };
    const resultado = construirGrafoPolitica(entrada);

    const pPropuesta = resultado.grafo.nodos.get('pol:propuesta:p1')!;
    const pVotacion = resultado.grafo.nodos.get('pol:propuesta:p2')!;
    const pDecision = resultado.grafo.nodos.get('pol:propuesta:p3')!;
    const pEjecucion = resultado.grafo.nodos.get('pol:propuesta:p4')!;
    const pArchivada = resultado.grafo.nodos.get('pol:propuesta:p5')!;

    // Las fases activas tienen más peso que las finales/archivadas
    expect(pVotacion.peso).toBeGreaterThan(pPropuesta.peso);
    expect(pDecision.peso).toBeGreaterThanOrEqual(pVotacion.peso);
    expect(pEjecucion.peso).toBeGreaterThanOrEqual(pDecision.peso);
    expect(pArchivada.peso).toBeLessThan(pPropuesta.peso);
  });

  it('incluye línea de tiempo con eventos ordenados', () => {
    const baseTime = 1000;
    const entrada: EntradaPlantillaPolitica = {
      ahora: baseTime + 5000,
      propuestas: [
        propuesta({
          id: 'p1',
          titulo: 'P1',
          fase: 'decision',
          autorId: 'a1',
          enmiendas: ['e1'],
          debates: ['d1'],
          votos: ['v1'],
        }),
      ],
      enmiendas: [enmienda('e1', 'p1', 'aprobada')],
      debates: [debate('d1', 'p1', 'cerrado')],
      votos: [voto('v1', 'p1', 'a-favor')],
      alineaciones: [],
      asambleas: [],
    };
    const resultado = construirGrafoPolitica(entrada);

    // Verificar que hay eventos en la línea de tiempo
    expect(resultado.lineaTiempo.length).toBeGreaterThan(0);
    // Los eventos deben estar ordenados por tiempo
    for (let i = 1; i < resultado.lineaTiempo.length; i++) {
      expect(resultado.lineaTiempo[i].t).toBeGreaterThanOrEqual(resultado.lineaTiempo[i - 1].t);
    }
  });
});