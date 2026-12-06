/**
 * Plantillas de piso y edificios por defecto (EDI1205A).
 * Lógica pura: sin Supabase, sin `window`, sin `node:*`.
 * Modelo inspirado en la sección 6 del contrato: MetaGenesis (6 pisos),
 * Genesis y PoliGenesis.
 */

import {
  type Edificio,
  type Piso,
  type Vinculo,
  type TipoVinculo,
  type FuncionPiso,
  type TipoVista,
  type Permiso,
  type Pieza,
  type FuenteDinamica,
  type VistaPiso,
  type AsignacionNodo,
} from "./tipos";

function crearPisoBase(
  id: string,
  nombre: string,
  funcion: FuncionPiso,
  opciones: { piezas?: Pieza[]; fuentes?: FuenteDinamica[]; vista?: VistaPiso; asignacion?: AsignacionNodo[]; permisos?: Permiso } = {}
): Piso {
  return {
    id,
    nombre,
    funcion,
    piezas: opciones.piezas ?? [],
    fuentes: opciones.fuentes ?? [],
    vistas: opciones.vista ?? { tipo: "2d" },
    asignacion: opciones.asignacion ?? [],
    permisos: opciones.permisos ?? { nivel: "privado" },
    creado: new Date().toISOString(),
    actualizado: new Date().toISOString(),
  };
}

const PLANTILLAS_META_GENESIS = {
  direccion: crearPisoBase(
    "meta-direccion",
    "Dirección",
    "contenidos",
    {
      piezas: [
        {
          id: "pieza-1",
          nombre: "Canales",
          tipo: "ejecutable",
          permiso: { nivel: "publico" },
        },
        {
          id: "pieza-2",
          nombre: "Directores",
          tipo: "ejecutable",
          permiso: { nivel: "privado" },
        },
      ],
      fuentes: [
        {
          id: "fuente-1",
          nombre: "Mando API",
          tipo: "mando",
          endpoint: "/api/mando",
          formato: "json",
        },
      ],
      vista: { tipo: "2d" },
    }
  ),
  enjambre: crearPisoBase(
    "meta-enjambre",
    "Enjambre",
    "nodos",
    {
      piezas: [
        {
          id: "pieza-3",
          nombre: "Colas",
          tipo: "ejecutable",
          permiso: { nivel: "grupo" },
        },
        {
          id: "pieza-4",
          nombre: "Agentes",
          tipo: "ejecutable",
          permiso: { nivel: "privado" },
        },
        {
          id: "pieza-5",
          nombre: "Medios",
          tipo: "dato",
          permiso: { nivel: "publico" },
        },
      ],
      fuentes: [],
      vista: { tipo: "3d" },
    }
  ),
  pruebas: crearPisoBase(
    "meta-pruebas",
    "Pruebas",
    "recursos",
    {
      piezas: [
        {
          id: "pieza-6",
          nombre: "Plan",
          tipo: "ejecutable",
          permiso: { nivel: "grupo" },
        },
        {
          id: "pieza-7",
          nombre: "Rondas",
          tipo: "ejecutable",
          permiso: { nivel: "privado" },
        },
      ],
      fuentes: [],
      vista: { tipo: "2d" },
    }
  ),
  publicacion: crearPisoBase(
    "meta-publicacion",
    "Publicación",
    "desarrollo",
    {
      piezas: [
        {
          id: "pieza-8",
          nombre: "Puertas",
          tipo: "ejecutable",
          permiso: { nivel: "publico" },
        },
        {
          id: "pieza-9",
          nombre: "Versiones",
          tipo: "ejecutable",
          permiso: { nivel: "grupo" },
        },
      ],
      fuentes: [],
      vista: { tipo: "4d" },
    }
  ),
  nodos: crearPisoBase(
    "meta-nodos",
    "Nodos",
    "recursos",
    {
      piezas: [
        {
          id: "pieza-10",
          nombre: "Mac",
          tipo: "dato",
          permiso: { nivel: "privado" },
        },
        {
          id: "pieza-11",
          nombre: "A1",
          tipo: "dato",
          permiso: { nivel: "publico" },
        },
        {
          id: "pieza-12",
          nombre: "Maggabox",
          tipo: "dato",
          permiso: { nivel: "grupo" },
        },
        {
          id: "pieza-13",
          nombre: "Cloudroom",
          tipo: "dato",
          permiso: { nivel: "publico" },
        },
      ],
      fuentes: [],
      vista: { tipo: "3d" },
    }
  ),
  biblioteca: crearPisoBase(
    "meta-biblioteca",
    "Biblioteca",
    "comunidad",
    {
      piezas: [
        {
          id: "pieza-14",
          nombre: "Libros",
          tipo: "dato",
          permiso: { nivel: "publico" },
        },
        {
          id: "pieza-15",
          nombre: "Recursos",
          tipo: "dato",
          permiso: { nivel: "grupo" },
        },
      ],
      fuentes: [],
      vista: { tipo: "2d" },
    }
  ),
};

export const PLANTILLAS_META_GENESIS_EXPORT = PLANTILLAS_META_GENESIS;

export const PLANTILLA_GENESIS = {
  id: "genesis-default",
  nombre: "Genesis",
  ambito: "genesis",
  pisos: [
    crearPisoBase(
      "genesis-operaciones",
      "Operaciones",
      "operaciones",
      {
        piezas: [
          {
            id: "genesis-1",
            nombre: "Ejecutar comandos",
            tipo: "ejecutable",
            permiso: { nivel: "publico" },
          },
        ],
        fuentes: [],
        vista: { tipo: "2d" },
        permisos: { nivel: "publico" },
      }
    ),
  ],
  vinculos: [],
};

