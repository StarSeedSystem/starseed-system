import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
    perfilDeCanal,
    type IdCanalEspecializado,
    type PerfilCanalEspecializado,
} from "@/lib/mando/canales-especializados";
import { sanearLineaRegistro } from "@/lib/mando/presidente-servidor";
import { raizDelProyecto } from "@/lib/mando/raiz";
import {
    type AdjuntoRicoCanal,
    type ContextoEntregaCanal,
    type EstadoNodoSincronia,
    type PermisosCapaCanal,
    type RespuestaArchivoCanal,
} from "@/lib/mando/mensajes-ricos-canal";

const ejecutarArchivo = promisify(execFile);

export interface ConfigCanalSincronizado {
    hermes_sesion?: string;
    hermes_titulo?: string;
    telegram_bot?: string;
    telegram_env_token?: string;
    telegram_env_chat_id?: string;
    telegram_polling_permitido?: boolean;
    antigravity_chat_id?: string | null;
    astraura_puente?: string;
    jsonl_local?: string;
}

export interface MensajeCanalEspecializado {
    id: string;
    t?: number;
    de: string;
    rol: string;
    tipo?: string;
    canal?: string;
    texto: string;
    archivos?: AdjuntoRicoCanal[];
    contexto?: ContextoEntregaCanal;
    nodos_sync?: EstadoNodoSincronia[];
    capa_permisos?: PermisosCapaCanal;
    respuesta_a?: RespuestaArchivoCanal;
}

export interface ResumenAlcanceEspecializado {
    pendientes: number;
    aprobadosSinEnviar: number;
    contactosListas: number;
    contactosTotal: number;
    ultimoObjetivo?: string;
    ultimoEstado?: string;
}

export interface EstadoCanalEspecializadoRespuesta {
    generadoEn: string;
    canal: IdCanalEspecializado;
    perfil: PerfilCanalEspecializado;
    vinculo: {
        hermesSesion: string | null;
        hermesTitulo: string;
        telegramBot: string;
        astrauraPuente: string;
        gatewayEstado: string;
        telegramGateway: string;
        sincronizado: boolean;
    };
    mensajes: MensajeCanalEspecializado[];
    produccion?: {
        encargoActivo: Record<string, unknown> | null;
        ultimasPeticiones: string[];
        alcance: ResumenAlcanceEspecializado;
    };
}

function leerJsonSeguro<T>(ruta: string, respaldo: T): T {
    try {
        if (!existsSync(ruta)) return respaldo;
        return JSON.parse(readFileSync(ruta, "utf-8")) as T;
    } catch {
        return respaldo;
    }
}

export function esIdCanalEspecializado(valor: string | null | undefined): valor is IdCanalEspecializado {
    return valor === "principal" || valor === "general" || valor === "audiovisual" || valor === "contactos";
}

/** El resumen de alcance sin el último objetivo, que puede ser un nombre o una dirección de persona. */
export function resumenAlcanceSinPersonas(
    resumen: ResumenAlcanceEspecializado,
): ResumenAlcanceEspecializado {
    const copia: ResumenAlcanceEspecializado = { ...resumen };
    delete copia.ultimoObjetivo;
    return copia;
}

function leerConfigCanales(): Partial<Record<IdCanalEspecializado, ConfigCanalSincronizado>> {
    const ruta = path.join(os.homedir(), ".starseed", "canales-direccion.json");
    return leerJsonSeguro<Partial<Record<IdCanalEspecializado, ConfigCanalSincronizado>>>(ruta, {});
}

function archivoJsonlDeCanal(
    canal: IdCanalEspecializado,
    cfg?: ConfigCanalSincronizado,
): string {
    const raiz = raizDelProyecto();
    if (typeof cfg?.jsonl_local === "string" && cfg.jsonl_local.trim()) {
        const rel = cfg.jsonl_local.trim();
        return path.isAbsolute(rel) ? rel : path.join(raiz, rel);
    }
    const nombre = canal === "principal" ? "chat.jsonl" : `${canal}.jsonl`;
    return path.join(raiz, "starseed_memory_root", "mando", "director", nombre);
}

