import { describe, it, expect } from 'vitest';
import {
  construirGrafoMetagenesis,
  huecosMetagenesis,
  siguienteTareaRecomendada,
  type EntradaPlantillaMetagenesis,
  type OlaMetagenesis,
  type TareaMetagenesis,
  type AgenteMetagenesis,
  type MedioMetagenesis,
  type SuenoMetagenesis,
  type PublicacionMetagenesis,
} from '../plantillas/metagenesis';

function ola(parcial: Partial<OlaMetagenesis> & Pick<OlaMetagenesis, 'id' | 'titulo' | 'numero'>): OlaMetagenesis {
  return {
    estado: 'en_curso',
    tareas: [],
    ahora: 1000,
    ...parcial,
  };
}

function tarea(parcial: Partial<TareaMetagenesis> & Pick<TareaMetagenesis, 'id' | 'titulo' | 'olaId'>): TareaMetagenesis {
  return {
    estado: 'cola',
    ahora: 1000,
    ...parcial,
  };
}

function agente(parcial: Partial<AgenteMetagenesis> & Pick<AgenteMetagenesis, 'id' | 'nombre' | 'tipo' | 'modelo' | 'medioId'>): AgenteMetagenesis {
  return {
    tiempoActivoMs: 300000,
    ahora: 1000,
    ...parcial,
  };
}

function medio(parcial: Partial<MedioMetagenesis> & Pick<MedioMetagenesis, 'id' | 'nombre' | 'tipo' | 'capacidad' | 'agentesActivos' | 'ramDisponibleMb'>): MedioMetagenesis {
  return {
    ahora: 1000,
    ...parcial,
  };
}

function sueno(parcial: Partial<SuenoMetagenesis> & Pick<SuenoMetagenesis, 'id' | 'titulo' | 'descripcion' | 'area'>): SuenoMetagenesis {
  return {
    propuestas: 0,
    aceptadas: 0,
    rechazadas: 0,
    yaExisten: 0,
    encargadas: 0,
    integradas: 0,
    ahora: 1000,
    ...parcial,
  };
}

function publicacion(parcial: Partial<PublicacionMetagenesis> & Pick<PublicacionMetagenesis, 'id' | 'titulo' | 'tipo' | 'estado' | 'fuenteIds' | 'alcance'>): PublicacionMetagenesis {
  return {
    ahora: 1000,
    ...parcial,
  };
}

describe('siguienteTareaRecomendada', () => {
  it('elige la primera tarea en cola con dependencias resueltas', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: ['t1', 't2'] })];
    const tareas = [
      tarea({ id: 't1', titulo: 'Tarea 1', olaId: 'ola-1', estado: 'integrada' }),
      tarea({ id: 't2', titulo: 'Tarea 2', olaId: 'ola-1', estado: 'cola', dependeDe: ['t1'] }),
      tarea({ id: 't3', titulo: 'Tarea 3', olaId: 'ola-1', estado: 'cola' }),
    ];
    expect(siguienteTareaRecomendada(tareas, olas)).toBe('t2');
  });

  it('devuelve una tarea en curso si no hay cola disponible', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: ['t1'] })];
    const tareas = [tarea({ id: 't1', titulo: 'Tarea 1', olaId: 'ola-1', estado: 'en_curso' })];
    expect(siguienteTareaRecomendada(tareas, olas)).toBe('t1');
  });

  it('devuelve null si no hay olas en curso', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, estado: 'completada', tareas: [] })];
    const tareas = [tarea({ id: 't1', titulo: 'Tarea 1', olaId: 'ola-1', estado: 'cola' })];
    expect(siguienteTareaRecomendada(tareas, olas)).toBeNull();
  });

  it('devuelve null si la ola en curso no tiene tareas', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: [] })];
    const tareas: TareaMetagenesis[] = [];
    expect(siguienteTareaRecomendada(tareas, olas)).toBeNull();
  });
});

