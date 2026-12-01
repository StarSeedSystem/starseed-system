/**
 * /api/mando/higgsfield (HGF1129J)
 * ─────────────────────────────────────────────────────────────────────────────
 * Panel de Higgsfield en Genesis: saldo y créditos del mes (barra con aviso al 80 %),
 * gasto por proyecto, propuestas pendientes con proyecto, pieza, modelo, cotización
 * y fotograma de Blender, botones Aprobar/Rechazar (la aprobación la hace Maggasukha
 * en persona: queda su nombre y la hora; ningún agente pulsa), etapa del paquete por
 * proyecto y modelos sugeridos.
 * Datos de los ficheros de ~/.starseed/produccion/higgsfield a través de la ruta
 * del puente que ya usan otros paneles. Nunca claves ni rutas del disco.
 */

import { guardianMando } from "@/lib/mando/guardian";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HIGGSFIELD_DIR = join(os.homedir(), ".starseed", "produccion", "higgsfield");

function leerJsonSeguro<T>(ruta: string, defecto: T): T {
    try {
        if (!existsSync(ruta)) return defecto;
        return JSON.parse(readFileSync(ruta, "utf-8")) as T;
    } catch {
        return defecto;
    }
}

type GastoMes = Record<string, number>; // proyecto -> créditos gastados este mes
type Propuesta = {
    id: string;
    proyecto: string;
    pieza: string;
    modelo: string;
    creditos_estimados: number;
    comando: string;
    prompt?: string;
    fotograma_blender?: string;
    etapa_paquete?: string;
    creado: string;
};
type ProyectoHiggsfield = {
    project_id: string;
    nombre: string;
    color: string;
    emoji: string;
    descripcion: string;
    carpetas: string[];
    estado: string;
};
type CuentaHiggsfield = {
    workspace?: string;
    plan?: string;
    creditos_mes?: number;
    creditos?: number;
    saldo?: number;
    credit?: number;
    balance?: number;
};
type CatalogoModelo = {
    id: string;
    nombre: string;
    categoria: string;
    calidad: number;
    costo_por_segundo_1080p_audio?: number;
    costo_por_segundo_1080p?: number;
    costo_por_segundo_720p?: number;
    costo_por_segundo_768p?: number;
    resoluciones: string[];
    soporta_audio: boolean;
    duracion_max_s: number;
    start_end_frame: boolean;
};
type Catalogo = {
    modelos: {
        video: CatalogoModelo[];
        imagen: any[];
        audio: any[];
        "3d": any[];
    };
    costos_estimar?: Record<string, { modelo: string; costo: number; costo_por_segundo: number }>;
    novedades?: any[];
};
type SugerenciaModelo = {
    proyecto: string;
    escena: string;
    modelo_actual: string;
    modelo_sugerido: string;
    ahorro_creditos: number;
    razon: string;
    duracion_s: number;
    audio: boolean;
    start_frame: boolean;
    end_frame: boolean;
    resolucion: string;
};

