/**
 * plantillas — Plantillas de piso y edificios por defecto (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type {
  FuncionPiso,
  VistaPiso,
  CarpetaDinamica,
  ArchivoDinamico,
  PermisoPiso,
  AsignacionPiso,
  CapaTransmision,
  AmbitoEdificio,
} from "./tipos";
import { AMBITOS_ENTIDAD } from "./tipos";
import { agregarPiso, crearEdificio } from "./modelo";

export interface PlantillaPiso {
  funcion: FuncionPiso;
  nombre: string;
  descripcion: string;
  vistaPorDefecto: VistaPiso;
  carpetasSugeridas: Array<{
    nombre: string;
    fuente: string;
    formato: string;
  }>;
  permisosPorDefecto?: Partial<PermisoPiso>;
  asignacionPorDefecto?: Partial<AsignacionPiso>;
}

export const plantillasPiso: Record<FuncionPiso, PlantillaPiso> = {
  contenidos: {
    funcion: "contenidos",
    nombre: "Contenidos",
    descripcion: "Gestión de documentos, páginas, medios y publicaciones.",
    vistaPorDefecto: "2d",
    carpetasSugeridas: [
      { nombre: "Documentos", fuente: "local", formato: "lista" },
      { nombre: "Páginas", fuente: "local", formato: "grilla" },
      { nombre: "Medios", fuente: "local", formato: "galeria" },
    ],
  },
  nodos: {
    funcion: "nodos",
    nombre: "Nodos",
    descripcion: "Administración de nodos, aparatos y conexiones de red.",
    vistaPorDefecto: "3d",
    carpetasSugeridas: [
      { nombre: "Nodos Privados", fuente: "neuronas", formato: "lista" },
      { nombre: "Nodos Públicos", fuente: "neuronas", formato: "lista" },
      { nombre: "Aparatos", fuente: "neuronas", formato: "detalle" },
    ],
    asignacionPorDefecto: { capaTransmision: "nodos" },
  },
  servidores: {
    funcion: "servidores",
    nombre: "Servidores",
    descripcion: "Recursos de cómputo, almacenamiento y backends remotos.",
    vistaPorDefecto: "3d",
    carpetasSugeridas: [
      { nombre: "Backends", fuente: "servidores", formato: "lista" },
      { nombre: "Almacenamiento", fuente: "servidores", formato: "lista" },
      { nombre: "Cómputo", fuente: "servidores", formato: "detalle" },
    ],
    asignacionPorDefecto: { capaTransmision: "nodos" },
  },
  recursos: {
    funcion: "recursos",
    nombre: "Recursos",
    descripcion: "Presupuestos, cuotas, créditos y activos compartidos.",
    vistaPorDefecto: "2d",
    carpetasSugeridas: [
      { nombre: "Presupuestos", fuente: "recursos", formato: "tabla" },
      { nombre: "Cuotas", fuente: "recursos", formato: "lista" },
      { nombre: "Créditos API", fuente: "recursos", formato: "detalle" },
    ],
  },
  operaciones: {
    funcion: "operaciones",
    nombre: "Operaciones",
    descripcion: "Canales, directores, colas y procesos de dirección.",
    vistaPorDefecto: "2d",
    carpetasSugeridas: [
      { nombre: "Canales", fuente: "mando", formato: "lista" },
      { nombre: "Directores", fuente: "mando", formato: "lista" },
      { nombre: "Colas", fuente: "mando", formato: "tabla" },
    ],
  },
  desarrollo: {
    funcion: "desarrollo",
    nombre: "Desarrollo",
    descripcion: "Agentes, bots, colas de trabajo y medios de prueba.",
    vistaPorDefecto: "3d",
    carpetasSugeridas: [
      { nombre: "Agentes", fuente: "mando", formato: "lista" },
      { nombre: "Colas de Trabajo", fuente: "mando", formato: "tabla" },
      { nombre: "Medios de Prueba", fuente: "mando", formato: "lista" },
    ],
    asignacionPorDefecto: { capaTransmision: "agentes" },
  },
  comunidad: {
    funcion: "comunidad",
    nombre: "Comunidad",
    descripcion: "Grupos, perfiles, eventos y espacios compartidos.",
    vistaPorDefecto: "2d",
    carpetasSugeridas: [
      { nombre: "Grupos", fuente: "comunidad", formato: "grilla" },
      { nombre: "Eventos", fuente: "comunidad", formato: "calendario" },
      { nombre: "Perfiles", fuente: "comunidad", formato: "lista" },
    ],
    permisosPorDefecto: { ver: "grupo", editar: "privado", ejecutar: "privado" },
  },
  libre: {
    funcion: "libre",
    nombre: "Libre",
    descripcion: "Piso sin función predefinida, configurable a medida.",
    vistaPorDefecto: "3d",
    carpetasSugeridas: [
      { nombre: "General", fuente: "local", formato: "lista" },
    ],
  },
};

export interface EntradaCrearPisoDesdePlantilla {
  nombre?: string;
  descripcion?: string;
  vista?: VistaPiso;
  permisos?: Partial<PermisoPiso>;
  asignacion?: Partial<AsignacionPiso>;
}

export function crearPisoDesdePlantilla(
  funcion: FuncionPiso,
  edificioId: string,
  entrada: EntradaCrearPisoDesdePlantilla = {},
  ahora: number = Date.now()
) {
  const plantilla = plantillasPiso[funcion];
  const carpetas: CarpetaDinamica[] = plantilla.carpetasSugeridas.map((c, i) => ({
    id: `carp-${Date.now().toString(36)}-${i}`,
    pisoId: "",
    nombre: c.nombre,
    fuente: c.fuente,
    formato: c.formato,
    creadoEn: ahora,
  }));

  const pisoBase = agregarPiso(
    { id: "", nombre: "", descripcion: "", dueno: "", ambito: "libre", pisos: [], vinculos: [], creadoEn: ahora, actualizadoEn: ahora } as any,
    {
      nombre: entrada.nombre ?? plantilla.nombre,
      funcion: plantilla.funcion,
      descripcion: entrada.descripcion ?? plantilla.descripcion,
      vista: entrada.vista ?? plantilla.vistaPorDefecto,
      permisos: { ...plantilla.permisosPorDefecto },
      asignacion: { ...plantilla.asignacionPorDefecto },
    },
    ahora
  );

  const piso = pisoBase.pisos[0];
  return {
    ...piso,
    edificioId,
    carpetas: carpetas.map((c) => ({ ...c, pisoId: piso.id })),
    permisos: { ...piso.permisos, ...entrada.permisos },
    asignacion: { ...piso.asignacion, ...entrada.asignacion },
  };
}

function edificioConPisos(
  nombre: string,
  ambito: "genesis" | "poligenesis" | "metagenesis",
  dueno: string,
  pisosDef: Array<{
    nombre: string;
    funcion: FuncionPiso;
    descripcion: string;
    vista?: VistaPiso;
    carpetasExtra?: Array<{ nombre: string; fuente: string; formato: string }>;
  }>,
  ahora: number
) {
  const edf = crearEdificio({ nombre, dueno, ambito, descripcion: `Edificio ${nombre} por defecto` }, ahora);
  let actual = edf;
  for (const def of pisosDef) {
    const plantilla = plantillasPiso[def.funcion];
    const carpetas: CarpetaDinamica[] = [
      ...plantilla.carpetasSugeridas.map((c, i) => ({
        id: `carp-${ahora.toString(36)}-${def.funcion}-${i}`,
        pisoId: "",
        nombre: c.nombre,
        fuente: c.fuente,
        formato: c.formato,
        creadoEn: ahora,
      })),
      ...(def.carpetasExtra ?? []).map((c, i) => ({
        id: `carp-${ahora.toString(36)}-${def.funcion}-extra-${i}`,
        pisoId: "",
        nombre: c.nombre,
        fuente: c.fuente,
        formato: c.formato,
        creadoEn: ahora,
      })),
    ];
    const conPiso = agregarPiso(actual, {
      nombre: def.nombre,
      funcion: def.funcion,
      descripcion: def.descripcion,
      vista: def.vista ?? plantilla.vistaPorDefecto,
      permisos: plantilla.permisosPorDefecto,
      asignacion: plantilla.asignacionPorDefecto,
    }, ahora);
    const piso = conPiso.pisos[conPiso.pisos.length - 1];
    actual = {
      ...conPiso,
      pisos: conPiso.pisos.map((p) =>
        p.id === piso.id ? { ...p, carpetas: carpetas.map((c) => ({ ...c, pisoId: p.id })) } : p
      ),
    };
  }
  return actual;
}

export function edificioMetaGenesis(dueno: string, ahora: number = Date.now()) {
  return edificioConPisos(
    "MetaGenesis",
    "metagenesis",
    dueno,
    [
      {
        nombre: "Dirección",
        funcion: "operaciones",
        descripcion: "Canales y directores del enjambre.",
        carpetasExtra: [
          { nombre: "Canales de Genesis", fuente: "mando", formato: "lista" },
          { nombre: "Directores Activos", fuente: "mando", formato: "lista" },
        ],
      },
      {
        nombre: "Enjambre",
        funcion: "desarrollo",
        descripcion: "Colas, agentes y medios de trabajo.",
        carpetasExtra: [
          { nombre: "Colas de Tareas", fuente: "mando", formato: "tabla" },
          { nombre: "Agentes Escribiendo", fuente: "mando", formato: "lista" },
          { nombre: "Medios Disponibles", fuente: "mando", formato: "grilla" },
        ],
      },
      {
        nombre: "Pruebas",
        funcion: "recursos",
        descripcion: "Plan de pruebas y rondas de validación.",
        carpetasExtra: [
          { nombre: "Plan de Pruebas", fuente: "mando", formato: "detalle" },
          { nombre: "Rondas de Validación", fuente: "mando", formato: "tabla" },
        ],
      },
      {
        nombre: "Publicación",
        funcion: "servidores",
        descripcion: "Puertas de publicación y versiones.",
        carpetasExtra: [
          { nombre: "Puertas (tsc, vitest, build)", fuente: "mando", formato: "lista" },
          { nombre: "Versiones Publicadas", fuente: "mando", formato: "lista" },
        ],
      },
      {
        nombre: "Nodos",
        funcion: "nodos",
        descripcion: "Mac, A1, Maggabox, Cloudroom y nube.",
        carpetasExtra: [
          { nombre: "Mac Local", fuente: "neuronas", formato: "detalle" },
          { nombre: "A1 (Oracle)", fuente: "neuronas", formato: "detalle" },
          { nombre: "Maggiobox", fuente: "neuronas", formato: "detalle" },
          { nombre: "Cloudroom", fuente: "neuronas", formato: "detalle" },
          { nombre: "Nube Ligera", fuente: "neuronas", formato: "detalle" },
        ],
      },
      {
        nombre: "Biblioteca",
        funcion: "contenidos",
        descripcion: "Documentos, arquitectura y referencias del proyecto.",
        carpetasExtra: [
          { nombre: "Arquitectura", fuente: "local", formato: "lista" },
          { nombre: "Contratos", fuente: "local", formato: "lista" },
          { nombre: "Memoria de Diseño", fuente: "local", formato: "lista" },
        ],
      },
    ],
    ahora
  );
}

export function edificioGenesis(dueno: string, ahora: number = Date.now()) {
  return edificioConPisos(
    "Genesis",
    "genesis",
    dueno,
    [
      {
        nombre: "Genesis",
        funcion: "operaciones",
        descripcion: "Instrumento operativo para dirigir agentes.",
        vista: "2d",
        carpetasExtra: [
          { nombre: "Agentes Activos", fuente: "mando", formato: "lista" },
          { nombre: "Tareas en Cola", fuente: "mando", formato: "tabla" },
          { nombre: "Estado del Sistema", fuente: "mando", formato: "detalle" },
        ],
      },
      {
        nombre: "Vigilancia",
        funcion: "nodos",
        descripcion: "Salud de la Mac, memoria y procesos.",
        vista: "2d",
        carpetasExtra: [
          { nombre: "Memoria (8 GB)", fuente: "neuronas", formato: "detalle" },
          { nombre: "Procesos Node", fuente: "neuronas", formato: "lista" },
          { nombre: "llama-server", fuente: "neuronas", formato: "detalle" },
        ],
      },
      {
        nombre: "Puentes",
        funcion: "servidores",
        descripcion: "Conexiones entre IDEs y el orquestador.",
        vista: "3d",
        carpetasExtra: [
          { nombre: "Codex", fuente: "mando", formato: "detalle" },
          { nombre: "Claude Code", fuente: "mando", formato: "detalle" },
          { nombre: "Hermes", fuente: "mando", formato: "detalle" },
          { nombre: "Antigravity", fuente: "mando", formato: "detalle" },
        ],
      },
    ],
    ahora
  );
}

export function edificioPoliGenesis(dueno: string, ahora: number = Date.now()) {
  return edificioConPisos(
    "PoliGenesis",
    "poligenesis",
    dueno,
    [
      {
        nombre: "Redes",
        funcion: "nodos",
        descripcion: "Cerebros conectados, malla y sincronización.",
        vista: "3d",
        carpetasExtra: [
          { nombre: "Cerebros Compartidos", fuente: "cerebros", formato: "grilla" },
          { nombre: "Malla P2P", fuente: "neuronas", formato: "detalle" },
          { nombre: "Sincronización", fuente: "cerebros", formato: "lista" },
        ],
      },
      {
        nombre: "Órganos",
        funcion: "desarrollo",
        descripcion: "Órganos funcionales distribuidos entre cerebros.",
        vista: "3d",
        carpetasExtra: [
          { nombre: "Cómputo", fuente: "organos", formato: "lista" },
          { nombre: "Memoria", fuente: "organos", formato: "lista" },
          { nombre: "Comunicación", fuente: "organos", formato: "lista" },
        ],
      },
      {
        nombre: "Telepatía",
        funcion: "comunidad",
        descripcion: "Fusión de cerebros y préstamo de procesos.",
        vista: "4d",
        carpetasExtra: [
          { nombre: "Fusiones Activas", fuente: "telepatia", formato: "lista" },
          { nombre: "Procesos Prestados", fuente: "telepatia", formato: "lista" },
          { nombre: "Preferencias Compartidas", fuente: "telepatia", formato: "detalle" },
        ],
      },
    ],
    ahora
  );
}

// (2026-12-22, SUP1222E) Ids completos y deterministas: «edf-<ámbito>-<id de la entidad>». Antes eran 8 caracteres
// de un hash de 32 bits (con ~65 000 edificios, ~39 % de que dos chocaran y uno pisara al otro al guardarse).
export function idEdificioDeEntidad(ambito: string, idEntidad: string): string {
  return `edf-${ambito}-${idEntidad}`;
}

export function edificioDeEntidad(
  ambito: AmbitoEdificio,
  idEntidad: string,
  nombre: string,
  duenoId: string,
  ahora: number = Date.now()
) {
  if (!AMBITOS_ENTIDAD.includes(ambito as any)) {
    throw new Error(`Ámbito "${ambito}" no válido para edificio de entidad. Use: ${AMBITOS_ENTIDAD.join(", ")}`);
  }

  const idEdificio = idEdificioDeEntidad(ambito, idEntidad);

  const edf = crearEdificio(
    {
      nombre,
      descripcion: `Edificio de ${ambito}: ${nombre}`,
      dueno: duenoId,
      ambito,
    },
    ahora
  );

  const edfConId = { ...edf, id: idEdificio };

  const pisoPublico = agregarPiso(edfConId, {
    nombre: "Lo público",
    funcion: "contenidos",
    descripcion: "Contenido visible para todos",
    vista: "2d",
    permisos: { ver: "publico", editar: "privado", ejecutar: "privado" },
  }, ahora);

  const conPisoPublico = {
    ...pisoPublico,
    pisos: pisoPublico.pisos.map((p) => ({ ...p, id: `${idEdificio}-piso-publico` })),
  };

  const pisoParticipan = agregarPiso(conPisoPublico, {
    nombre: "Quienes participan",
    funcion: "comunidad",
    descripcion: "Miembros, roles y perfiles",
    vista: "2d",
    permisos: { ver: "grupo", editar: "privado", ejecutar: "privado" },
  }, ahora);

  const conPisoParticipan = {
    ...pisoParticipan,
    pisos: pisoParticipan.pisos.map((p, i) =>
      i === pisoParticipan.pisos.length - 1 ? { ...p, id: `${idEdificio}-piso-participan` } : p
    ),
  };

  const pisoInterno = agregarPiso(conPisoParticipan, {
    nombre: "Lo interno",
    funcion: "operaciones",
    descripcion: "Gestión interna, solo para el dueño",
    vista: "2d",
    permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
  }, ahora);

  const resultado = {
    ...pisoInterno,
    id: idEdificio,
    pisos: pisoInterno.pisos.map((p, i) =>
      i === pisoInterno.pisos.length - 1 ? { ...p, id: `${idEdificio}-piso-interno` } : p
    ),
  };

  return resultado;
}