describe('huecosMetagenesis', () => {
  it('señala olas sin tareas', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola vacía', numero: 1, tareas: [] })];
    const huecos = huecosMetagenesis(olas, [], [], [], [], []);
    expect(huecos.some((h) => h.entidadId === 'ola-1' && h.motivo === 'ola-sin-tareas')).toBe(true);
  });

  it('señala tareas que referencian olas inexistentes', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: ['t1'] })];
    const tareas = [tarea({ id: 't1', titulo: 'Tarea huérfana', olaId: 'ola-inexistente' })];
    const huecos = huecosMetagenesis(olas, tareas, [], [], [], []);
    expect(huecos.some((h) => h.entidadId === 't1' && h.motivo === 'tarea-sin-ola')).toBe(true);
  });

  it('señala tareas con dependencias inexistentes', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: ['t1'] })];
    const tareas = [tarea({ id: 't1', titulo: 'Tarea con dep rota', olaId: 'ola-1', dependeDe: ['t-inexistente'] })];
    const huecos = huecosMetagenesis(olas, tareas, [], [], [], []);
    expect(huecos.some((h) => h.entidadId === 't1' && h.motivo === 'tarea-huerfana')).toBe(true);
  });

  it('señala agentes que referencian medios inexistentes', () => {
    const agentes = [agente({ id: 'a1', nombre: 'Agente 1', tipo: 'escritor', modelo: 'test', medioId: 'medio-inexistente' })];
    const huecos = huecosMetagenesis([], [], agentes, [], [], []);
    expect(huecos.some((h) => h.entidadId === 'a1' && h.motivo === 'agente-sin-medio')).toBe(true);
  });

  it('señala medios al límite de capacidad', () => {
    const medios = [medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 2, agentesActivos: 2, ramDisponibleMb: 1024 })];
    const huecos = huecosMetagenesis([], [], [], medios, [], []);
    expect(huecos.some((h) => h.entidadId === 'm1' && h.motivo === 'medio-sin-capacidad')).toBe(true);
  });

  it('señala sueños sin propuestas', () => {
    const suenos = [sueno({ id: 's1', titulo: 'Sueño vacío', descripcion: 'Sin propuestas', area: 'test', propuestas: 0 })];
    const huecos = huecosMetagenesis([], [], [], [], suenos, []);
    expect(huecos.some((h) => h.entidadId === 's1' && h.motivo === 'sueno-sin-propuestas')).toBe(true);
  });

  it('señala publicaciones sin fuentes', () => {
    const pubs = [publicacion({ id: 'p1', titulo: 'Pub sin fuente', tipo: 'informe', estado: 'borrador', fuenteIds: [], alcance: 'privado' })];
    const huecos = huecosMetagenesis([], [], [], [], [], pubs);
    expect(huecos.some((h) => h.entidadId === 'p1' && h.motivo === 'publicacion-sin-fuente')).toBe(true);
  });

  it('no marca huecos en datos consistentes', () => {
    const olas = [ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, tareas: ['t1'] })];
    const tareas = [tarea({ id: 't1', titulo: 'Tarea 1', olaId: 'ola-1' })];
    const agentes = [agente({ id: 'a1', nombre: 'Agente 1', tipo: 'escritor', modelo: 'test', medioId: 'm1' })];
    const medios = [medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 3, agentesActivos: 1, ramDisponibleMb: 2048 })];
    const suenos = [sueno({ id: 's1', titulo: 'Sueño con propuestas', descripcion: 'Tiene propuestas', area: 'test', propuestas: 5 })];
    const pubs = [publicacion({ id: 'p1', titulo: 'Pub con fuente', tipo: 'informe', estado: 'borrador', fuenteIds: ['t1'], alcance: 'privado' })];
    const huecos = huecosMetagenesis(olas, tareas, agentes, medios, suenos, pubs);
    expect(huecos.length).toBe(0);
  });
});

