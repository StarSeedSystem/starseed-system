import { describe, it, expect } from 'vitest';
import {
  construirGrafoCreacion,
  formatosRecursoValidos,
  huecosProyecto,
  siguienteVersionRecomendada,
  versionColaborador,
  type EntradaPlantillaCreacion,
  type ProyectoCreacion,
  type RecursoCreacion,
  type VersionProyecto,
  type ColaboradorProyecto,
} from '../plantillas/creacion';

function proyecto(parcial: Partial<ProyectoCreacion> & Pick<ProyectoCreacion, 'id' | 'titulo'>): ProyectoCreacion {
  return {
    dueno: 'usuario-1',
    alcance: 'privado',
    capas: [],
    recursos: [],
    versiones: [],
    colaboradores: [],
    ...parcial,
  };
}

function recurso(parcial: Partial<RecursoCreacion> & Pick<RecursoCreacion, 'id' | 'titulo' | 'formato' | 'ref'>): RecursoCreacion {
  return {
    capaId: 'capa-base',
    versionId: 'v1',
    ...parcial,
  };
}

function version(parcial: Partial<VersionProyecto> & Pick<VersionProyecto, 'id' | 'titulo'>): VersionProyecto {
  return {
    padreId: null,
    ramas: [],
    ...parcial,
  };
}

function colaborador(parcial: Partial<ColaboradorProyecto> & Pick<ColaboradorProyecto, 'id' | 'nombre' | 'rol'>): ColaboradorProyecto {
  return {
    alcance: 'grupo',
    ...parcial,
  };
}

describe('formatosRecursoValidos', () => {
  it('incluye todos los formatos del contrato Multiverso 5D', () => {
    expect(formatosRecursoValidos).toContain('texto');
    expect(formatosRecursoValidos).toContain('imagen');
    expect(formatosRecursoValidos).toContain('video');
    expect(formatosRecursoValidos).toContain('audio');
    expect(formatosRecursoValidos).toContain('modelo3d');
    expect(formatosRecursoValidos).toContain('documento');
    expect(formatosRecursoValidos).toContain('pizarra');
    expect(formatosRecursoValidos).toContain('presentacion');
    expect(formatosRecursoValidos).toContain('enlace');
    expect(formatosRecursoValidos).toContain('flujo');
  });
});

describe('siguienteVersionRecomendada', () => {
  it('elige la versión más reciente con ramas activas', () => {
    const versiones = [
      version({ id: 'v1', titulo: 'Versión 1', ramas: ['r1'] }),
      version({ id: 'v2', titulo: 'Versión 2', ramas: [] }),
      version({ id: 'v3', titulo: 'Versión 3', ramas: ['r2', 'r3'] }),
    ];
    expect(siguienteVersionRecomendada(versiones)).toBe('v3');
  });

  it('devuelve null si no hay versiones', () => {
    expect(siguienteVersionRecomendada([])).toBeNull();
  });

  it('devuelve null si todas las versiones están vacías', () => {
    const versiones = [version({ id: 'v1', titulo: 'V1', ramas: [] })];
    expect(siguienteVersionRecomendada(versiones)).toBeNull();
  });
});

describe('huecosProyecto', () => {
  it('señala proyectos sin capas', () => {
    const proyectos = [proyecto({ id: 'p1', titulo: 'Proyecto vacío' })];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.proyectoId === 'p1' && h.motivo === 'sin-capas')).toBe(true);
  });

  it('señala capas sin recursos', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Con capa vacía',
        capas: [{ id: 'c1', titulo: 'Capa base' }],
      }),
    ];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.proyectoId === 'p1' && h.motivo === 'capa-sin-recursos')).toBe(true);
  });

  it('señala recursos sin referencia', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Con recurso roto',
        capas: [{ id: 'c1', titulo: 'Capa base' }],
        recursos: [recurso({ id: 'r1', titulo: 'Recurso sin ref', formato: 'texto', ref: '   ' })],
      }),
    ];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.proyectoId === 'p1' && h.motivo === 'recurso-sin-ref')).toBe(true);
  });

  it('señala versiones huérfanas (sin padre ni ramas)', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Con versión huérfana',
        versiones: [version({ id: 'v2', titulo: 'Versión aislada' })],
      }),
    ];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.proyectoId === 'p1' && h.motivo === 'version-huerfana')).toBe(true);
  });

  it('no marca como hueco la versión raíz sin padre', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Con versión raíz',
        versiones: [version({ id: 'v1', titulo: 'Raíz', padreId: null })],
      }),
    ];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.motivo === 'version-huerfana')).toBe(false);
  });

  it('señala colaboradores sin rol definido', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Con colaborador sin rol',
        colaboradores: [colaborador({ id: 'col1', nombre: 'Ana', rol: '' })],
      }),
    ];
    const huecos = huecosProyecto(proyectos);
    expect(huecos.some((h) => h.proyectoId === 'p1' && h.motivo === 'colaborador-sin-rol')).toBe(true);
  });
});

