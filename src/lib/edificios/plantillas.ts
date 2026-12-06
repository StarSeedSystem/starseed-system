import { type Piso, type VistaPiso, type AmbitEdificio } from "./tipos";

export type PlantillaFuncion = "desarrollo" | "comunidad" | "recursos" | "operaciones" | "biblioteca" | "libre";

export interface PlantillaPiso {
  id: string;
  nombre: string;
  funcion: PlantillaFuncion;
  vistasPorDefecto: VistaPiso[];
  contenidoPredefinido?: {
    nodos: string[];
    cerebros: string[];
    recursos: string[];
    operaciones: string[];
  };
}

export const PLANTILLAS_PISO: PlantillaPiso[] = [
  {
    id: "desarrollo",
    nombre: "Desarrollo",
    funcion: "desarrollo",
    vistasPorDefecto: [{ tipo: "2D", activo: true }, { tipo: "3D", activo: false }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
  {
    id: "comunidad",
    nombre: "Comunidad",
    funcion: "comunidad",
    vistasPorDefecto: [{ tipo: "2D", activo: true }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
  {
    id: "recursos",
    nombre: "Recursos",
    funcion: "recursos",
    vistasPorDefecto: [{ tipo: "2D", activo: true }, { tipo: "3D", activo: false }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
  {
    id: "operaciones",
    nombre: "Operaciones",
    funcion: "operaciones",
    vistasPorDefecto: [{ tipo: "2D", activo: true }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
  {
    id: "biblioteca",
    nombre: "Biblioteca",
    funcion: "biblioteca",
    vistasPorDefecto: [{ tipo: "2D", activo: true }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
  {
    id: "libre",
    nombre: "Libre",
    funcion: "libre",
    vistasPorDefecto: [{ tipo: "2D", activo: true }],
    contenidoPredefinido: {
      nodos: [],
      cerebros: [],
      recursos: [],
      operaciones: [],
    },
  },
];

export type TipoEdificio = "metagenesis" | "genesis" | "poligenesis";

export interface PlantillaEdificio {
  tipo: TipoEdificio;
  nombre: string;
  description: string;
  pisos: PlantillaPiso[];
  ambito: AmbitEdificio;
}

export function plantillaEdificioPorTipo(tipo: TipoEdificio): PlantillaEdificio {
  return PLANTILLAS_EDIFICIOS.find((e) => e.tipo === tipo)!;
}

export const PLANTILLAS_EDIFICIOS: PlantillaEdificio[] = [
  {
    tipo: "metagenesis",
    nombre: "MetaGenesis",
    description:
      "Edificio de gestión del enjambre: canales, directores, colas, agentes, medios y publicación.",
    ambito: "metagenesis",
    pisos: [
      {
        id: "metagenesis-direccion",
        nombre: "Dirección",
        funcion: "operaciones",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: ["mac", "a1", "maggabox", "cloudroom", "nube"],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
      {
        id: "metagenesis-enjambre",
        nombre: "Enjambre",
        funcion: "operaciones",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: ["cola-verificacion", "cola-integracion"],
        },
      },
      {
        id: "metagenesis-pruebas",
        nombre: "Pruebas",
        funcion: "desarrollo",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: ["tsc", "vitest", "lint"],
        },
      },
      {
        id: "metagenesis-publicacion",
        nombre: "Publicación",
        funcion: "operaciones",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: ["puertas"],
          operaciones: ["integrar", "revisar"],
        },
      },
      {
        id: "metagenesis-nodos",
        nombre: "Nodos",
        funcion: "recursos",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: ["mac", "a1", "maggabox", "cloudroom", "nube"],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
      {
        id: "metagenesis-biblioteca",
        nombre: "Biblioteca",
        funcion: "biblioteca",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
    ],
  },
  {
    tipo: "genesis",
    nombre: "Genesis",
    description:
      "Edificio personal de un usuario: perfiles, proyectos, documentos y configuraciones.",
    ambito: "genesis",
    pisos: [
      {
        id: "genesis-perfil",
        nombre: "Perfil",
        funcion: "biblioteca",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
      {
        id: "genesis-proyectos",
        nombre: "Proyectos",
        funcion: "desarrollo",
        vistasPorDefecto: [{ tipo: "2D", activo: true }, { tipo: "3D", activo: false }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
      {
        id: "genesis-biblioteca",
        nombre: "Biblioteca",
        funcion: "biblioteca",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
    ],
  },
  {
    tipo: "poligenesis",
    nombre: "PoliGenesis",
    description:
      "Edificio de comunidad/grupo: gestión colectiva, permisos de miembros y recursos compartidos.",
    ambito: "poligenesis",
    pisos: [
      {
        id: "poligenesis-comunidad",
        nombre: "Comunidad",
        funcion: "comunidad",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
      {
        id: "poligenesis-decisiones",
        nombre: "Decisiones",
        funcion: "operaciones",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: ["votar", "debate"],
        },
      },
      {
        id: "poligenesis-recursos",
        nombre: "Recursos",
        funcion: "recursos",
        vistasPorDefecto: [{ tipo: "2D", activo: true }],
        contenidoPredefinido: {
          nodos: [],
          cerebros: [],
          recursos: [],
          operaciones: [],
        },
      },
    ],
  },
];

export function obtenerPlantillaPiso(funcion: string): PlantillaPiso | undefined {
  return PLANTILLAS_PISO.find((p) => p.id === funcion);
}

export interface EdificioPredeterminado {
  id: string;
  nombre: string;
  ambito: AmbitEdificio;
  pisosIds: string[];
  vínculosIds: string[];
}

export const EDIFICIOS_POR_DEFECTO: EdificioPredeterminado[] = [
  {
    id: "metagenesis",
    nombre: "MetaGenesis",
    ambito: "metagenesis",
    pisosIds: [
      "metagenesis-direccion",
      "metagenesis-enjambre",
      "metagenesis-pruebas",
      "metagenesis-publicacion",
      "metagenesis-nodos",
      "metagenesis-biblioteca",
    ],
    vínculosIds: [],
  },
  {
    id: "genesis",
    nombre: "Genesis",
    ambito: "genesis",
    pisosIds: [
      "genesis-perfil",
      "genesis-proyectos",
      "genesis-biblioteca",
    ],
    vínculosIds: [],
  },
  {
    id: "poligenesis",
    nombre: "PoliGenesis",
    ambito: "poligenesis",
    pisosIds: [
      "poligenesis-comunidad",
      "poligenesis-decisiones",
      "poligenesis-recursos",
    ],
    vínculosIds: [],
  },
];

export function buscarEdificioPredeterminado(id: string): EdificioPredeterminado | undefined {
  return EDIFICIOS_POR_DEFECTO.find((e) => e.id === id);
}