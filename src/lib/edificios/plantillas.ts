/**
 * plantillas — Plantillas de pisos y edificios por defecto (2026-12-05).
 * ═══════════════════════════════════════════════════════════════════════════
 * Plantillas reutilizables para crear pisos y los tres edificios base:
 * MetaGenesis (6 pisos), Genesis y PoliGenesis.
 * Sin red, sin node:*, probado sin navegador.
 */

import {
  type Edificio,
  type Piso,
  type FuncionPiso,
  type PermisoPiso,
  PERMISO_POR_DEFECTO,
  funcionMeta,
} from "./tipos";
import { crearEdificio, añadirPiso, añadirVinculo, añadirCarpeta, añadirPieza } from "./modelo";

export interface PlantillaPiso {
  nombre: string;
  funcion: FuncionPiso;
  descripcion: string;
  carpetas: Array<{ nombre: string; fuente: string; formato: string; descripcion: string }>;
  piezas: Array<{ nombre: string; tipo: Piso["piezas"][0]["tipo"]; descripcion: string; configuracion: Record<string, unknown> }>;
  permiso?: Partial<PermisoPiso>;
  asignacionNodos?: string[];
  asignacionNeuronas?: string[];
  capaTransmision?: string;
  vista?: Piso["vista"];
}

export const PLANTILLAS_PISO: Record<FuncionPiso, PlantillaPiso> = {
  "contenidos": {
    nombre: "Contenidos",
    funcion: "contenidos",
    descripcion: "Administración de páginas, posts, biblioteca y medios.",
    carpetas: [
      { nombre: "Páginas", fuente: "/api/mando/paginas", formato: "tabla", descripcion: "Páginas del OS" },
      { nombre: "Publicaciones", fuente: "/api/mando/publicaciones", formato: "lista", descripcion: "Posts y artículos" },
      { nombre: "Biblioteca", fuente: "/api/mando/biblioteca", formato: "cuadricula", descripcion: "Elementos de biblioteca" },
      { nombre: "Medios", fuente: "/api/mando/medios", formato: "galeria", descripcion: "Imágenes, vídeos, audio" },
    ],
    piezas: [
      { nombre: "Publicar página", tipo: "comando", descripcion: "Crea y publica una página nueva", configuracion: { endpoint: "/api/mando/paginas" } },
      { nombre: "Sincronizar biblioteca", tipo: "programa", descripcion: "Sincroniza elementos con Supabase", configuracion: { tabla: "library_items" } },
    ],
  },
  "nodos-y-servidores": {
    nombre: "Nodos y servidores",
    funcion: "nodos-y-servidores",
    descripcion: "Gestión de infraestructura: Mac, A1, Maggabox, Cloudroom, nube.",
    carpetas: [
      { nombre: "Nodos", fuente: "/api/mando/nodos", formato: "tabla", descripcion: "Dispositivos registrados" },
      { nombre: "Servidores", fuente: "/api/mando/servidores", formato: "lista", descripcion: "Servidores Astraura" },
      { nombre: "Hardware", fuente: "/api/mando/hardware", formato: "dashboard", descripcion: "CPU, RAM, disco, batería" },
      { nombre: "Red Mesh", fuente: "/api/mando/mesh", formato: "grafo", descripcion: "Topología LoRa/Meshtastic" },
    ],
    piezas: [
      { nombre: "Reiniciar nodo", tipo: "comando", descripcion: "Reinicia un nodo remoto", configuracion: { accion: "reiniciar" } },
      { nombre: "Desplegar en A1", tipo: "programa", descripcion: "Despliega build en Astraura A1", configuracion: { destino: "a1" } },
      { nombre: "Sync Mesh", tipo: "agente", descripcion: "Agente de sincronización de malla", configuracion: { intervalo: 300 } },
    ],
  },
  "recursos": {
    nombre: "Recursos",
    funcion: "recursos",
    descripcion: "Presupuesto, almacenamiento, cuotas y activos compartidos.",
    carpetas: [
      { nombre: "Presupuesto", fuente: "/api/mando/presupuesto", formato: "dashboard", descripcion: "Créditos y gastos" },
      { nombre: "Almacenamiento", fuente: "/api/mando/almacenamiento", formato: "tabla", descripcion: "Uso por nodo y cerebro" },
      { nombre: "Cuotas API", fuente: "/api/mando/cuotas", formato: "grafica", descripcion: "Límites y consumo diario" },
      { nombre: "Activos", fuente: "/api/mando/activos", formato: "cuadricula", descripcion: "Recursos compartidos" },
    ],
    piezas: [
      { nombre: "Revisar cuotas", tipo: "comando", descripcion: "Verifica cuotas de todos los proveedores", configuracion: {} },
      { nombre: "Liberar espacio", tipo: "programa", descripcion: "Limpia cachés y temporales", configuracion: { objetivos: ["cache", "tmp"] } },
    ],
  },
  "operaciones": {
    nombre: "Operaciones",
    funcion: "operaciones",
    descripcion: "Colas, agentes, medios, puertas de publicación y versiones.",
    carpetas: [
      { nombre: "Colas", fuente: "/api/mando/colas", formato: "tabla", descripcion: "Tareas en cola y en curso" },
      { nombre: "Agentes", fuente: "/api/mando/agentes", formato: "lista", descripcion: "Agentes activos y su estado" },
      { nombre: "Medios", fuente: "/api/mando/medios", formato: "dashboard", descripcion: "Claude, Codex, Hermes, Antigravity" },
      { nombre: "Puertas", fuente: "/api/mando/puertas", formato: "kanban", descripcion: "tsc, vitest, build, commits" },
      { nombre: "Versiones", fuente: "/api/mando/versiones", formato: "timeline", descripcion: "Historial de builds" },
    ],
    piezas: [
      { nombre: "Aprobar tarea", tipo: "comando", descripcion: "Aprueba una tarea en la cola", configuracion: { accion: "aprobar" } },
      { nombre: "Reintentar fallida", tipo: "comando", descripcion: "Reintenta una tarea fallida", configuracion: { accion: "reintentar" } },
      { nombre: "Orquestador", tipo: "agente", descripcion: "El orquestador principal del enjambre", configuracion: { modelo: "director" } },
    ],
  },
  "desarrollo": {
    nombre: "Desarrollo",
    funcion: "desarrollo",
    descripcion: "Código, pruebas, pipelines, entornos y despliegues.",
    carpetas: [
      { nombre: "Repositorios", fuente: "/api/mando/repos", formato: "tabla", descripcion: "Repos del enjambre" },
      { nombre: "Tests", fuente: "/api/mando/tests", formato: "dashboard", descripcion: "Resultados de vitest" },
      { nombre: "TypeCheck", fuente: "/api/mando/typecheck", formato: "lista", descripcion: "Errores de tsc" },
      { nombre: "Despliegues", fuente: "/api/mando/despliegues", formato: "timeline", descripcion: "Historial de deploys" },
    ],
    piezas: [
      { nombre: "Ejecutar tests", tipo: "comando", descripcion: "Lanza vitest en worktree", configuracion: { comando: "vitest run" } },
      { nombre: "TypeCheck", tipo: "comando", descripcion: "Ejecuta tsc --noEmit", configuracion: { comando: "tsc --noEmit" } },
      { nombre: "Build Next", tipo: "programa", descripcion: "Compila para producción", configuracion: { comando: "next build" } },
    ],
  },
  "comunidad": {
    nombre: "Comunidad",
    funcion: "comunidad",
    descripcion: "Grupos, eventos, gobernanza y participación.",
    carpetas: [
      { nombre: "Grupos", fuente: "/api/mando/grupos", formato: "cuadricula", descripcion: "Grupos y comunidades" },
      { nombre: "Eventos", fuente: "/api/mando/eventos", formato: "calendario", descripcion: "Eventos programados" },
      { nombre: "Gobernanza", fuente: "/api/mando/gobernanza", formato: "tabla", descripcion: "Propuestas y votos" },
      { nombre: "Miembros", fuente: "/api/mando/miembros", formato: "lista", descripcion: "Participantes activos" },
    ],
    piezas: [
      { nombre: "Crear propuesta", tipo: "comando", descripcion: "Inicia una propuesta de gobernanza", configuracion: { tipo: "propuesta" } },
      { nombre: "Convocatoria", tipo: "programa", descripcion: "Envía convocatoria a miembros", configuracion: { canal: "telegram" } },
    ],
  },
  "libre": {
    nombre: "Piso libre",
    funcion: "libre",
    descripcion: "Piso personalizable sin función predefinida.",
    carpetas: [],
    piezas: [],
  },
};