export const PLANTILLA_POLIGENESIS = {
  id: "poligenesis-default",
  nombre: "PoliGenesis",
  ambito: "poligenesis",
  pisos: [
    crearPisoBase(
      "poligenesis-inicio",
      "Inicio",
      "contenidos",
      {
        piezas: [
          {
            id: "polig-1",
            nombre: "Bienvenida",
            tipo: "dato",
            permiso: { nivel: "publico" },
          },
        ],
        fuentes: [],
        vista: { tipo: "2d" },
        permisos: { nivel: "publico" },
      }
    ),
    crearPisoBase(
      "poligenesis-desarrollo",
      "Desarrollo",
      "desarrollo",
      {
        piezas: [
          {
            id: "polig-2",
            nombre: "Iteración",
            tipo: "ejecutable",
            permiso: { nivel: "grupo" },
          },
        ],
        fuentes: [],
        vista: { tipo: "3d" },
        permisos: { nivel: "grupo" },
      }
    ),
    crearPisoBase(
      "poligenesis-comunidad",
      "Comunidad",
      "comunidad",
      {
        piezas: [
          {
            id: "polig-3",
            nombre: "Grupos",
            tipo: "ejecutable",
            permiso: { nivel: "publico" },
          },
        ],
        fuentes: [],
        vista: { tipo: "2d" },
        permisos: { nivel: "publico" },
      }
    ),
  ],
  vinculos: [],
};

export function crearEdificioMetaGenesis(
  id: string,
  dueno: string
): Edificio {
  const pisos = Object.values(PLANTILLAS_META_GENESIS).map((piso) => ({ ...piso }));

  return {
    id,
    nombre: "MetaGenesis",
    dueno,
    ambito: "metagenesis" as const,
    pisos,
    vinculos: [],
    creado: new Date().toISOString(),
    actualizado: new Date().toISOString(),
    meta: { version: 1 },
  };
}

export function crearEdificioGenesis(
  id: string,
  dueno: string
): Edificio {
  return {
    id,
    nombre: "Genesis",
    dueno,
    ambito: "genesis" as const,
    pisos: [
      {
        id: "genesis-operaciones",
        nombre: "Operaciones",
        funcion: "operaciones",
        piezas: [
          {
            id: "genesis-1",
            nombre: "Ejecutar comandos",
            tipo: "ejecutable",
            permiso: { nivel: "publico" },
          },
        ],
        fuentes: [],
        vistas: { tipo: "2d" },
        asignacion: [],
        permisos: { nivel: "publico" },
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
      },
    ],
    vinculos: [],
    creado: new Date().toISOString(),
    actualizado: new Date().toISOString(),
    meta: { version: 1 },
  };
}

export function crearEdificioPoliGenesis(
  id: string,
  dueno: string
): Edificio {
  const pisos = [
    {
      id: "poligenesis-inicio",
      nombre: "Inicio",
      funcion: "contenidos" as const,
      piezas: [
        {
          id: "polig-1",
          nombre: "Bienvenida",
          tipo: "dato" as const,
          permiso: { nivel: "publico" as const },
        },
      ],
      fuentes: [],
      vistas: { tipo: "2d" as const },
      asignacion: [],
      permisos: { nivel: "publico" as const },
      creado: new Date().toISOString(),
      actualizado: new Date().toISOString(),
    },
    {
      id: "poligenesis-desarrollo",
      nombre: "Desarrollo",
      funcion: "desarrollo" as const,
      piezas: [
        {
          id: "polig-2",
          nombre: "Iteración",
          tipo: "ejecutable" as const,
          permiso: { nivel: "grupo" as const },
        },
      ],
      fuentes: [],
      vistas: { tipo: "3d" as const },
      asignacion: [],
      permisos: { nivel: "grupo" as const },
      creado: new Date().toISOString(),
      actualizado: new Date().toISOString(),
    },
    {
      id: "poligenesis-comunidad",
      nombre: "Comunidad",
      funcion: "comunidad" as const,
      piezas: [
        {
          id: "polig-3",
          nombre: "Grupos",
          tipo: "ejecutable" as const,
          permiso: { nivel: "publico" as const },
        },
      ],
      fuentes: [],
      vistas: { tipo: "2d" as const },
      asignacion: [],
      permisos: { nivel: "publico" as const },
      creado: new Date().toISOString(),
      actualizado: new Date().toISOString(),
    },
  ];

  return {
    id,
    nombre: "PoliGenesis",
    dueno,
    ambito: "poligenesis" as const,
    pisos,
    vinculos: [],
    creado: new Date().toISOString(),
    actualizado: new Date().toISOString(),
    meta: { version: 1 },
  };
}

export function obtenerPlantaMetaGenesis(nombre: keyof typeof PLANTILLAS_META_GENESIS): Piso {
  return PLANTILLAS_META_GENESIS[nombre];
}

export function listarPlantillasMetaGenesis(): (keyof typeof PLANTILLAS_META_GENESIS)[] {
  return [
    "direccion",
    "enjambre",
    "pruebas",
    "publicacion",
    "nodos",
    "biblioteca",
  ];
}