export function sanearAdjuntoRico(adjunto: unknown): AdjuntoRicoCanal | null {
    if (!adjunto || typeof adjunto !== "object") return null;
    const a = adjunto as Record<string, unknown>;
    if (typeof a.nombre !== "string" || typeof a.formato !== "string") return null;
    return {
        nombre: sanearLineaRegistro(a.nombre),
        formato: sanearLineaRegistro(a.formato),
        ...(typeof a.categoria_media === "string" ? { categoria_media: sanearLineaRegistro(a.categoria_media) } : {}),
        ...(typeof a.mime === "string" ? { mime: sanearLineaRegistro(a.mime) } : {}),
        ...(typeof a.tamano === "number" ? { tamano: a.tamano } : {}),
        ...(typeof a.ruta_capa === "string" ? { ruta_capa: sanearLineaRegistro(a.ruta_capa) } : {}),
        ...(typeof a.url_biblioteca === "string" ? { url_biblioteca: sanearLineaRegistro(a.url_biblioteca) } : {}),
        ...(typeof a.url_visor === "string" ? { url_visor: sanearLineaRegistro(a.url_visor) } : {}),
        ...(typeof a.url_preview === "string" ? { url_preview: sanearLineaRegistro(a.url_preview) } : {}),
        ...(typeof a.url_drive === "string" ? { url_drive: sanearLineaRegistro(a.url_drive) } : {}),
        ...(typeof a.extracto === "string" ? { extracto: sanearLineaRegistro(a.extracto) } : {}),
        ...(typeof a.herramientas_abiertas === "boolean" ? { herramientas_abiertas: a.herramientas_abiertas } : {}),
        ...(typeof a.version === "string" ? { version: sanearLineaRegistro(a.version) } : {}),
        ...(Array.isArray(a.versiones) ? { versiones: a.versiones.filter((v): v is string => typeof v === "string").map(sanearLineaRegistro) } : {}),
    };
}

export function sanearContextoEntrega(ctx: unknown): ContextoEntregaCanal | null {
    if (!ctx || typeof ctx !== "object") return null;
    const c = ctx as Record<string, unknown>;
    const requeridos = ["proyecto", "paso", "parte", "plan", "estado", "resumen", "version"] as const;
    for (const k of requeridos) {
        if (typeof c[k] !== "string") return null;
    }
    return {
        proyecto: sanearLineaRegistro(c.proyecto as string),
        paso: sanearLineaRegistro(c.paso as string),
        parte: sanearLineaRegistro(c.parte as string),
        plan: sanearLineaRegistro(c.plan as string),
        estado: sanearLineaRegistro(c.estado as string),
        resumen: sanearLineaRegistro(c.resumen as string),
        version: sanearLineaRegistro(c.version as string),
    };
}

export function sanearNodosSync(nodos: unknown): EstadoNodoSincronia[] | null {
    if (!Array.isArray(nodos)) return null;
    const salida: EstadoNodoSincronia[] = [];
    for (const n of nodos) {
        if (!n || typeof n !== "object") continue;
        const nn = n as Record<string, unknown>;
        if (typeof nn.nodo !== "string" || typeof nn.estado !== "string") continue;
        salida.push({
            nodo: sanearLineaRegistro(nn.nodo),
            estado: sanearLineaRegistro(nn.estado),
            ...(typeof nn.detalle === "string" ? { detalle: sanearLineaRegistro(nn.detalle) } : {}),
        });
    }
    return salida.length > 0 ? salida : null;
}

export function sanearPermisosCapa(perms: unknown): PermisosCapaCanal | null {
    if (!perms || typeof perms !== "object") return null;
    const p = perms as Record<string, unknown>;
    const requeridos = ["capa", "visibilidad", "acceso", "propietario", "ruta_raiz"] as const;
    for (const k of requeridos) {
        if (typeof p[k] !== "string") return null;
    }
    return {
        capa: sanearLineaRegistro(p.capa as string),
        visibilidad: sanearLineaRegistro(p.visibilidad as string),
        acceso: sanearLineaRegistro(p.acceso as string),
        propietario: sanearLineaRegistro(p.propietario as string),
        ruta_raiz: sanearLineaRegistro(p.ruta_raiz as string),
    };
}

export function sanearRespuestaArchivo(resp: unknown): RespuestaArchivoCanal | null {
    if (!resp || typeof resp !== "object") return null;
    const r = resp as Record<string, unknown>;
    return {
        ...(typeof r.mensaje_id === "string" ? { mensaje_id: sanearLineaRegistro(r.mensaje_id) } : {}),
        ...(typeof r.archivo === "string" ? { archivo: sanearLineaRegistro(r.archivo) } : {}),
        ...(typeof r.version === "string" ? { version: sanearLineaRegistro(r.version) } : {}),
        ...(typeof r.accion === "string" ? { accion: sanearLineaRegistro(r.accion) } : {}),
    };
}