export function crearPisoDesdePlantilla(
  edificioId: string,
  plantilla: PlantillaPiso,
  ahora: number = Date.now(),
): Piso {
  const meta = funcionMeta(plantilla.funcion);
  const piso = {
    id: `pis-${crypto.randomUUID().slice(0, 8)}`,
    edificioId,
    nombre: plantilla.nombre,
    descripcion: plantilla.descripcion || meta.descripcion,
    funcion: plantilla.funcion,
    carpetas: plantilla.carpetas.map((c, i) => ({
      id: `car-${ahora}-${i}`,
      nombre: c.nombre,
      fuente: c.fuente,
      formato: c.formato,
      descripcion: c.descripcion,
      creadoEn: ahora,
      actualizadoEn: ahora,
    })),
    piezas: plantilla.piezas.map((p, i) => ({
      id: `pza-${ahora}-${i}`,
      nombre: p.nombre,
      tipo: p.tipo,
      descripcion: p.descripcion,
      permiso: { ...PERMISO_POR_DEFECTO, ...plantilla.permiso, ejecutar: "privado" },
      configuracion: p.configuracion,
      creadoEn: ahora,
      actualizadoEn: ahora,
    })),
    permiso: { ...PERMISO_POR_DEFECTO, ...plantilla.permiso },
    asignacionNodos: plantilla.asignacionNodos ?? [],
    asignacionNeuronas: plantilla.asignacionNeuronas ?? [],
    capaTransmision: plantilla.capaTransmision ?? "defecto",
    vista: plantilla.vista ?? "3d",
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
  return piso;
}

export function edificioMetaGenesis(duenio: string, ahora: number = Date.now()): Edificio {
  const base = crearEdificio(
    duenio,
    "MetaGenesis",
    "metagenesis",
    "Edificio central de dirección del enjambre: canales, directores, colas, agentes, pruebas, publicación, nodos y biblioteca.",
    ahora
  );

  const pisosNombres = [
    "Dirección",
    "Enjambre",
    "Pruebas",
    "Publicación",
    "Nodos",
    "Biblioteca",
  ] as const;

  let edificio = base;
  const pisosIds: string[] = [];

  for (const nombre of pisosNombres) {
    const funcion: FuncionPiso =
      nombre === "Dirección" ? "operaciones" :
      nombre === "Enjambre" ? "operaciones" :
      nombre === "Pruebas" ? "desarrollo" :
      nombre === "Publicación" ? "operaciones" :
      nombre === "Nodos" ? "nodos-y-servidores" : "contenidos";

    const plantilla = PLANTILLAS_PISO[funcion];
    const piso = crearPisoDesdePlantilla(edificio.id, { ...plantilla, nombre, funcion }, ahora);
    pisosIds.push(piso.id);
    edificio = { ...edificio, pisos: [...edificio.pisos, piso] };
  }

  edificio = añadirVinculo(edificio, "contiene", "piso", pisosIds[0], "piso", pisosIds[1], "Dirección contiene Enjambre", ahora);
  edificio = añadirVinculo(edificio, "alimenta", "piso", pisosIds[0], "piso", pisosIds[2], "Dirección alimenta Pruebas", ahora);
  edificio = añadirVinculo(edificio, "ejecuta", "piso", pisosIds[1], "piso", pisosIds[3], "Enjambre ejecuta Publicación", ahora);
  edificio = añadirVinculo(edificio, "sincroniza", "piso", pisosIds[4], "piso", pisosIds[0], "Nodos sincroniza con Dirección", ahora);
  edificio = añadirVinculo(edificio, "refleja", "piso", pisosIds[5], "piso", pisosIds[0], "Biblioteca refleja Dirección", ahora);

  return { ...edificio, actualizadoEn: ahora };
}

export function edificioGenesis(duenio: string, ahora: number = Date.now()): Edificio {
  const base = crearEdificio(
    duenio,
    "Genesis",
    "genesis",
    "Edificio personal: tu Genesis, tu instrumento, tu exocórtex.",
    ahora
  );

  const plantillasGenesis: Array<{ nombre: string; funcion: FuncionPiso }> = [
    { nombre: "Mi Tablero", funcion: "contenidos" },
    { nombre: "Mis Neuronas", funcion: "nodos-y-servidores" },
    { nombre: "Mis Recursos", funcion: "recursos" },
    { nombre: "Mis Agentes", funcion: "operaciones" },
    { nombre: "Mi Código", funcion: "desarrollo" },
    { nombre: "Mi Comunidad", funcion: "comunidad" },
    { nombre: "Libre", funcion: "libre" },
  ];

  let edificio = base;
  const pisosIds: string[] = [];

  for (const { nombre, funcion } of plantillasGenesis) {
    const plantilla = PLANTILLAS_PISO[funcion];
    const piso = crearPisoDesdePlantilla(edificio.id, { ...plantilla, nombre, funcion }, ahora);
    pisosIds.push(piso.id);
    edificio = { ...edificio, pisos: [...edificio.pisos, piso] };
  }

  edificio = añadirVinculo(edificio, "contiene", "piso", pisosIds[0], "piso", pisosIds[1], "Tablero contiene Neuronas", ahora);
  edificio = añadirVinculo(edificio, "alimenta", "piso", pisosIds[2], "piso", pisosIds[3], "Recursos alimenta Agentes", ahora);
  edificio = añadirVinculo(edificio, "sincroniza", "piso", pisosIds[4], "piso", pisosIds[0], "Código sincroniza con Tablero", ahora);
  edificio = añadirVinculo(edificio, "refleja", "piso", pisosIds[5], "piso", pisosIds[0], "Comunidad refleja en Tablero", ahora);

  return { ...edificio, actualizadoEn: ahora };
}

export function edificioPoliGenesis(duenio: string, ahora: number = Date.now()): Edificio {
  const base = crearEdificio(
    duenio,
    "PoliGenesis",
    "poligenesis",
    "Edificio de grupo: gobernanza, recursos compartidos, proyectos y memoria colectiva.",
    ahora
  );

  const plantillasPoli: Array<{ nombre: string; funcion: FuncionPiso }> = [
    { nombre: "Gobernanza", funcion: "comunidad" },
    { nombre: "Recursos Comunes", funcion: "recursos" },
    { nombre: "Proyectos", funcion: "desarrollo" },
    { nombre: "Infraestructura", funcion: "nodos-y-servidores" },
    { nombre: "Memoria Colectiva", funcion: "contenidos" },
    { nombre: "Operaciones", funcion: "operaciones" },
    { nombre: "Libre", funcion: "libre" },
  ];

  let edificio = base;
  const pisosIds: string[] = [];

  for (const { nombre, funcion } of plantillasPoli) {
    const plantilla = PLANTILLAS_PISO[funcion];
    const piso = crearPisoDesdePlantilla(edificio.id, { ...plantilla, nombre, funcion }, ahora);
    pisosIds.push(piso.id);
    edificio = { ...edificio, pisos: [...edificio.pisos, piso] };
  }

  edificio = añadirVinculo(edificio, "contiene", "piso", pisosIds[0], "piso", pisosIds[2], "Gobernanza contiene Proyectos", ahora);
  edificio = añadirVinculo(edificio, "alimenta", "piso", pisosIds[1], "piso", pisosIds[2], "Recursos alimenta Proyectos", ahora);
  edificio = añadirVinculo(edificio, "sincroniza", "piso", pisosIds[3], "piso", pisosIds[1], "Infraestructura sincroniza Recursos", ahora);
  edificio = añadirVinculo(edificio, "refleja", "piso", pisosIds[4], "piso", pisosIds[0], "Memoria refleja Gobernanza", ahora);
  edificio = añadirVinculo(edificio, "ejecuta", "piso", pisosIds[5], "piso", pisosIds[2], "Operaciones ejecuta Proyectos", ahora);

  return { ...edificio, actualizadoEn: ahora };
}

export function edificiosPorDefecto(duenio: string, ahora: number = Date.now()): Edificio[] {
  return [
    edificioMetaGenesis(duenio, ahora),
    edificioGenesis(duenio, ahora),
    edificioPoliGenesis(duenio, ahora),
  ];
}