import { describe, it, expect } from 'vitest';
import {
  construirGrafoProcesos,
  huecosProcesos,
  type EntradaPlantillaProcesos,
  type ProcesoEntrada,
  type AgenteEntrada,
  type PasoEntrada,
  type FalloEntrada,
  type RelevoEntrada,
} from '../plantillas/procesos';

function proceso(parcial: Partial<ProcesoEntrada> & Pick<ProcesoEntrada, 'id' | 'nivel' | 'titulo' | 'director'>): ProcesoEntrada {
  const ahora = 5000;
  return {
    estado: 'en_marcha',
    agentes: [],
    pasos: [],
    dependencias: [],
    t_inicio: ahora - 1000,
    t_actualizacion: ahora,
    ...parcial,
  };
}

function agente(parcial: Partial<AgenteEntrada> & Pick<AgenteEntrada, 'id' | 'nombre' | 'modelo' | 'medio'>): AgenteEntrada {
  return {
    estado: 'en_marcha',
    tiempoSegundos: 600,
    pasosActuales: [],
    fallos: [],
    ...parcial,
  };
}

function paso(parcial: Partial<PasoEntrada> & Pick<PasoEntrada, 'tipo' | 'agenteId'>): PasoEntrada {
  const ahora = 5000;
  return {
    estado: 'en_marcha',
    t_inicio: ahora - 500,
    t_fin: null,
    resultado: 'en_curso',
    ...parcial,
  };
}

function fallo(parcial: Partial<FalloEntrada> & Pick<FalloEntrada, 'paso' | 'motivo' | 'agenteId'>): FalloEntrada {
  return {
    t: 4500,
    ...parcial,
  };
}

function relevo(parcial: Partial<RelevoEntrada> & Pick<RelevoEntrada, 'procesoId' | 'de' | 'a' | 'medio' | 'modelo'>): RelevoEntrada {
  return {
    t: 4800,
    ...parcial,
  };
}

describe('huecosProcesos', () => {
  it('señala procesos sin agentes', () => {
    const procesos = [
      proceso({ id: 'p1', nivel: 'genesis', titulo: 'Proceso vacío', director: 'Dir' }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.entidadId === 'p1' && h.motivo === 'proceso-sin-agentes')).toBe(true);
  });

  it('señala procesos sin pasos', () => {
    const procesos = [
      proceso({ id: 'p1', nivel: 'genesis', titulo: 'Proceso sin pasos', director: 'Dir', agentes: [agente({ id: 'a1', nombre: 'A', modelo: 'm', medio: 'h' })] }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.entidadId === 'p1' && h.motivo === 'proceso-sin-pasos')).toBe(true);
  });

  it('señala agentes sin pasos asignados', () => {
    const procesos = [
      proceso({
        id: 'p1',
        nivel: 'genesis',
        titulo: 'Proceso',
        director: 'Dir',
        agentes: [agente({ id: 'a1', nombre: 'Agente 1', modelo: 'm', medio: 'h' })],
        pasos: [paso({ tipo: 'leer', agenteId: 'a2' })],
      }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.entidadId === 'a1' && h.motivo === 'agente-sin-pasos')).toBe(true);
  });

  it('señala pasos que referencian agentes inexistentes', () => {
    const procesos = [
      proceso({
        id: 'p1',
        nivel: 'genesis',
        titulo: 'Proceso',
        director: 'Dir',
        agentes: [agente({ id: 'a1', nombre: 'Agente 1', modelo: 'm', medio: 'h' })],
        pasos: [paso({ tipo: 'leer', agenteId: 'a-inexistente' })],
      }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.motivo === 'paso-sin-agente')).toBe(true);
  });

  it('señala dependencias rotas', () => {
    const procesos = [
      proceso({ id: 'p1', nivel: 'genesis', titulo: 'Proceso 1', director: 'Dir', dependencias: ['p-inexistente'] }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.entidadId === 'p1' && h.motivo === 'dependencia-rota')).toBe(true);
  });

  it('señala relevos que referencian procesos inexistentes', () => {
    const procesos = [proceso({ id: 'p1', nivel: 'genesis', titulo: 'Proceso', director: 'Dir' })];
    const relevos = [relevo({ procesoId: 'p-inexistente', de: 'p-inexistente:algo', a: 'p1:otro', medio: 'h', modelo: 'm' })];
    const huecos = huecosProcesos(procesos, relevos);
    expect(huecos.some((h) => h.motivo === 'relevo-sin-proceso')).toBe(true);
  });

  it('señala agentes en estado fallando sin fallos registrados', () => {
    const procesos = [
      proceso({
        id: 'p1',
        nivel: 'genesis',
        titulo: 'Proceso',
        director: 'Dir',
        agentes: [agente({ id: 'a1', nombre: 'Agente fallando', modelo: 'm', medio: 'h', estado: 'fallando' })],
        pasos: [paso({ tipo: 'leer', agenteId: 'a1' })],
      }),
    ];
    const huecos = huecosProcesos(procesos, []);
    expect(huecos.some((h) => h.entidadId === 'a1' && h.motivo === 'agente-fallando-sin-fallo')).toBe(true);
  });

  it('no marca huecos en datos consistentes', () => {
    const ahora = 5000;
    const procesos = [
      proceso({
        id: 'p1',
        nivel: 'genesis',
        titulo: 'Proceso Genesis',
        director: 'Director',
        agentes: [
          agente({ id: 'a1', nombre: 'Escritor', modelo: 'nemotron', medio: 'mando' }),
          agente({ id: 'a2', nombre: 'Revisor', modelo: 'haiku', medio: 'hermes' }),
        ],
        pasos: [
          paso({ tipo: 'leer', agenteId: 'a1', t_inicio: ahora - 1000 }),
          paso({ tipo: 'escribir', agenteId: 'a1', t_inicio: ahora - 500 }),
          paso({ tipo: 'revisar', agenteId: 'a2', t_inicio: ahora - 200 }),
        ],
      }),
      proceso({
        id: 'p2',
        nivel: 'poligenesis',
        titulo: 'Proceso PoliGenesis',
        director: 'Facilitador',
        dependencias: ['p1'],
        agentes: [agente({ id: 'a3', nombre: 'Coordinador', modelo: 'gpt', medio: 'claude' })],
        pasos: [paso({ tipo: 'leer', agenteId: 'a3' })],
      }),
    ];
    const relevos = [relevo({ procesoId: 'p1', de: 'a1', a: 'a2', medio: 'hermes', modelo: 'haiku' })];
    const huecos = huecosProcesos(procesos, relevos);
    expect(huecos.length).toBe(0);
  });
});