export function parsearRegistroJson(records: Record<string, unknown>[]): MensajeCanalEspecializado[] {
    const salida: MensajeCanalEspecializado[] = [];
    for (const reg of records) {
        if (reg.tipo === "entrega") continue;
        const texto = typeof reg.texto === "string" ? sanearLineaRegistro(reg.texto.trim()) : "";
        if (!texto) continue;
        const mensaje: MensajeCanalEspecializado = {
            id: typeof reg.id === "string" ? reg.id : `msg-${salida.length}`,
            ...(typeof reg.t === "number" ? { t: reg.t } : {}),
            de: typeof reg.de === "string" ? reg.de : "sistema",
            rol: typeof reg.rol === "string" ? reg.rol : "director",
            ...(typeof reg.tipo === "string" ? { tipo: reg.tipo } : {}),
            ...(typeof reg.canal === "string" ? { canal: reg.canal } : {}),
            texto,
        };
        const archivos = Array.isArray(reg.archivos)
            ? reg.archivos.map(sanearAdjuntoRico).filter((a): a is AdjuntoRicoCanal => a !== null)
            : undefined;
        if (archivos && archivos.length > 0) mensaje.archivos = archivos;
        const contexto = sanearContextoEntrega(reg.contexto);
        if (contexto) mensaje.contexto = contexto;
        const nodos_sync = sanearNodosSync(reg.nodos_sync);
        if (nodos_sync) mensaje.nodos_sync = nodos_sync;
        const capa_permisos = sanearPermisosCapa(reg.capa_permisos);
        if (capa_permisos) mensaje.capa_permisos = capa_permisos;
        const respuesta_a = sanearRespuestaArchivo(reg.respuesta_a);
        if (respuesta_a) mensaje.respuesta_a = respuesta_a;
        salida.push(mensaje);
    }
    return salida;
}

export function leerMensajesJsonl(ruta: string, limite = 60): MensajeCanalEspecializado[] {
    if (!existsSync(ruta)) return [];
    try {
        const lineas = readFileSync(ruta, "utf-8").split("\n").filter((l) => l.trim().length > 0);
        const records: Record<string, unknown>[] = [];
        for (const linea of lineas.slice(-limite * 2)) {
            try {
                records.push(JSON.parse(linea) as Record<string, unknown>);
            } catch {
                continue;
            }
        }
        return parsearRegistroJson(records).slice(-limite);
    } catch {
        return [];
    }
}

function leerResumenAlcance(raiz: string): ResumenAlcanceEspecializado {
    const dirAlcance = path.join(raiz, "starseed_memory_root", "alcance");
    const pendientesArr = leerJsonSeguro<Array<Record<string, unknown>>>(
        path.join(dirAlcance, "pendientes.json"),
        [],
    );
    const pendientes = Array.isArray(pendientesArr)
        ? pendientesArr.filter((x) => !x?.enviado).length
        : 0;
    const aprobadosSinEnviar = Array.isArray(pendientesArr)
        ? pendientesArr.filter((x) => Boolean(x?.aprobado) && !x?.enviado).length
        : 0;
    const ultimo = Array.isArray(pendientesArr) && pendientesArr.length > 0
        ? pendientesArr[pendientesArr.length - 1]
        : null;

    let contactosListas = 0;
    let contactosTotal = 0;
    if (existsSync(dirAlcance)) {
        try {
            const archivos = readdirSync(dirAlcance).filter(
                (f) => f.startsWith("contactos-") && f.endsWith(".json"),
            );
            contactosListas = archivos.length;
            for (const f of archivos) {
                const datos = leerJsonSeguro<Record<string, unknown> | unknown[]>(
                    path.join(dirAlcance, f),
                    [],
                );
                if (Array.isArray(datos)) {
                    contactosTotal += datos.length;
                } else if (datos && typeof datos === "object") {
                    const items = (datos.contactos ?? datos.items ?? datos.destinatarios) as unknown;
                    if (Array.isArray(items)) contactosTotal += items.length;
                }
            }
        } catch {
            // Ignora errores de lectura de directorio opcional.
        }
    }

    return {
        pendientes,
        aprobadosSinEnviar,
        contactosListas,
        contactosTotal,
        ...(typeof ultimo?.destinatario === "string"
            ? { ultimoObjetivo: sanearLineaRegistro(ultimo.destinatario.slice(0, 80)) }
            : {}),
        ...(typeof ultimo?.estado === "string"
            ? { ultimoEstado: sanearLineaRegistro(ultimo.estado.slice(0, 40)) }
            : {}),
    };
}