describe('versionColaborador', () => {
  it('devuelve las versiones donde colabora una persona', () => {
    const proyectos = [
      proyecto({
        id: 'p1',
        titulo: 'Proyecto compartido',
        versiones: [
          version({ id: 'v1', titulo: 'V1', colaboradores: ['col-ana'] }),
          version({ id: 'v2', titulo: 'V2', colaboradores: [] }),
          version({ id: 'v3', titulo: 'V3', colaboradores: ['col-ana', 'col-bob'] }),
        ],
        colaboradores: [
          colaborador({ id: 'col-ana', nombre: 'Ana', rol: 'editor' }),
          colaborador({ id: 'col-bob', nombre: 'Bob', rol: 'visor' }),
        ],
      }),
    ];
    const grafo = construirGrafoCreacion({ ahora: 1000, proyectos });
    const vAna = versionColaborador(grafo, 'col-ana');
    expect(vAna).toEqual(expect.arrayContaining(['v1', 'v3']));
    expect(vAna).not.toContain('v2');
  });

  it('devuelve array vacío si el colaborador no existe', () => {
    const proyectos = [proyecto({ id: 'p1', titulo: 'Solo', versiones: [version({ id: 'v1', titulo: 'V1' })] })];
    const grafo = construirGrafoCreacion({ ahora: 1000, proyectos });
    expect(versionColaborador(grafo, 'inexistente')).toEqual([]);
  });
});