export async function GET(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    const [cuenta, proyectosRaw, propuestasRaw, catalogoRaw, presupuestosRaw, gastoRaw, aprobacionesRaw] = await Promise.all([
        leerJsonSeguro<CuentaHiggsfield>(join(HIGGSFIELD_DIR, "cuenta.json"), {}),
        leerJsonSeguro<Record<string, ProyectoHiggsfield>>(join(HIGGSFIELD_DIR, "proyectos.json"), {}),
        leerJsonSeguro<{ propuestas: Propuesta[] }>(join(HIGGSFIELD_DIR, "propuestas.json"), { propuestas: [] }),
        leerJsonSeguro<Catalogo>(join(HIGGSFIELD_DIR, "catalogo.json"), { modelos: { video: [], imagen: [], audio: [], "3d": [] } }),
        leerJsonSeguro<any>(join(HIGGSFIELD_DIR, "presupuestos.json"), {}),
        leerJsonSeguro<any[]>(join(HIGGSFIELD_DIR, "gasto.jsonl"), []),
        leerJsonSeguro<Record<string, any>>(join(HIGGSFIELD_DIR, "aprobaciones.json"), {}),
    ]);

    const propuestas = propuestasRaw.propuestas || [];

    // Filtrar solo propuestas pendientes (sin aprobación)
    const propuestasPendientes = propuestas.filter((p) => {
        const apr = aprobacionesRaw[p.id];
        return !apr || apr.estado !== "aprobada";
    });

    // Gasto por proyecto este mes (desde gasto.jsonl)
    const ahora = new Date();
    const mesActual = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}`;
    const gastoPorProyecto: GastoMes = {};
    for (const g of gastoRaw) {
        if (g.cuando?.startsWith(mesActual) && typeof g.creditos === "number") {
            gastoPorProyecto[g.proyecto] = (gastoPorProyecto[g.proyecto] || 0) + g.creditos;
        }
    }

    // Créditos del mes: de la cuenta (creditos_mes = 1000 por defecto)
    const creditosMes = typeof cuenta.creditos_mes === "number" ? cuenta.creditos_mes : 1000;
    const creditosUsadosMes = Object.values(gastoPorProyecto).reduce((a, b) => a + b, 0);
    const porcentajeMes = creditosMes > 0 ? (creditosUsadosMes / creditosMes) * 100 : 0;
    const avisoMes = porcentajeMes >= 80;

    // Presupuesto por proyecto (de presupuestos.json)
    const presupuestoPorProyecto: Record<string, number> = {};
    const proyectosPresupuesto = presupuestosRaw.proyectos || presupuestosRaw;
    for (const [key, val] of Object.entries(proyectosPresupuesto)) {
        if (val && typeof val === "object" && "creditos" in val) {
            presupuestoPorProyecto[key] = (val as any).creditos;
        } else if (typeof val === "number") {
            presupuestoPorProyecto[key] = val;
        }
    }

    // Modelos sugeridos (desde catalogo.costos_estimar y novedades)
    const modelosSugeridos = catalogoRaw.costos_estimar || {};

    // Etapas del paquete por proyecto (desde propuestas y proyectos)
    const etapasPorProyecto: Record<string, string> = {};
    for (const p of propuestas) {
        if (p.etapa_paquete) {
            etapasPorProyecto[p.proyecto] = p.etapa_paquete;
        }
    }
    // También del estado del proyecto
    for (const [, proj] of Object.entries(proyectosRaw)) {
        if (!etapasPorProyecto[proj.nombre] && proj.estado) {
            etapasPorProyecto[proj.nombre] = proj.estado;
        }
    }

    // Preparar respuesta (sin rutas ni claves)
    return Response.json(
        {
            cuenta: {
                plan: cuenta.plan || "desconocido",
                creditos_mes: creditosMes,
                creditos_usados_mes: creditosUsadosMes,
                porcentaje_mes: Math.round(porcentajeMes * 10) / 10,
                aviso_mes: avisoMes,
            },
            gasto_por_proyecto: gastoPorProyecto,
            presupuesto_por_proyecto: presupuestoPorProyecto,
            propuestas_pendientes: propuestasPendientes.map((p) => ({
                id: p.id,
                proyecto: p.proyecto,
                pieza: p.pieza,
                modelo: p.modelo,
                creditos_estimados: p.creditos_estimados,
                fotograma_blender: p.fotograma_blender || null,
                etapa_paquete: p.etapa_paquete || null,
                creado: p.creado,
            })),
            etapas_por_proyecto: etapasPorProyecto,
            modelos_sugeridos: Object.entries(modelosSugeridos).map(([clave, val]) => ({
                clave,
                modelo: val.modelo,
                costo: val.costo,
                costo_por_segundo: val.costo_por_segundo,
            })),
            catalogo_modelos: catalogoRaw.modelos.video.map((m) => ({
                id: m.id,
                nombre: m.nombre,
                calidad: m.calidad,
                resoluciones: m.resoluciones,
                soporta_audio: m.soporta_audio,
                duracion_max_s: m.duracion_max_s,
                start_end_frame: m.start_end_frame,
            })),
            proyectos: Object.entries(proyectosRaw).map(([, p]) => ({
                project_id: p.project_id,
                nombre: p.nombre,
                color: p.color,
                emoji: p.emoji,
                descripcion: p.descripcion,
                carpetas: p.carpetas,
                estado: p.estado,
            })),
            actualizadoEn: new Date().toISOString(),
        },
        { headers: { "Cache-Control": "no-store" } },
    );
}

export async function POST(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    let cuerpo: Record<string, unknown>;
    try {
        const crudo = (await req.json()) as unknown;
        if (typeof crudo !== "object" || crudo === null) throw new Error("no-objeto");
        cuerpo = crudo as Record<string, unknown>;
    } catch {
        return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
    }

    const accion = typeof cuerpo.accion === "string" ? cuerpo.accion : "";
    const id = typeof cuerpo.id === "string" ? cuerpo.id.trim() : "";
    const motivo = typeof cuerpo.motivo === "string" ? cuerpo.motivo.trim() : "";

    if (!id || !["aprobar", "rechazar"].includes(accion)) {
        return Response.json({ error: "Acción o identificador no válidos" }, { status: 400 });
    }

    const ahora = new Date().toISOString();
    const aprobacionesPath = join(HIGGSFIELD_DIR, "aprobaciones.json");
    const propuestasPath = join(HIGGSFIELD_DIR, "propuestas.json");

    // Leer propuestas para encontrar la propuesta
    const propuestasData = leerJsonSeguro<{ propuestas: Propuesta[] }>(propuestasPath, { propuestas: [] });
    const propuesta = propuestasData.propuestas?.find((p) => p.id === id);
    if (!propuesta) {
        return Response.json({ error: "Propuesta no encontrada" }, { status: 404 });
    }

    // Leer aprobaciones actuales
    const aprobaciones = leerJsonSeguro<Record<string, any>>(aprobacionesPath, {});

    if (accion === "aprobar") {
        // Crear aprobación con sha256 del comando, quién (Maggasukha) y cuándo
        const { hash_comando } = await import("@/lib/mando/higgsfield-utils");
        const sha256 = hash_comando(propuesta.comando);
        const aprobacion = {
            id,
            proyecto: propuesta.proyecto,
            estado: "aprobada",
            sha256,
            por: "Maggasukha",
            cuando: ahora,
            motivo,
        };
        aprobaciones[id] = aprobacion;

        try {
            const { writeFileSync, mkdirSync } = await import("node:fs");
            mkdirSync(HIGGSFIELD_DIR, { recursive: true });
            writeFileSync(aprobacionesPath, JSON.stringify(aprobaciones, null, 2), "utf-8");
        } catch {
            return Response.json({ error: "No se pudo guardar la aprobación" }, { status: 500 });
        }

        return Response.json({ ok: true, aprobacion }, { headers: { "Cache-Control": "no-store" } });
    }

    if (accion === "rechazar") {
        const { hash_comando } = await import("@/lib/mando/higgsfield-utils");
        const sha256 = hash_comando(propuesta.comando);
        const aprobacion = {
            id,
            proyecto: propuesta.proyecto,
            estado: "rechazada",
            sha256,
            por: "Maggasukha",
            cuando: ahora,
            motivo,
        };
        aprobaciones[id] = aprobacion;

        try {
            const { writeFileSync, mkdirSync } = await import("node:fs");
            mkdirSync(HIGGSFIELD_DIR, { recursive: true });
            writeFileSync(aprobacionesPath, JSON.stringify(aprobaciones, null, 2), "utf-8");
        } catch {
            return Response.json({ error: "No se pudo guardar el rechazo" }, { status: 500 });
        }

        return Response.json({ ok: true, aprobacion }, { headers: { "Cache-Control": "no-store" } });
    }

    return Response.json({ error: "Acción desconocida" }, { status: 400 });
}