function leerResumenProduccion(raiz: string): EstadoCanalEspecializadoRespuesta["produccion"] {
    const basePeticiones = path.join(os.homedir(), ".starseed", "peticiones");
    const encargoRaw = leerJsonSeguro<Record<string, unknown> | null>(
        path.join(basePeticiones, "encargo_activo.json"),
        null,
    );
    const encargoActivo =
        encargoRaw && typeof encargoRaw === "object" && Object.keys(encargoRaw).length > 0
            ? Object.fromEntries(
                  Object.entries(encargoRaw).map(([k, v]) => [
                      k,
                      typeof v === "string" ? sanearLineaRegistro(v.slice(0, 240)) : v,
                  ]),
              )
            : null;

    let ultimasPeticiones: string[] = [];
    const rutaLog = path.join(basePeticiones, "mensajes_recibidos.log");
    if (existsSync(rutaLog)) {
        try {
            ultimasPeticiones = readFileSync(rutaLog, "utf-8")
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .slice(-12)
                .map((l) => sanearLineaRegistro(l));
        } catch {
            ultimasPeticiones = [];
        }
    }

    return {
        encargoActivo,
        ultimasPeticiones,
        alcance: leerResumenAlcance(raiz),
    };
}

export async function obtenerEstadoCanalEspecializado(
    canal: IdCanalEspecializado,
): Promise<EstadoCanalEspecializadoRespuesta> {
    const raiz = raizDelProyecto();
    const perfil = perfilDeCanal(canal);
    const mapa = leerConfigCanales();
    const cfg = mapa[canal];

    const gwState = leerJsonSeguro<{
        gateway_state?: string;
        platforms?: { telegram?: { state?: string } };
    }>(path.join(os.homedir(), ".hermes", "gateway_state.json"), {});

    const rutaJsonl = archivoJsonlDeCanal(canal, cfg);
    const mensajes = leerMensajesJsonl(rutaJsonl, 60);
    const hermesSesion =
        typeof cfg?.hermes_sesion === "string" && cfg.hermes_sesion.trim().length > 0
            ? cfg.hermes_sesion.trim()
            : null;

    return {
        generadoEn: new Date().toISOString(),
        canal,
        perfil,
        vinculo: {
            hermesSesion,
            hermesTitulo: cfg?.hermes_titulo || perfil.sesionHermesTitulo,
            telegramBot: cfg?.telegram_bot || perfil.botTelegram,
            astrauraPuente: cfg?.astraura_puente || perfil.puenteAstraura,
            gatewayEstado: gwState.gateway_state || "desconocido",
            telegramGateway: gwState.platforms?.telegram?.state || "desconocido",
            sincronizado: Boolean(hermesSesion),
        },
        mensajes,
        ...(canal === "audiovisual"
            ? { produccion: leerResumenProduccion(raiz) }
            : canal === "contactos"
              ? {
                    produccion: {
                        encargoActivo: null,
                        ultimasPeticiones: [],
                        alcance: resumenAlcanceSinPersonas(leerResumenAlcance(raiz)),
                    },
                }
              : {}),
    };
}

export async function enviarMensajeCanalEspecializado(
    canal: IdCanalEspecializado,
    texto: string,
    origen = "metagenesis",
    respuestaA?: RespuestaArchivoCanal,
): Promise<{
    ok: boolean;
    id?: string;
    canal: IdCanalEspecializado;
    telegram_ok?: boolean;
    detalle?: string;
}> {
    const limpio = texto.trim().slice(0, 4000);
    if (!limpio) {
        return { ok: false, canal, detalle: "El mensaje está vacío." };
    }
    const origenSeguro = origen.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "metagenesis";
    const raiz = raizDelProyecto();
    const script = path.join(raiz, "scripts", "puente", "sincronizador_direccion.py");
    const env = {
        ...process.env,
        PATH: `${path.join(os.homedir(), ".local", "bin")}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
    };
    const args = [
        script,
        "publicar-canal",
        "--canal",
        canal,
        "--texto",
        limpio,
        "--de",
        "alex",
        "--origen",
        origenSeguro,
    ];
    if (respuestaA) {
        const respuestaJson = JSON.stringify({
            mensaje_id: respuestaA.mensaje_id,
            archivo: respuestaA.archivo,
            version: respuestaA.version,
            accion: respuestaA.accion,
        });
        args.push("--respuesta-a", respuestaJson);
    }
    const { stdout } = await ejecutarArchivo("python3", args, {
        cwd: raiz,
        env,
        timeout: 25_000,
        maxBuffer: 1_000_000,
    });
    const parsed = JSON.parse(stdout.trim()) as {
        ok?: boolean;
        id?: string;
        canal?: IdCanalEspecializado;
        telegram_ok?: boolean;
        detalle?: string;
    };
    return {
        ok: Boolean(parsed.ok),
        ...(parsed.id ? { id: parsed.id } : {}),
        canal: parsed.canal ?? canal,
        telegram_ok: parsed.telegram_ok,
        ...(parsed.detalle ? { detalle: sanearLineaRegistro(String(parsed.detalle)) } : {}),
    };
}
