/**
 * Proyectos · Conexiones (contrato 1218, §4.5).
 * Funciones puras: conectar un proyecto a canales, estaciones, cerebros, nodos y neuronas,
 * y decir qué se comparte, con qué permiso y por qué capa.
 */
import type { CapaConciencia } from "@/lib/astraura/capas-conciencia";
import type { LibraryBrainAccess } from "@/lib/library/brain-links";
import { puedeEscribir, type Proyecto } from "./proyectos-puro";

/** Canales y estaciones pueden ser públicos; cerebros, nodos y neuronas son siempre privados. */
export type DestinoConexion =
    | { tipo: "canal" | "estacion"; id: string; publico: boolean }
    | { tipo: "cerebro" | "nodo" | "neurona"; id: string };

export type DatoCompartido = "ficha" | "hitos" | "areas" | "participantes";

export interface Conexion {
    destino: DestinoConexion;
    comparte: DatoCompartido[];
    permiso: Exclude<LibraryBrainAccess, "none">;
    capa: CapaConciencia;
}

export type ResultadoConexion = { ok: true; conexiones: Conexion[] } | { ok: false; error: string };

const SIN_PERMISO: ResultadoConexion = { ok: false, error: "No tienes permiso para editar este proyecto." };

const esPublico = (d: DestinoConexion): boolean => "publico" in d && d.publico;

/** Sale fuera del círculo del proyecto: destino público o capa colectiva. */
const saleFuera = (c: Conexion): boolean => esPublico(c.destino) || c.capa === "colectiva";

const otras = (conexiones: Conexion[], destino: DestinoConexion): Conexion[] =>
    conexiones.filter((c) => c.destino.tipo !== destino.tipo || c.destino.id !== destino.id);

/** Añade la conexión; si el destino ya estaba conectado, la sustituye. */
export function conectar(proyecto: Proyecto, userId: string, nueva: Conexion, actuales: Conexion[]): ResultadoConexion {
    if (!puedeEscribir(proyecto, userId)) return SIN_PERMISO;
    if (saleFuera(nueva) && proyecto.visibilidad !== "publica") {
        return { ok: false, error: "Solo un proyecto público puede salir a un destino público o a la capa colectiva." };
    }
    if (esPublico(nueva.destino) && nueva.permiso === "write") {
        return { ok: false, error: "Un destino público solo puede leer." };
    }
    return { ok: true, conexiones: [...otras(actuales, nueva.destino), nueva] };
}

export function desconectar(
    proyecto: Proyecto,
    userId: string,
    destino: DestinoConexion,
    actuales: Conexion[],
): ResultadoConexion {
    if (!puedeEscribir(proyecto, userId)) return SIN_PERMISO;
    return { ok: true, conexiones: otras(actuales, destino) };
}

/**
 * Lo que se entrega HOY por una conexión. Se evalúa al compartir, no solo al conectar:
 * un proyecto archivado, o que dejó de ser público, ya no sale.
 */
export function loQueSeComparte(proyecto: Proyecto, conexion: Conexion): DatoCompartido[] {
    if (proyecto.archivado) return [];
    if (saleFuera(conexion) && proyecto.visibilidad !== "publica") return [];
    return saleFuera(conexion) ? conexion.comparte.filter((d) => d !== "participantes") : conexion.comparte;
}