describe('construirGrafoCreacion', () => {
  it('crea nodos de proyecto como nebulosas con capas, recursos, versiones y colaboradores', () => {
    const ahora = 5000;
    const entrada: EntradaPlantillaCreacion = {
      ahora,
      proyectos: [
        proyecto({
          id: 'nebula-1',
          titulo: 'Nebulosa Creación',
          capas: [
            { id: 'capa-fondo', titulo: 'Fondo' },
            { id: 'capa-detalle', titulo: 'Detalle', padreId: 'capa-fondo' },
          ],
          recursos: [
            recurso({ id: 'rec-1', titulo: 'Boceto', formato: 'imagen', ref: '/recursos/boceto', capaId: 'capa-fondo', versionId: 'v1' }),
            recurso({ id: 'rec-2', titulo: 'Guion', formato: 'documento', ref: '/recursos/guion', capaId: 'capa-detalle', versionId: 'v1' }),
          ],
          versiones: [
            version({ id: 'v1', titulo: 'Versión inicial', padreId: null, ramas: ['rec-1', 'rec-2'] }),
            version({ id: 'v2', titulo: 'Variación A', padreId: 'v1', ramas: [] }),
          ],
          colaboradores: [
            colaborador({ id: 'col-ana', nombre: 'Ana', rol: 'director' }),
            colaborador({ id: 'col-bob', nombre: 'Bob', rol: 'colaborador' }),
          ],
        }),
      ],
    };

    const resultado = construirGrafoCreacion(entrada);

    // Proyecto (nebulosa)
    expect(resultado.grafo.nodos.has('crea:nebula-1')).toBe(true);
    const nebula = resultado.grafo.nodos.get('crea:nebula-1')!;
    expect(nebula.tipo).toBe('proyecto');
    expect(nebula.capas).toContain('creacion');
    expect(nebula.capas).toContain('nebulosa');

    // Capas
    expect(resultado.grafo.nodos.has('crea:nebula-1:capa-fondo')).toBe(true);
    expect(resultado.grafo.nodos.has('crea:nebula-1:capa-detalle')).toBe(true);
    const capaDetalle = resultado.grafo.nodos.get('crea:nebula-1:capa-detalle')!;
    expect(capaDetalle.tipo).toBe('capa');

    // Recursos
    expect(resultado.grafo.nodos.has('crea:nebula-1:rec-1')).toBe(true);
    expect(resultado.grafo.nodos.get('crea:nebula-1:rec-1')?.formato).toBe('imagen');
    expect(resultado.grafo.nodos.get('crea:nebula-1:rec-2')?.formato).toBe('documento');

    // Versiones
    expect(resultado.grafo.nodos.has('crea:nebula-1:v1')).toBe(true);
    expect(resultado.grafo.nodos.has('crea:nebula-1:v2')).toBe(true);
    const v2 = resultado.grafo.nodos.get('crea:nebula-1:v2')!;
    expect(v2.tipo).toBe('proyecto'); // versión = universo paralelo

    // Colaboradores
    expect(resultado.grafo.nodos.has('crea:nebula-1:col-ana')).toBe(true);
    const colAna = resultado.grafo.nodos.get('crea:nebula-1:col-ana')!;
    expect(colAna.tipo).toBe('entidad');
    expect(colAna.etiquetas).toContain('rol:director');

    // Aristas de contención: proyecto -> capas
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'crea:nebula-1' && a.a === 'crea:nebula-1:capa-fondo' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de contención: capa -> recursos
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'crea:nebula-1:capa-fondo' && a.a === 'crea:nebula-1:rec-1' && a.tipo === 'contiene',
      ),
    ).toBe(true);

    // Aristas de variación: versión padre -> versión hija
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'crea:nebula-1:v1' && a.a === 'crea:nebula-1:v2' && a.tipo === 'variacion',
      ),
    ).toBe(true);

    // Aristas de colaboración: versión <-> colaborador
    expect(
      resultado.grafo.aristas.some(
        (a) => a.de === 'crea:nebula-1:v1' && a.a === 'crea:nebula-1:col-ana' && a.tipo === 'participa',
      ),
    ).toBe(true);

    // Padres para disposición radial
    expect(resultado.padres.get('crea:nebula-1')).toBeNull();
    expect(resultado.padres.get('crea:nebula-1:capa-fondo')).toBe('crea:nebula-1');
    expect(resultado.padres.get('crea:nebula-1:capa-detalle')).toBe('crea:nebula-1:capa-fondo');
    expect(resultado.padres.get('crea:nebula-1:rec-1')).toBe('crea:nebula-1:capa-fondo');
  });

  it('solo guarda referencias y nunca campos de contenido privado', () => {
    const entrada: EntradaPlantillaCreacion = {
      ahora: 1,
      proyectos: [
        proyecto({
          id: 'p1',
          titulo: 'Test',
          capas: [{ id: 'c1', titulo: 'Capa' }],
          recursos: [recurso({ id: 'r1', titulo: 'Recurso', formato: 'texto', ref: '/ref', capaId: 'c1', versionId: 'v1' })],
          versiones: [version({ id: 'v1', titulo: 'V1' })],
        }),
      ],
    };
    const resultado = construirGrafoCreacion(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(typeof nodo.ref).toBe('string');
      expect(nodo.ref.length).toBeGreaterThan(0);
      for (const clave of ['contenido', 'cuerpo', 'texto_privado', 'secret', 'password', 'token']) {
        expect(Object.prototype.hasOwnProperty.call(nodo, clave)).toBe(false);
      }
    }
  });

  it('respeta el alcance y el dueño en todos los nodos', () => {
    const entrada: EntradaPlantillaCreacion = {
      ahora: 100,
      proyectos: [
        proyecto({
          id: 'p1',
          titulo: 'Privado',
          dueno: 'usuario-x',
          alcance: 'privado',
          capas: [{ id: 'c1', titulo: 'C' }],
          recursos: [recurso({ id: 'r1', titulo: 'R', formato: 'texto', ref: '/r', capaId: 'c1', versionId: 'v1' })],
          versiones: [version({ id: 'v1', titulo: 'V1' })],
          colaboradores: [colaborador({ id: 'col1', nombre: 'Col', rol: 'visor', alcance: 'grupo' })],
        }),
      ],
    };
    const resultado = construirGrafoCreacion(entrada);
    for (const nodo of resultado.grafo.nodos.values()) {
      expect(nodo.dueno).toBe('usuario-x');
      expect(nodo.alcance).toBe('privado');
    }
  });

  it('calcula el peso de los nodos según actividad y tipo', () => {
    const entrada: EntradaPlantillaCreacion = {
      ahora: 2000,
      proyectos: [
        proyecto({
          id: 'p1',
          titulo: 'Peso',
          capas: [{ id: 'c1', titulo: 'C' }],
          recursos: [
            recurso({ id: 'r1', titulo: 'Recurso activo', formato: 'imagen', ref: '/r1', capaId: 'c1', versionId: 'v1' }),
            recurso({ id: 'r2', titulo: 'Recurso quieto', formato: 'texto', ref: '/r2', capaId: 'c1', versionId: 'v1' }),
          ],
          versiones: [version({ id: 'v1', titulo: 'V1', ramas: ['r1'] })],
        }),
      ],
    };
    const resultado = construirGrafoCreacion(entrada);
    const r1 = resultado.grafo.nodos.get('crea:p1:r1')!;
    const r2 = resultado.grafo.nodos.get('crea:p1:r2')!;
    expect(r1.peso).toBeGreaterThan(r2.peso);
  });

  it('devuelve el siguiente paso: versión con más actividad reciente', () => {
    const entrada: EntradaPlantillaCreacion = {
      ahora: 3000,
      proyectos: [
        proyecto({
          id: 'p1',
          titulo: 'Siguiente',
          capas: [{ id: 'c1', titulo: 'C' }],
          recursos: [
            recurso({ id: 'r1', titulo: 'R1', formato: 'imagen', ref: '/r1', capaId: 'c1', versionId: 'v1' }),
            recurso({ id: 'r2', titulo: 'R2', formato: 'texto', ref: '/r2', capaId: 'c1', versionId: 'v2' }),
          ],
          versiones: [
            version({ id: 'v1', titulo: 'V1', ramas: ['r1'] }),
            version({ id: 'v2', titulo: 'V2', ramas: ['r2'] }),
          ],
        }),
      ],
    };
    const resultado = construirGrafoCreacion(entrada);
    expect(resultado.siguientePaso).toBe('v2'); // v2 tiene recurso más reciente (r2)
  });
});