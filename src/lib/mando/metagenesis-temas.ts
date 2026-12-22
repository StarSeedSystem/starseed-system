/**
 * MGX1220A · Catálogo de la navegación de MetaGenesis, por TEMAS.
 * ─────────────────────────────────────────────────────────────────────────────
 * Maggasukha (17-12): «MetaGenesis está muy confuso con tantas ventanas y pestañas en primer
 * plano». Las 32 pestañas iban en siete familias desiguales (Medios con ocho, Agentes con ocho,
 * Comunidad mezclando canales con la Oficina 3D). Ahora van en ocho temas con nombre claro, de
 * dos a cinco secciones cada uno, y cada tema dice en una frase qué encuentras dentro.
 *
 * Reglas que este archivo protege (metagenesis.md §11):
 *   · Nunca se renombra un `value`: el `id` de cada sección es el de siempre. Lo nuevo es el
 *     nombre que se lee y el tema donde vive.
 *   · Un `value` desconocido fallaba en silencio. Los destinos viejos que nunca fueron pestaña
 *     (`lanzamientos`, `mapa-medios`…) se resuelven por `ALIAS_PESTANAS`.
 *   · Un id de tema (`red`, `configuracion`…) también vale como `?pestana=`: abre su primera sección.
 *
 * PURO: sin React ni Node; lo usan la consola (`centro-mando.tsx`) y las pruebas.
 * Plan completo: architecture/metagenesis-rediseno-1220.md
 */
import { NOMBRES_CANALES_POR_DEFECTO } from "@/lib/mando/canales-nombres";

export const TEMAS_METAGENESIS = [
    {
        id: "tareas",
        nombre: "Tareas y olas",
        descripcion: "Lo que el enjambre está haciendo ahora: procesos en marcha, olas e informes y la oficina 3D donde se le ve trabajar.",
    },
    {
        id: "enjambre",
        nombre: "Enjambre y agentes",
        descripcion: "Quién trabaja y cómo se suma: el director, la flota gratuita, Astra, el taller de agentes y crear un enjambre.",
    },
    {
        id: "direccion",
        nombre: "Chats y dirección",
        descripcion: "Hablar con la dirección y los canales: chat de orquestación, canales, audiovisual y reportes.",
    },
    {
        id: "versiones",
        nombre: "Versiones y publicación",
        descripcion: "Lo que sale hacia el repositorio y las neuronas: cambios por publicar y versiones por capas.",
    },
    {
        id: "conocimiento",
        nombre: "Conocimiento",
        descripcion: "Lo que saben los agentes: contextos, memorias, áreas, entornos y aprendizaje.",
    },
    {
        id: "herramientas",
        nombre: "Modelos y herramientas",
        descripcion: "Con qué se trabaja: modelos nuevos, Higgsfield, voces y el servidor 1.58.",
    },
    {
        id: "red",
        nombre: "Red y nodos",
        descripcion: "Dónde corre todo: esta neurona, espacios y nodos, capas de red, recursos y túnel.",
    },
    {
        id: "configuracion",
        nombre: "Ajustes",
        descripcion: "Cómo se comporta MetaGenesis: ajustes generales, directores, potencia de Claude y accesos.",
    },
] as const;

export type IdTema = (typeof TEMAS_METAGENESIS)[number]["id"];

/**
 * (MGX1220P4) Acento Trinity de cada tema, por familias: zenith `#007FFF` (dirección y saber),
 * horizonte esmeralda (lo que se crea y quién lo crea), lógica ámbar (lo que sale y el sistema)
 * y ancla carmesí (los ajustes). La navegación traduce el acento a sus clases.
 */
export type AcentoTema = "zenith" | "horizonte" | "logica" | "ancla";
export const ACENTO_DE_TEMA: Readonly<Record<IdTema, AcentoTema>> = {
    tareas: "horizonte",
    enjambre: "horizonte",
    direccion: "zenith",
    versiones: "logica",
    conocimiento: "zenith",
    herramientas: "logica",
    red: "logica",
    configuracion: "ancla",
};

/** Nombre visible de un tema → su id (la navegación recibe nombres). `null` si no es un tema. */
export function idDeTemaPorNombre(nombre: string): IdTema | null {
    return TEMAS_METAGENESIS.find((t) => t.nombre === nombre)?.id ?? null;
}

