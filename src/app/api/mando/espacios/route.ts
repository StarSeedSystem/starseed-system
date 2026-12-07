import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import type {
    EspaciosRespuesta,
    EspacioSolicitud,
    SucesoEspacio,
    GobernadorEstado,
    LimiteClaudeEquipo,
    LimitesClaudeEstado,
} from "@/lib/mando/espacios-tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR_ESPACIOS = path.join(os.homedir(), ".starseed", "espacios");
const ARCHIVO_SOLICITUDES = path.join(DIR_ESPACIOS, "solicitudes.json");
const ARCHIVO_SUCESOS = path.join(DIR_ESPACIOS, "sucesos.jsonl");
const ARCHIVO_GOBERNADOR = path.join(os.homedir(), ".starseed", "gobernador.json");
const ARCHIVO_LIMITE_EQUIPO = path.join(os.homedir(), ".starseed", "produccion", "equipo-claude", "limite.json");
const ARCHIVO_LIMITES_CLAUDE = path.join(os.homedir(), ".starseed", "limites-claude.json");

async function leerJsonSeguro<T>(ruta: string, porDefecto: T): Promise<T> {
    try {
        const contenido = await readFile(ruta, "utf-8");
        const parseado = JSON.parse(contenido);
        return parseado as T;
    } catch {
        return porDefecto;
    }
}

async function leerSucesos(): Promise<SucesoEspacio[]> {
    try {
        const contenido = await readFile(ARCHIVO_SUCESOS, "utf-8");
        const lineas = contenido.trim().split("\n").filter((l) => l.trim());
        return lineas
            .map((linea) => {
                try {
                    return JSON.parse(linea) as SucesoEspacio;
                } catch {
                    return null;
                }
            })
            .filter((s): s is SucesoEspacio => s !== null)
            .slice(-50);
    } catch {
        return [];
    }
}

function normalizarSolicitud(s: unknown): EspacioSolicitud | null {
    if (!s || typeof s !== "object") return null;
    const obj = s as Record<string, unknown>;
    return {
        id: String(obj.id ?? ""),
        titulo: String(obj.titulo ?? ""),
        tipo: String(obj.tipo ?? "general"),
        orden: String(obj.orden ?? ""),
        ordenes: (obj.ordenes as Record<string, string>) ?? {},
        cwd: String(obj.cwd ?? ""),
        pide: String(obj.pide ?? "direccion"),
        prioridad: typeof obj.prioridad === "number" ? obj.prioridad : 2,
        nodos: Array.isArray(obj.nodos) ? obj.nodos.map(String) : [],
        requisitos: (obj.requisitos as Record<string, unknown>) ?? {},
        espera_min: typeof obj.espera_min === "number" ? obj.espera_min : 15,
        ceder_max_min: typeof obj.ceder_max_min === "number" ? obj.ceder_max_min : 90,
        duracion_max_min: typeof obj.duracion_max_min === "number" ? obj.duracion_max_min : 90,
        reintentos: typeof obj.reintentos === "number" ? obj.reintentos : 3,
        retiene: typeof obj.retiene === "boolean" ? obj.retiene : true,
        estado: String(obj.estado ?? "pendiente") as EspacioSolicitud["estado"],
        creado: typeof obj.creado === "number" ? obj.creado : Date.now() / 1000,
        espera_desde: typeof obj.espera_desde === "number" ? obj.espera_desde : Date.now() / 1000,
        intentos: typeof obj.intentos === "number" ? obj.intentos : 0,
        nodo: obj.nodo ? String(obj.nodo) : undefined,
        inicio: typeof obj.inicio === "number" ? obj.inicio : undefined,
        pid: typeof obj.pid === "number" ? obj.pid : undefined,
        fin: typeof obj.fin === "number" ? obj.fin : undefined,
        rc: typeof obj.rc === "number" ? obj.rc : undefined,
        motivo: obj.motivo ? String(obj.motivo) : undefined,
        cede_desde: typeof obj.cede_desde === "number" ? obj.cede_desde : undefined,
        no_antes_de: typeof obj.no_antes_de === "number" ? obj.no_antes_de : undefined,
    };
}

function normalizarGobernador(g: unknown): GobernadorEstado | null {
    if (!g || typeof g !== "object") return null;
    const obj = g as Record<string, unknown>;
    return {
        trabajadores: typeof obj.trabajadores === "number" ? obj.trabajadores : 0,
        retener_arranques: typeof obj.retener_arranques === "boolean" ? obj.retener_arranques : false,
        retener_hasta: typeof obj.retener_hasta === "number" ? obj.retener_hasta : 0,
        motivo: String(obj.motivo ?? ""),
        espacio: obj.espacio && typeof obj.espacio === "object"
            ? {
                id: String((obj.espacio as Record<string, unknown>).id ?? ""),
                titulo: String((obj.espacio as Record<string, unknown>).titulo ?? ""),
                estado: String((obj.espacio as Record<string, unknown>).estado ?? ""),
            }
            : null,
        presion: typeof obj.presion === "number" ? obj.presion : null,
        ram_libre_mb: typeof obj.ram_libre_mb === "number" ? obj.ram_libre_mb : null,
        swap_mb: typeof obj.swap_mb === "number" ? obj.swap_mb : null,
        swap_total_mb: typeof obj.swap_total_mb === "number" ? obj.swap_total_mb : null,
        ram_pura_mb: typeof obj.ram_pura_mb === "number" ? obj.ram_pura_mb : null,
        disco_libre_mb: typeof obj.disco_libre_mb === "number" ? obj.disco_libre_mb : null,
        nucleos: typeof obj.nucleos === "number" ? obj.nucleos : undefined,
        ram_total_mb: typeof obj.ram_total_mb === "number" ? obj.ram_total_mb : undefined,
        t: typeof obj.t === "string" ? obj.t : undefined,
    };
}