describe('construirGrafoMetagenesis', () => {
  it('crea el núcleo central con olas, tareas, agentes, medios, sueños y publicaciones', () => {
    const ahora = 5000;
    const entrada: EntradaPlantillaMetagenesis = {
      ahora,
      dueno: 'maggasukha',
      alcance: 'privado',
      olas: [
        ola({ id: 'ola-1', titulo: 'Fundación', numero: 1, estado: 'en_curso', tareas: ['t1', 't2'], ahora: 1000 }),
        ola({ id: 'ola-2', titulo: 'Expansión', numero: 2, estado: 'planificada', tareas: ['t3'], ahora: 2000 }),
      ],
      tareas: [
        tarea({ id: 't1', titulo: 'Configurar núcleo', olaId: 'ola-1', estado: 'integrada' }),
        tarea({ id: 't2', titulo: 'Diseñar motor', olaId: 'ola-1', estado: 'en_curso', agenteId: 'a1', medioId: 'm1' }),
        tarea({ id: 't3', titulo: 'Escribir tests', olaId: 'ola-2', estado: 'cola', dependeDe: ['t2'] }),
      ],
      agentes: [
        agente({ id: 'a1', nombre: 'Astra', tipo: 'escritor', modelo: 'nemotron-3-ultra', medioId: 'm1', tareaActualId: 't2', tiempoActivoMs: 600000 }),
        agente({ id: 'a2', nombre: 'Revisor', tipo: 'revisor', modelo: 'haiku', medioId: 'm1', tiempoActivoMs: 120000 }),
      ],
      medios: [
        medio({ id: 'm1', nombre: 'Mac Pro', tipo: 'mac', capacidad: 4, agentesActivos: 2, ramDisponibleMb: 8192 }),
        medio({ id: 'm2', nombre: 'Nube', tipo: 'nube', capacidad: 10, agentesActivos: 0, ramDisponibleMb: 32768 }),
      ],
      suenos: [
        sueno({ id: 's1', titulo: 'Autonomía total', descripcion: 'OS auto-gestionado', area: 'metagenesis', propuestas: 12, aceptadas: 5, rechazadas: 2, yaExisten: 1, encargadas: 3, integradas: 1 }),
      ],
      publicaciones: [
        publicacion({ id: 'pub1', titulo: 'Informe ola 1', tipo: 'informe', estado: 'publicado', fuenteIds: ['mg:tarea:t1', 'mg:tarea:t2'], alcance: 'publico' }),
      ],
    };

    const resultado = construirGrafoMetagenesis(entrada);

    // Núcleo central
    expect(resultado.grafo.nodos.has('mg:nucleo:metagenesis')).toBe(true);
    const nucleo = resultado.grafo.nodos.get('mg:nucleo:metagenesis')!;
    expect(nucleo.tipo).toBe('proyecto');
    expect(nucleo.capas).toContain('metagenesis');
    expect(nucleo.capas).toContain('nucleo');
    expect(resultado.padres.get('mg:nucleo:metagenesis')).toBeNull();

    // Olas
    expect(resultado.grafo.nodos.has('mg:ola:ola-1')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:ola:ola-2')).toBe(true);
    const ola1 = resultado.grafo.nodos.get('mg:ola:ola-1')!;
    expect(ola1.tipo).toBe('ola');
    expect(ola1.etiquetas).toContain('estado:en_curso');
    expect(ola1.etiquetas).toContain('num:1');
    expect(resultado.padres.get('mg:ola:ola-1')).toBe('mg:nucleo:metagenesis');

    // Tareas
    expect(resultado.grafo.nodos.has('mg:tarea:t1')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:tarea:t2')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:tarea:t3')).toBe(true);
    const t1 = resultado.grafo.nodos.get('mg:tarea:t1')!;
    expect(t1.tipo).toBe('tarea');
    expect(t1.etiquetas).toContain('estado:integrada');
    expect(resultado.padres.get('mg:tarea:t1')).toBe('mg:ola:ola-1');

    // Aristas de contención: núcleo -> olas
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:nucleo:metagenesis' && a.a === 'mg:ola:ola-1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de contención: ola -> tareas
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:ola:ola-1' && a.a === 'mg:tarea:t1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de prerrequisito: t2 -> t3
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:tarea:t2' && a.a === 'mg:tarea:t3' && a.tipo === 'prerrequisito',
      ),
    ).toBe(true);

    // Agentes
    expect(resultado.grafo.nodos.has('mg:agente:a1')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:agente:a2')).toBe(true);
    const a1 = resultado.grafo.nodos.get('mg:agente:a1')!;
    expect(a1.tipo).toBe('agente');
    expect(a1.etiquetas).toContain('escritor');
    expect(a1.etiquetas).toContain('modelo:nemotron-3-ultra');
    expect(resultado.padres.get('mg:agente:a1')).toBe('mg:medio:m1');

    // Aristas medio -> agente
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:medio:m1' && a.a === 'mg:agente:a1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas agente -> tarea actual
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:agente:a1' && a.a === 'mg:tarea:t2' && a.tipo === 'usa',
      ),
    ).toBe(true);

    // Medios
    expect(resultado.grafo.nodos.has('mg:medio:m1')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:medio:m2')).toBe(true);
    const m1 = resultado.grafo.nodos.get('mg:medio:m1')!;
    expect(m1.tipo).toBe('entidad');
    expect(m1.etiquetas).toContain('mac');
    expect(m1.etiquetas).toContain('capacidad:4');
    expect(resultado.padres.get('mg:medio:m1')).toBe('mg:nucleo:metagenesis');

    // Sueños
    expect(resultado.grafo.nodos.has('mg:sueno:s1')).toBe(true);
    const s1 = resultado.grafo.nodos.get('mg:sueno:s1')!;
    expect(s1.tipo).toBe('proyecto');
    expect(s1.etiquetas).toContain('propuestas:12');
    expect(s1.etiquetas).toContain('integradas:1');

    // Publicaciones
    expect(resultado.grafo.nodos.has('mg:pub:pub1')).toBe(true);
    const pub1 = resultado.grafo.nodos.get('mg:pub:pub1')!;
    expect(pub1.tipo).toBe('publicacion');
    expect(pub1.formato).toBe('informe');
    expect(pub1.alcance).toBe('publico');

    // Aristas publicación <- fuentes
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'mg:tarea:t1' && a.a === 'mg:pub:pub1' && a.tipo === 'deriva',
      ),
    ).toBe(true);