/**
 * Las secciones (segundo nivel), en el orden en que se ven dentro de su tema.
 * `id` = el `value` de siempre de la pestaña. NO lo cambies: añade un alias.
 */
export const SECCIONES_METAGENESIS = [
    // Tareas y olas
    { id: "procesos", etiqueta: "Procesos en marcha", tema: "tareas" },
    { id: "olas", etiqueta: "Olas e informes", tema: "tareas" },
    // (MGX1220P3) Antes en «Enjambre y agentes»: pasó aquí para dejar sitio a «Crear enjambre» sin
    // pasar de 5 secciones por tema. Es donde se VE trabajar al enjambre. El value no cambia.
    { id: "oficina", etiqueta: "Oficina 3D", tema: "tareas" },
    // Enjambre y agentes
    { id: "director", etiqueta: "Director de orquestación", tema: "enjambre" },
    { id: "flota", etiqueta: "Flota gratuita", tema: "enjambre" },
    { id: "astra", etiqueta: "Astra", tema: "enjambre" },
    { id: "taller", etiqueta: "Taller del agente", tema: "enjambre" },
    // (MGX1220P3) El asistente de 4 pasos que iba fijo al final de la página.
    { id: "crear-enjambre", etiqueta: "Crear enjambre", tema: "enjambre" },
    // Chats y dirección
    { id: "chat", etiqueta: "Chat de orquestación", tema: "direccion" },
    { id: "canales", etiqueta: "Canales StarSeed", tema: "direccion" },
    { id: "produccion-audiovisual", etiqueta: NOMBRES_CANALES_POR_DEFECTO.audiovisual, tema: "direccion" },
    { id: "reportes", etiqueta: "Reportes", tema: "direccion" },
    // (PDA1012) El agente social de MetaGenesis: cola para aprobar, piezas, directorio y donaciones.
    { id: "metageminis", etiqueta: "MetaGeminis", tema: "direccion" },
    // Versiones y publicación
    { id: "commits", etiqueta: "Commits pendientes", tema: "versiones" },
    { id: "publicar", etiqueta: "Publicar", tema: "versiones" },
    // (2026-10-10) Cómo llega cada capa del OS a cada neurona (architecture/actualizaciones-por-capas-sop.md).
    { id: "actualizaciones", etiqueta: "Versiones por capas", tema: "versiones" },
    // Conocimiento
    { id: "contextos", etiqueta: "Contextos", tema: "conocimiento" },
    { id: "memorias", etiqueta: "Memorias", tema: "conocimiento" },
    { id: "areas", etiqueta: "Áreas", tema: "conocimiento" },
    { id: "entornos", etiqueta: "Entornos", tema: "conocimiento" },
    { id: "aprendizaje", etiqueta: "Aprendizaje", tema: "conocimiento" },
    // Modelos y herramientas
    // (2026-10-28) El vigía de modelos: lo último que trajo su pasada diaria por área.
    { id: "novedades-modelos", etiqueta: "Modelos nuevos", tema: "herramientas" },
    // HGF1129J: créditos del mes, propuestas, paquetes y modelos de Higgsfield.
    { id: "higgsfield", etiqueta: "Higgsfield", tema: "herramientas" },
    { id: "voces", etiqueta: "Voces", tema: "herramientas" },
    { id: "servidor", etiqueta: "Servidor 1.58", tema: "herramientas" },
    // Red y nodos
    { id: "neurona", etiqueta: "Esta neurona", tema: "red" },
    { id: "espacios", etiqueta: "Espacios y nodos", tema: "red" },
    // LAB1220G: con la subpestaña «Pruebas» (matriz de pruebas de la malla) dentro.
    { id: "capas-red", etiqueta: "Capas y pruebas", tema: "red" },
    // (2026-10-30 · APM1017Zb) Apps en la malla §12: ofertas, préstamos vivos y réplicas.
    { id: "recursos-red", etiqueta: "Recursos de la red", tema: "red" },
    { id: "tunel-metagenesis", etiqueta: "Túnel de acceso", tema: "red" },
    // Ajustes
    { id: "ajustes", etiqueta: "General", tema: "configuracion" },
    { id: "ajustes_director", etiqueta: "Directores", tema: "configuracion" },
    // NIV1222A: el nivelador manual de Claude y el modelo de cada especialista.
    { id: "potencia-claude", etiqueta: "Potencia de Claude", tema: "configuracion" },
    // (2026-10-10) Quién entra en MetaGenesis desde otras neuronas.
    { id: "accesos", etiqueta: "Accesos", tema: "configuracion" },
] as const satisfies readonly { id: string; etiqueta: string; tema: IdTema }[];