describe('construirGrafoProcesos', () => {
  it('crea grafo con procesos de los tres niveles, agentes, pasos, fallos y relevos', () => {
    const ahora = 10000;
    const entrada: EntradaPlantillaProcesos = {
      ahora,
      dueno: 'maggasukha',
      alcance: 'privado',
      procesos: [
        proceso({
          id: 'gen-1',
          nivel: 'genesis',
          titulo: 'Enjambre Genesis',
          director: 'Orquestador',
          agentes: [
            agente({ id: 'ag1', nombre: 'Escritor Genesis', modelo: 'nemotron-3-ultra', medio: 'mando', tiempoSegundos: 1200 }),
            agente({ id: 'ag2', nombre: 'Revisor Genesis', modelo: 'haiku', medio: 'hermes', tiempoSegundos: 300, estado: 'esperando' }),
          ],
          pasos: [
            paso({ tipo: 'leer', agenteId: 'ag1', t_inicio: ahora - 2000, resultado: 'exito', t_fin: ahora - 1500 }),
            paso({ tipo: 'escribir', agenteId: 'ag1', t_inicio: ahora - 1500, resultado: 'en_curso' }),
            paso({ tipo: 'revisar', agenteId: 'ag2', t_inicio: 0, resultado: 'sin_dato', estado: 'esperando' }),
          ],
        }),
        proceso({
          id: 'poly-1',
          nivel: 'poligenesis',
          titulo: 'Propuesta Educación',
          director: 'Facilitador Grupo',
          dependencias: ['gen-1'],
          agentes: [
            agente({ id: 'ag3', nombre: 'Redactor', modelo: 'gpt-4o', medio: 'claude', tiempoSegundos: 2400 }),
            agente({ id: 'ag4', nombre: 'Validador', modelo: 'llama-3.1-70b', medio: 'terminal', tiempoSegundos: 600, estado: 'fallando', fallos: [fallo({ paso: 'revisar', motivo: 'Falta alcance en archivos', agenteId: 'ag4' })] }),
          ],
          pasos: [
            paso({ tipo: 'leer', agenteId: 'ag3', t_inicio: ahora - 4000, resultado: 'exito', t_fin: ahora - 3500 }),
            paso({ tipo: 'escribir', agenteId: 'ag3', t_inicio: ahora - 3500, resultado: 'en_curso' }),
            paso({ tipo: 'revisar', agenteId: 'ag4', t_inicio: ahora - 7000, resultado: 'fallo', t_fin: ahora - 4000, estado: 'fallando' }),
          ],
        }),
        proceso({
          id: 'meta-1',
          nivel: 'metagenesis',
          titulo: 'Coordinación General',
          director: 'Director MetaGenesis',
          dependencias: ['poly-1'],
          agentes: [
            agente({ id: 'ag5', nombre: 'Orquestador Principal', modelo: 'nemotron-3-ultra', medio: 'mando', tiempoSegundos: 3600, pasosActuales: ['integrar'] }),
            agente({ id: 'ag6', nombre: 'Jev', modelo: 'llama-3.1-70b', medio: 'hermes', tiempoSegundos: 120, pasosActuales: ['revisar'] }),
          ],
          pasos: [
            paso({ tipo: 'leer', agenteId: 'ag5', t_inicio: ahora - 11000, resultado: 'exito', t_fin: ahora - 9000 }),
            paso({ tipo: 'escribir', agenteId: 'ag5', t_inicio: ahora - 9000, resultado: 'exito', t_fin: ahora - 5000 }),
            paso({ tipo: 'probar', agenteId: 'ag5', t_inicio: ahora - 5000, resultado: 'exito', t_fin: ahora - 3000 }),
            paso({ tipo: 'revisar', agenteId: 'ag6', t_inicio: ahora - 3000, resultado: 'en_curso' }),
            paso({ tipo: 'integrar', agenteId: 'ag5', t_inicio: 0, resultado: 'sin_dato', estado: 'esperando' }),
          ],
        }),
      ],
      relevos: [
        relevo({ procesoId: 'gen-1', de: 'ag1', a: 'ag2', medio: 'hermes', modelo: 'haiku' }),
        relevo({ procesoId: 'poly-1', de: 'ag3', a: 'ag4', medio: 'terminal', modelo: 'llama-3.1-70b' }),
      ],
    };

    const resultado = construirGrafoProcesos(entrada);

    // Procesos
    expect(resultado.grafo.nodos.has('proc:gen-1')).toBe(true);
    expect(resultado.grafo.nodos.has('proc:poly-1')).toBe(true);
    expect(resultado.grafo.nodos.has('proc:meta-1')).toBe(true);

    const procGen = resultado.grafo.nodos.get('proc:gen-1')!;
    expect(procGen.tipo).toBe('proceso');
    expect(procGen.capas).toContain('genesis');
    expect(procGen.etiquetas).toContain('nivel:genesis');
    expect(procGen.etiquetas).toContain('estado:en_marcha');
    expect(resultado.padres.get('proc:gen-1')).toBeNull();

    const procPoly = resultado.grafo.nodos.get('proc:poly-1')!;
    expect(procPoly.capas).toContain('poligenesis');
    expect(procPoly.etiquetas).toContain('nivel:poligenesis');

    const procMeta = resultado.grafo.nodos.get('proc:meta-1')!;
    expect(procMeta.capas).toContain('metagenesis');
    expect(procMeta.etiquetas).toContain('nivel:metagenesis');

    // Directores
    expect(resultado.grafo.nodos.has('dir:gen-1')).toBe(true);
    const dirGen = resultado.grafo.nodos.get('dir:gen-1')!;
    expect(dirGen.tipo).toBe('entidad');
    expect(dirGen.titulo).toBe('Director: Orquestador');
    expect(resultado.padres.get('dir:gen-1')).toBe('proc:gen-1');

    // Agentes
    expect(resultado.grafo.nodos.has('agt:ag1')).toBe(true);
    expect(resultado.grafo.nodos.has('agt:ag2')).toBe(true);
    expect(resultado.grafo.nodos.has('agt:ag3')).toBe(true);
    expect(resultado.grafo.nodos.has('agt:ag4')).toBe(true);
    expect(resultado.grafo.nodos.has('agt:ag5')).toBe(true);
    expect(resultado.grafo.nodos.has('agt:ag6')).toBe(true);

    const ag1 = resultado.grafo.nodos.get('agt:ag1')!;
    expect(ag1.tipo).toBe('agente');
    expect(ag1.etiquetas).toContain('modelo:nemotron-3-ultra');
    expect(ag1.etiquetas).toContain('medio:mando');
    expect(ag1.etiquetas).toContain('estado:en_marcha');
    expect(resultado.padres.get('agt:ag1')).toBe('proc:gen-1');

    const ag4 = resultado.grafo.nodos.get('agt:ag4')!;
    expect(ag4.etiquetas).toContain('estado:fallando');
    expect(ag4.etiquetas.some((e) => e.startsWith('fallo:') && e.includes('revisar'))).toBe(true);

    // Pasos
    expect(resultado.grafo.nodos.has('paso:gen-1:leer')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:gen-1:escribir')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:gen-1:revisar')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:poly-1:leer')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:poly-1:escribir')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:poly-1:revisar')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:meta-1:leer')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:meta-1:escribir')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:meta-1:probar')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:meta-1:revisar')).toBe(true);
    expect(resultado.grafo.nodos.has('paso:meta-1:integrar')).toBe(true);

    const pasoLeerGen = resultado.grafo.nodos.get('paso:gen-1:leer')!;
    expect(pasoLeerGen.tipo).toBe('tarea');
    expect(pasoLeerGen.etiquetas).toContain('paso:leer');
    expect(pasoLeerGen.etiquetas).toContain('resultado:exito');
    expect(resultado.padres.get('paso:gen-1:leer')).toBe('agt:ag1');

    // Fallos
    expect(resultado.grafo.nodos.has('fallo:poly-1:revisar:4500')).toBe(true);
    const falloNode = resultado.grafo.nodos.get('fallo:poly-1:revisar:4500')!;
    expect(falloNode.tipo).toBe('tarea');
    expect(falloNode.etiquetas).toContain('fallo');
    expect(falloNode.etiquetas.some((e) => e.startsWith('motivo:') && e.includes('Falta_alcance'))).toBe(true);

    // Relevos
    expect(resultado.grafo.nodos.has('relevo:gen-1:ag1-ag2:4800')).toBe(true);
    const relevoNode = resultado.grafo.nodos.get('relevo:gen-1:ag1-ag2:4800')!;
    expect(relevoNode.tipo).toBe('proceso');
    expect(relevoNode.etiquetas).toContain('relevo');
    expect(relevoNode.etiquetas).toContain('de:ag1');
    expect(relevoNode.etiquetas).toContain('a:ag2');

    // Aristas de contención: proceso -> director
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'proc:gen-1' && a.a === 'dir:gen-1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de contención: proceso -> agente
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'proc:gen-1' && a.a === 'agt:ag1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de contención: agente -> paso
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'agt:ag1' && a.a === 'paso:gen-1:leer' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de señal: agente -> fallo
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'agt:ag4' && a.a === 'fallo:poly-1:revisar:4500' && a.tipo === 'senal',
      ),
    ).toBe(true);

    // Aristas de dependencia: proceso -> proceso dependencia
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'proc:poly-1' && a.a === 'proc:gen-1' && a.tipo === 'depende',
      ),
    ).toBe(true);

    // Aristas de relevos
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'proc:gen-1' && a.a === 'relevo:gen-1:ag1-ag2:4800' && a.tipo === 'senal',
      ),
    ).toBe(true);

    // Huecos
    expect(resultado.huecos.length).toBe(0);
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const entrada: EntradaPlantillaProcesos = {
      ahora: 1,
      procesos: [
        proceso({
          id: 'p1',
          nivel: 'genesis',
          titulo: 'Proceso',
          director: 'Dir',
          agentes: [agente({ id: 'a1', nombre: 'Agente', modelo: 'test', medio: 'h' })],
          pasos: [paso({ tipo: 'leer', agenteId: 'a1' })],
        }),
      ],
      relevos: [],
    };
    const resultado = construirGrafoProcesos(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en todos los nodos', () => {
    const entrada: EntradaPlantillaProcesos = {
      ahora: 100,
      dueno: 'usuario-x',
      alcance: 'grupo',
      procesos: [
        proceso({
          id: 'p1',
          nivel: 'genesis',
          titulo: 'Proceso',
          director: 'Dir',
          agentes: [agente({ id: 'a1', nombre: 'Agente', modelo: 'test', medio: 'h' })],
          pasos: [paso({ tipo: 'leer', agenteId: 'a1' })],
        }),
      ],
      relevos: [],
    };
    const resultado = construirGrafoProcesos(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(nodo.dueno).toBe('usuario-x');
      expect(nodo.alcance).toBe('grupo');
    }
  });

  it('calcula pesos según estado y actividad', () => {
    const ahora = 5000;
    const entrada: EntradaPlantillaProcesos = {
      ahora,
      procesos: [
        proceso({
          id: 'p1',
          nivel: 'genesis',
          titulo: 'En marcha',
          director: 'Dir',
          estado: 'en_marcha',
          agentes: [
            agente({ id: 'a1', nombre: 'Activo', modelo: 'm', medio: 'h', estado: 'en_marcha', tiempoSegundos: 3600 }),
            agente({ id: 'a2', nombre: 'Esperando', modelo: 'm', medio: 'h', estado: 'esperando', tiempoSegundos: 600 }),
            agente({ id: 'a3', nombre: 'Fallando', modelo: 'm', medio: 'h', estado: 'fallando', tiempoSegundos: 100, fallos: [fallo({ paso: 'revisar', motivo: 'Falta alcance', agenteId: 'a3' })] }),
          ],
          pasos: [
            paso({ tipo: 'leer', agenteId: 'a1', t_inicio: ahora - 1000, resultado: 'exito', t_fin: ahora - 500 }),
            paso({ tipo: 'escribir', agenteId: 'a1', t_inicio: ahora - 500, resultado: 'en_curso' }),
            paso({ tipo: 'probar', agenteId: 'a2', t_inicio: 0, resultado: 'sin_dato', estado: 'esperando' }),
            paso({ tipo: 'revisar', agenteId: 'a3', t_inicio: ahora - 2000, resultado: 'fallo', t_fin: ahora - 1000, estado: 'fallando' }),
          ],
        }),
      ],
      relevos: [],
    };
    const resultado = construirGrafoProcesos(entrada);

    const procEnMarcha = resultado.grafo.nodos.get('proc:p1')!;
    const agActivo = resultado.grafo.nodos.get('agt:a1')!;
    const agEsperando = resultado.grafo.nodos.get('agt:a2')!;
    const agFallando = resultado.grafo.nodos.get('agt:a3')!;
    const pasoExito = resultado.grafo.nodos.get('paso:p1:leer')!;
    const pasoEnCurso = resultado.grafo.nodos.get('paso:p1:escribir')!;
    const pasoEsperando = resultado.grafo.nodos.get('paso:p1:probar')!;
    const pasoFallo = resultado.grafo.nodos.get('paso:p1:revisar')!;
    const falloNode = resultado.grafo.nodos.get('fallo:p1:revisar:4500')!;

    // Proceso en_marcha > esperando > fallando (pero solo hay un proceso)
    expect(procEnMarcha.peso).toBe(0.9);

    // Agente: en_marcha > esperando > fallando
    expect(agActivo.peso).toBeGreaterThan(agEsperando.peso);
    expect(agEsperando.peso).toBeGreaterThan(agFallando.peso);

    // Paso: exito > en_curso > sin_dato/esperando > fallo
    expect(pasoExito.peso).toBe(1.0);
    expect(pasoEnCurso.peso).toBe(0.8);
    expect(pasoFallo.peso).toBe(0.3);

    // Fallo tiene peso bajo
    expect(falloNode.peso).toBe(0.2);
  });

  it('incluye capas correctas por nivel', () => {
    const entrada: EntradaPlantillaProcesos = {
      ahora: 1000,
      procesos: [
        proceso({ id: 'g1', nivel: 'genesis', titulo: 'G', director: 'D', agentes: [agente({ id: 'a1', nombre: 'A', modelo: 'm', medio: 'h' })], pasos: [paso({ tipo: 'leer', agenteId: 'a1' })] }),
        proceso({ id: 'p1', nivel: 'poligenesis', titulo: 'P', director: 'D', agentes: [agente({ id: 'a2', nombre: 'A', modelo: 'm', medio: 'h' })], pasos: [paso({ tipo: 'leer', agenteId: 'a2' })] }),
        proceso({ id: 'm1', nivel: 'metagenesis', titulo: 'M', director: 'D', agentes: [agente({ id: 'a3', nombre: 'A', modelo: 'm', medio: 'h' })], pasos: [paso({ tipo: 'leer', agenteId: 'a3' })] }),
      ],
      relevos: [],
    };
    const resultado = construirGrafoProcesos(entrada);

    expect(resultado.grafo.nodos.get('proc:g1')?.capas).toContain('genesis');
    expect(resultado.grafo.nodos.get('proc:p1')?.capas).toContain('poligenesis');
    expect(resultado.grafo.nodos.get('proc:m1')?.capas).toContain('metagenesis');

    expect(resultado.grafo.nodos.get('agt:a1')?.capas).toContain('g1');
    expect(resultado.grafo.nodos.get('agt:a2')?.capas).toContain('p1');
    expect(resultado.grafo.nodos.get('agt:a3')?.capas).toContain('m1');
    expect(resultado.grafo.nodos.get('agt:a1')?.capas).toContain('procesos');
    expect(resultado.grafo.nodos.get('agt:a1')?.capas).toContain('agentes');
    expect(resultado.grafo.nodos.get('agt:a2')?.capas).toContain('procesos');
    expect(resultado.grafo.nodos.get('agt:a2')?.capas).toContain('agentes');
    expect(resultado.grafo.nodos.get('agt:a3')?.capas).toContain('procesos');
    expect(resultado.grafo.nodos.get('agt:a3')?.capas).toContain('agentes');
  });
});