function normalizarLimiteEquipo(l: unknown): LimiteClaudeEquipo | null {
    if (!l || typeof l !== "object") return null;
    const obj = l as Record<string, unknown>;
    const hasta = typeof obj.hasta === "number" ? obj.hasta : 0;
    if (hasta <= 0 || hasta <= Date.now() / 1000) return null;
    return {
        hasta,
        hasta_texto: String(obj.hasta_texto ?? ""),
        aviso: String(obj.aviso ?? ""),
        t: String(obj.t ?? ""),
    };
}

function normalizarLimitesClaude(l: unknown): LimitesClaudeEstado | null {
    if (!l || typeof l !== "object") return null;
    const obj = l as Record<string, unknown>;
    const lecturas = Array.isArray(obj.lecturas) ? obj.lecturas : [];
    const ultima = lecturas.length > 0 ? lecturas[lecturas.length - 1] : {};
    if (!ultima || typeof ultima !== "object") return null;
    const u = ultima as Record<string, unknown>;
    try {
        const ahora = new Date();
        const t = new Date(String(u.t ?? ""));
        const lectura_hace_min = Number.isFinite(t.getTime()) ? Math.max(0, (ahora.getTime() - t.getTime()) / 60000) : null;
        const desactualizada = lectura_hace_min === null || lectura_hace_min > 120;
        const umbral = typeof obj.umbral_pct === "number" ? obj.umbral_pct : 90;

        function ventana(campo: "sesion" | "semana" | "modelo") {
            const pct = typeof u[`${campo}_pct`] === "number" ? u[`${campo}_pct`] : null;
            const reinicio_texto = typeof u[`${campo}_reinicio`] === "string" ? u[`${campo}_reinicio`] : null;
            const reinicio = reinicio_texto ? new Date(reinicio_texto) : null;
            const reiniciada = reinicio && reinicio <= ahora;
            const valor = reiniciada ? 0 : pct;
            const minutos = reinicio && !reiniciada ? Math.max(0, Math.floor((reinicio.getTime() - ahora.getTime()) / 60000)) : null;
            let tono = "ok";
            if (valor !== null && (valor >= umbral)) tono = "peligro";
            else if (valor !== null && valor >= 60) tono = "aviso";
            if (desactualizada && valor !== null && tono === "ok") tono = "aviso";
            return {
                pct: valor,
                queda: valor !== null ? 100 - valor : null,
                reinicio: reinicio_texto ?? "",
                minutos_para_reinicio: minutos,
                coste: null,
                proyeccion: null,
                reiniciada,
                tono,
            };
        }

        return {
            sesion: ventana("sesion"),
            semana: ventana("semana"),
            modelo: ventana("modelo"),
            modelo_nombre: typeof u.modelo_nombre === "string" ? u.modelo_nombre : undefined,
            lectura_hace_min,
            desactualizada,
            recomendacion: null,
        };
    } catch {
        return null;
    }
}

export async function GET(): Promise<Response> {
    const veto = await guardianMando(new Request("http://localhost"));
    if (veto) return veto;

    try {
        const [solicitudesRaw, sucesos, gobernadorRaw, limiteEquipoRaw, limitesClaudeRaw] = await Promise.all([
            leerJsonSeguro<unknown[]>(ARCHIVO_SOLICITUDES, []),
            leerSucesos(),
            leerJsonSeguro<unknown>(ARCHIVO_GOBERNADOR, null),
            leerJsonSeguro<unknown>(ARCHIVO_LIMITE_EQUIPO, null),
            leerJsonSeguro<unknown>(ARCHIVO_LIMITES_CLAUDE, null),
        ]);

        const solicitudes = solicitudesRaw.map(normalizarSolicitud).filter((s): s is EspacioSolicitud => s !== null);
        const gobernador = normalizarGobernador(gobernadorRaw);
        const limite_equipo = normalizarLimiteEquipo(limiteEquipoRaw);
        const limites_claude = normalizarLimitesClaude(limitesClaudeRaw);

        const respuesta: EspaciosRespuesta = {
            generado: new Date().toISOString(),
            solicitudes,
            sucesos,
            gobernador,
            limite_equipo,
            limites_claude,
        };

        return Response.json(respuesta, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err);
        return Response.json(
            {
                generado: new Date().toISOString(),
                solicitudes: [],
                sucesos: [],
                gobernador: null,
                limite_equipo: null,
                limites_claude: null,
                error: `No se pudieron leer los espacios dedicados: ${mensaje}`,
            },
            { headers: { "Cache-Control": "no-store" } },
        );
    }
}