export type IdSeccion = (typeof SECCIONES_METAGENESIS)[number]["id"];
export type SeccionMetaGenesis = (typeof SECCIONES_METAGENESIS)[number];

/**
 * Valores de `?pestana=` (o de un «ir a») que no son el `value` de una sección.
 * Cada uno, con de dónde viene: así nadie lo borra por «no usado».
 */
export const ALIAS_PESTANAS: Readonly<Record<string, IdSeccion>> = {
    // medidores.ts «Ver Centro de Versiones» (medidor Versiones): nunca hubo pestaña con ese value.
    lanzamientos: "actualizaciones",
    // LAB1220G: las pruebas de la malla viven como subpestaña de «Capas y pruebas».
    pruebas: "capas-red",
    "pruebas-malla": "capas-red",
    versiones: "actualizaciones",
    // medidores.ts «Ver mapa de medios» (medidor Almacenamiento).
    "mapa-medios": "espacios",
    // oracle-consumo-resumen.tsx «Ver en Consumo y créditos»: el consumo vive en el pulso, encima
    // de las pestañas; se abre la portada de la consola.
    metagenesis: "procesos",
    // agente_sintesis.py «Acciones de Maggasukha»: «Te toca a ti» vive en el pulso (cola MGX1220).
    acciones: "procesos",
    // Nombres que se leen ahora y palabras con que se piden (Maggasukha pide «chats», «proyectos»…).
    chats: "chat",
    orquestacion: "chat",
    audiovisual: "produccion-audiovisual",
    canal: "canales",
    proyectos: "contextos",
    mapas: "contextos",
    memoria: "memorias",
    modelos: "novedades-modelos",
    nodos: "espacios",
    tunel: "tunel-metagenesis",
    directores: "ajustes_director",
    general: "ajustes",
    // (MGX1220P3) Palabras con que se pide el asistente.
    crear: "crear-enjambre",
    "nuevo-enjambre": "crear-enjambre",
};

const POR_ID = new Map<string, SeccionMetaGenesis>(SECCIONES_METAGENESIS.map((s) => [s.id, s]));

export function seccionesDeTema(tema: IdTema | string): SeccionMetaGenesis[] {
    return SECCIONES_METAGENESIS.filter((s) => s.tema === tema);
}

export function temaDeSeccion(id: string): (typeof TEMAS_METAGENESIS)[number] | null {
    const s = POR_ID.get(id);
    return s ? (TEMAS_METAGENESIS.find((t) => t.id === s.tema) ?? null) : null;
}

/**
 * Traduce lo que llegue por URL, por un medidor o por un botón a la sección que se abre:
 * el `value` mismo, un alias, o un tema (su primera sección). `null` si no se reconoce:
 * el que llama elige el destino por defecto (hoy «procesos»).
 */
export function resolverPestana(valor: string | null | undefined): IdSeccion | null {
    if (!valor) return null;
    const limpio = valor.trim().toLowerCase();
    if (!limpio) return null;
    const directa = POR_ID.get(limpio);
    if (directa) return directa.id;
    const alias = ALIAS_PESTANAS[limpio];
    if (alias) return alias;
    const tema = TEMAS_METAGENESIS.find((t) => t.id === limpio);
    if (tema) return seccionesDeTema(tema.id)[0]?.id ?? null;
    return null;
}

/** Lista plana `{id, etiqueta, grupo}` que pinta la navegación (grupo = nombre del tema). */
export function pestanasPorTema(): { id: IdSeccion; etiqueta: string; grupo: string }[] {
    return TEMAS_METAGENESIS.flatMap((t) =>
        seccionesDeTema(t.id).map((s) => ({ id: s.id, etiqueta: s.etiqueta as string, grupo: t.nombre as string })),
    );
}

/** Nombre del tema → su frase, para la ayuda bajo los temas. */
export const DESCRIPCION_DE_TEMA: Readonly<Record<string, string>> = Object.fromEntries(
    TEMAS_METAGENESIS.map((t) => [t.nombre, t.descripcion]),
);