// Siguiente paso: ola-1 está en_curso, t1 integrada, t2 en_curso, t3 en cola pero depende de t2 (no integrada) y está en ola-2 (planificada)
    // siguienteTareaRecomendada solo mira la primera ola en_curso (ola-1), donde t2 es la primera en_curso
    expect(resultado.siguientePaso).toBe('t2');
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 1,
      olas: [ola({ id: 'ola-1', titulo: 'Ola', numero: 1, tareas: [] })],
      tareas: [tarea({ id: 't1', titulo: 'Tarea', olaId: 'ola-1' })],
      agentes: [agente({ id: 'a1', nombre: 'Agente', tipo: 'escritor', modelo: 'test', medioId: 'm1' })],
      medios: [medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 1, agentesActivos: 1, ramDisponibleMb: 1024 })],
      suenos: [sueno({ id: 's1', titulo: 'Sueño', descripcion: 'Desc', area: 'test' })],
      publicaciones: [publicacion({ id: 'p1', titulo: 'Pub', tipo: 'informe', estado: 'borrador', fuenteIds: [], alcance: 'privado' })],
    };
    const resultado = construirGrafoMetagenesis(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en todos los nodos', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 100,
      dueno: 'usuario-x',
      alcance: 'grupo',
      olas: [ola({ id: 'ola-1', titulo: 'Ola', numero: 1, tareas: ['t1'] })],
      tareas: [tarea({ id: 't1', titulo: 'Tarea', olaId: 'ola-1' })],
      agentes: [agente({ id: 'a1', nombre: 'Agente', tipo: 'escritor', modelo: 'test', medioId: 'm1' })],
      medios: [medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 1, agentesActivos: 1, ramDisponibleMb: 1024 })],
      suenos: [sueno({ id: 's1', titulo: 'Sueño', descripcion: 'Desc', area: 'test' })],
      publicaciones: [publicacion({ id: 'p1', titulo: 'Pub', tipo: 'informe', estado: 'borrador', fuenteIds: [], alcance: 'publico' })],
    };
    const resultado = construirGrafoMetagenesis(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(nodo.dueno).toBe('usuario-x');
      if (nodo.tipo === 'publicacion') {
        expect(nodo.alcance).toBe('publico');
      } else {
        expect(nodo.alcance).toBe('grupo');
      }
    }
  });

  it('calcula pesos según estado y actividad', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 2000,
      olas: [
        ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, estado: 'en_curso', tareas: ['t1'] }),
        ola({ id: 'ola-2', titulo: 'Ola 2', numero: 2, estado: 'completada', tareas: [] }),
      ],
      tareas: [
        tarea({ id: 't1', titulo: 'Tarea integrada', olaId: 'ola-1', estado: 'integrada' }),
        tarea({ id: 't2', titulo: 'Tarea en curso', olaId: 'ola-1', estado: 'en_curso' }),
        tarea({ id: 't3', titulo: 'Tarea en cola', olaId: 'ola-1', estado: 'cola' }),
        tarea({ id: 't4', titulo: 'Tarea bloqueada', olaId: 'ola-1', estado: 'bloqueada' }),
      ],
      agentes: [
        agente({ id: 'a1', nombre: 'Director', tipo: 'director', modelo: 'test', medioId: 'm1', tiempoActivoMs: 3600000 }),
        agente({ id: 'a2', nombre: 'Escritor', tipo: 'escritor', modelo: 'test', medioId: 'm1', tiempoActivoMs: 60000 }),
      ],
      medios: [
        medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 4, agentesActivos: 2, ramDisponibleMb: 4096 }),
        medio({ id: 'm2', nombre: 'Nube libre', tipo: 'nube', capacidad: 10, agentesActivos: 0, ramDisponibleMb: 32768 }),
      ],
      suenos: [
        sueno({ id: 's1', titulo: 'Sueño activo', descripcion: 'Desc', area: 'test', propuestas: 10, aceptadas: 8, integradas: 2 }),
        sueno({ id: 's2', titulo: 'Sueño nuevo', descripcion: 'Desc', area: 'test', propuestas: 0 }),
      ],
      publicaciones: [
        publicacion({ id: 'p1', titulo: 'Publicado', tipo: 'informe', estado: 'publicado', fuenteIds: [], alcance: 'publico' }),
        publicacion({ id: 'p2', titulo: 'Borrador', tipo: 'informe', estado: 'borrador', fuenteIds: [], alcance: 'privado' }),
      ],
    };
    const resultado = construirGrafoMetagenesis(entrada);

    const tIntegrada = resultado.grafo.nodos.get('mg:tarea:t1')!;
    const tEnCurso = resultado.grafo.nodos.get('mg:tarea:t2')!;
    const tCola = resultado.grafo.nodos.get('mg:tarea:t3')!;
    const tBloqueada = resultado.grafo.nodos.get('mg:tarea:t4')!;
    expect(tIntegrada.peso).toBeGreaterThan(tEnCurso.peso);
    expect(tEnCurso.peso).toBeGreaterThan(tCola.peso);
    expect(tCola.peso).toBeGreaterThan(tBloqueada.peso);

    const aDirector = resultado.grafo.nodos.get('mg:agente:a1')!;
    const aEscritor = resultado.grafo.nodos.get('mg:agente:a2')!;
    expect(aDirector.peso).toBeGreaterThanOrEqual(aEscritor.peso);

    const mMac = resultado.grafo.nodos.get('mg:medio:m1')!;
    const mNube = resultado.grafo.nodos.get('mg:medio:m2')!;
    expect(mNube.peso).toBeGreaterThan(mMac.peso); // nube libre > mac con uso

    const sActivo = resultado.grafo.nodos.get('mg:sueno:s1')!;
    const sNuevo = resultado.grafo.nodos.get('mg:sueno:s2')!;
    expect(sActivo.peso).toBeGreaterThan(sNuevo.peso);

    const pPublicado = resultado.grafo.nodos.get('mg:pub:p1')!;
    const pBorrador = resultado.grafo.nodos.get('mg:pub:p2')!;
    expect(pPublicado.peso).toBeGreaterThan(pBorrador.peso);
  });

  it('devuelve el siguiente paso: primera tarea en cola con deps resueltas, o en_curso', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 3000,
      olas: [
        ola({ id: 'ola-1', titulo: 'Ola 1', numero: 1, estado: 'en_curso', tareas: ['t1', 't2', 't3'] }),
      ],
      tareas: [
        tarea({ id: 't1', titulo: 'T1', olaId: 'ola-1', estado: 'integrada' }),
        tarea({ id: 't2', titulo: 'T2', olaId: 'ola-1', estado: 'cola', dependeDe: ['t1'] }),
        tarea({ id: 't3', titulo: 'T3', olaId: 'ola-1', estado: 'en_curso' }),
      ],
      agentes: [],
      medios: [medio({ id: 'm1', nombre: 'Mac', tipo: 'mac', capacidad: 1, agentesActivos: 0, ramDisponibleMb: 1024 })],
      suenos: [],
      publicaciones: [],
    };
    const resultado = construirGrafoMetagenesis(entrada);
    expect(resultado.siguientePaso).toBe('t2');
  });

  it('string literals para tipo de medio se infieren correctamente sin casting', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 4000,
      olas: [ola({ id: 'ola-1', titulo: 'Ola tipos', numero: 1, estado: 'en_curso', tareas: ['t1'] })],
      tareas: [tarea({ id: 't1', titulo: 'T1', olaId: 'ola-1' })],
      agentes: [],
      medios: [
        medio({ id: 'mac', nombre: 'Mac', tipo: 'mac', capacidad: 2, agentesActivos: 1, ramDisponibleMb: 4096 }),
        medio({ id: 'maggabox', nombre: 'Maggabox', tipo: 'maggabox', capacidad: 3, agentesActivos: 0, ramDisponibleMb: 8192 }),
        medio({ id: 'a1', nombre: 'A1', tipo: 'a1', capacidad: 5, agentesActivos: 1, ramDisponibleMb: 16384 }),
        medio({ id: 'nube', nombre: 'Nube libre', tipo: 'nube', capacidad: 10, agentesActivos: 0, ramDisponibleMb: 32768 }),
      ],
      suenos: [],
      publicaciones: [],
    };
    const resultado = construirGrafoMetagenesis(entrada);

    expect(resultado.grafo.nodos.has('mg:medio:mac')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:medio:maggabox')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:medio:a1')).toBe(true);
    expect(resultado.grafo.nodos.has('mg:medio:nube')).toBe(true);

    const mac = resultado.grafo.nodos.get('mg:medio:mac')!;
    expect(mac.etiquetas).toContain('mac');

    const maggabox = resultado.grafo.nodos.get('mg:medio:maggabox')!;
    expect(maggabox.etiquetas).toContain('maggabox');

    const a1 = resultado.grafo.nodos.get('mg:medio:a1')!;
    expect(a1.etiquetas).toContain('a1');

    const nube = resultado.grafo.nodos.get('mg:medio:nube')!;
    expect(nube.etiquetas).toContain('nube');
  });

  it('pesos medio calculados correctamente según tipo y uso', () => {
    const entrada: EntradaPlantillaMetagenesis = {
      ahora: 5000,
      olas: [ola({ id: 'ola-1', titulo: 'Ola pesos', numero: 1, estado: 'en_curso', tareas: [] })],
      tareas: [],
      agentes: [],
      medios: [
        medio({ id: 'mac-0', nombre: 'Mac sin uso', tipo: 'mac', capacidad: 4, agentesActivos: 0, ramDisponibleMb: 8192 }),
        medio({ id: 'mac-alto', nombre: 'Mac alto uso', tipo: 'mac', capacidad: 2, agentesActivos: 2, ramDisponibleMb: 4096 }),
        medio({ id: 'nube-0', nombre: 'Nube libre', tipo: 'nube', capacidad: 10, agentesActivos: 0, ramDisponibleMb: 32768 }),
        medio({ id: 'nube-alto', nombre: 'Nube saturada', tipo: 'nube', capacidad: 2, agentesActivos: 2, ramDisponibleMb: 16384 }),
      ],
      suenos: [],
      publicaciones: [],
    };
    const resultado = construirGrafoMetagenesis(entrada);

    const macSinUso = resultado.grafo.nodos.get('mg:medio:mac-0')!;
    const macAltoUso = resultado.grafo.nodos.get('mg:medio:mac-alto')!;
    const nubeLibre = resultado.grafo.nodos.get('mg:medio:nube-0')!;
    const nubeSaturada = resultado.grafo.nodos.get('mg:medio:nube-alto')!;

    expect(nubeLibre.peso).toBeGreaterThan(macAltoUso.peso);
    expect(macSinUso.peso).toBeGreaterThan(macAltoUso.peso);
    expect(nubeLibre.peso).toBeGreaterThan(nubeSaturada.peso);
  });
});