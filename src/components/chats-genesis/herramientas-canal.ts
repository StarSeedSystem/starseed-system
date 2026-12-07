/**
 * Chats de Genesis · herramientas por canal de dirección (GEN1201V · 2026-12-07)
 * ─────────────────────────────────────────────────────────────────────────────
 * PURO: sin React, sin red y sin disco. Traduce el perfil que ya existe
 * (`canalPorPuenteAstraura`) a acciones que la cabecera puede ejecutar de verdad, y ofrece
 * los filtros del hilo por autor y la búsqueda. Las acciones que gastan créditos o publican
 * llevan `requiereConfirmacion`: la interfaz no las lanza sin un segundo toque de la persona.
 */

import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";
import type { IdCanalEspecializado, PerfilCanalEspecializado } from "@/lib/mando/canales-especializados";
import { nombreDeAutor } from "@/lib/mando/chat-director-feed";

/** Los tres canales de MetaGenesis más los dos de Genesis y el canal de solo lectura. */
export type IdCanalGenesis = IdCanalEspecializado | "avisos" | "genesis" | "poligenesis";

export type TipoAccionCanal = "consulta" | "confirmar" | "aprobacion";

export interface AccionCanal {
    id: string;
    etiqueta: string;
    descripcion: string;
    tipo: TipoAccionCanal;
    /** true = no se ejecuta sin un segundo toque explícito de la persona. */
    requiereConfirmacion: boolean;
}

export type FiltroAutor = "todos" | "persona" | "director" | "agente" | "sistema";

export type GrupoAutor = Exclude<FiltroAutor, "todos">;

const ACCIONES: Record<IdCanalGenesis, AccionCanal[]> = {
    principal: [
        { id: "estado-encargos", etiqueta: "Estado de encargos", descripcion: "Encargos abiertos y compilaciones en curso, sin gastar cuota.", tipo: "consulta", requiereConfirmacion: false },
        { id: "pedir-compilacion", etiqueta: "Pedir compilación", descripcion: "Programa una compilación en el nodo A1 tras comprobar las puertas.", tipo: "confirmar", requiereConfirmacion: true },
        { id: "ultima-ronda", etiqueta: "Última ronda de pruebas", descripcion: "Tabla de la última ronda: tsc, vitest y compilación.", tipo: "consulta", requiereConfirmacion: false },
    ],
    general: [
        { id: "enjambre", etiqueta: "Enjambre", descripcion: "Agentes escribiendo, tareas bloqueadas y worktrees vivos.", tipo: "consulta", requiereConfirmacion: false },
        { id: "puertas", etiqueta: "Puertas", descripcion: "Estado de tsc, vitest y build antes de publicar.", tipo: "consulta", requiereConfirmacion: false },
        { id: "colas", etiqueta: "Colas", descripcion: "Lo que espera en cada cola de ola.", tipo: "consulta", requiereConfirmacion: false },
    ],
    audiovisual: [
        { id: "tablero-casos", etiqueta: "Tablero de casos", descripcion: "Casos de diseño y producción abiertos, con su responsable.", tipo: "consulta", requiereConfirmacion: false },
        { id: "stitch-design", etiqueta: "Stitch / DESIGN.md", descripcion: "Abre el flujo de diseño profesional y el DESIGN.md vigente.", tipo: "consulta", requiereConfirmacion: false },
        { id: "higgsfield", etiqueta: "Higgsfield", descripcion: "Prepara una propuesta de vídeo; no gasta créditos hasta que Maggasukha la apruebe.", tipo: "aprobacion", requiereConfirmacion: true },
        { id: "notebooklm", etiqueta: "NotebookLM", descripcion: "Encargo multiformato en el A1 con las fuentes vigentes.", tipo: "consulta", requiereConfirmacion: false },
        { id: "drive-produccion", etiqueta: "Drive de producción", descripcion: "Carpetas de producción y última síntesis disponible.", tipo: "consulta", requiereConfirmacion: false },
    ],
    avisos: [],
    genesis: [
        { id: "agente-genesis", etiqueta: "Agente de Mi Genesis", descripcion: "Propuestas para tu cuenta con vista previa y deshacer.", tipo: "consulta", requiereConfirmacion: false },
        { id: "ajustes-chat", etiqueta: "Ajustes del chat", descripcion: "Ajustes de este canal de tu cuenta.", tipo: "consulta", requiereConfirmacion: false },
    ],
    poligenesis: [
        { id: "grupos-paginas", etiqueta: "Grupos y páginas", descripcion: "Entidades con chats de PoliGenesis y su estado.", tipo: "consulta", requiereConfirmacion: false },
        { id: "crear-canal", etiqueta: "Crear canal", descripcion: "Cómo llevar un chat de un grupo o página a PoliGenesis.", tipo: "consulta", requiereConfirmacion: false },
    ],
};

/** Las acciones propias de un canal (una copia: nadie muta el catálogo). */
export function accionesDeCanal(id: IdCanalGenesis): AccionCanal[] {
    return (ACCIONES[id] ?? []).map((a) => ({ ...a }));
}

/** Acciones a partir del perfil que ya publica `canales-especializados.ts`. */
export function accionesDePerfil(perfil: PerfilCanalEspecializado): AccionCanal[] {
    return accionesDeCanal(perfil.id);
}

/** ¿La cabecera de este canal es de solo lectura? (Avisos de los directores). */
export function canalSoloLectura(id: IdCanalGenesis): boolean {
    return id === "avisos";
}

/** Grupo del autor de un mensaje, para los filtros del hilo. */
export function grupoDeAutor(m: Pick<RegistroEspejo, "rol" | "de">): GrupoAutor {
    const de = (m.de ?? "").toLowerCase();
    if (m.rol === "alex" || de === "alex" || de === "telegram-puente") return "persona";
    if (m.rol === "sistema") return "sistema";
    if (m.rol === "agente") return "agente";
    return "director";
}

/** Filtra el hilo por autor; «todos» no recorta nada. */
export function filtrarPorAutor(mensajes: readonly RegistroEspejo[], autor: FiltroAutor): RegistroEspejo[] {
    if (autor === "todos") return [...mensajes];
    return mensajes.filter((m) => grupoDeAutor(m) === autor);
}

/** Busca en el texto, en el autor y en su nombre corto; sin texto, no recorta nada. */
export function buscarEnMensajes(mensajes: readonly RegistroEspejo[], busqueda: string): RegistroEspejo[] {
    const q = busqueda.trim().toLowerCase();
    if (q === "") return [...mensajes];
    return mensajes.filter((m) => {
        const autor = `${m.de} ${nombreDeAutor(m.de)}`.toLowerCase();
        return (m.texto ?? "").toLowerCase().includes(q) || autor.includes(q);
    });
}

/** Resumen corto de un canal para la cabecera plegada. */
export function resumenDeCanal(perfil: PerfilCanalEspecializado): string {
    return perfil.rol;
}
