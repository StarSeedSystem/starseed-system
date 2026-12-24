/**
 * GET /api/banco-llamadas · la orden en curso del banco de llamadas para la app de la Mac (ORD1114P ·
 * contrato ronda-automatica-llamadas §1.1 y §1.2).
 *
 * Python (`scripts/puente/banco_llamadas.py`) escribe `orden.json` y `calma.json` en
 * `~/.starseed/produccion/banco-llamadas/` (o `STARSEED_PRODUCCION_DIR`); esta ruta solo los LEE. Fuera
 * del servidor local de la Mac (web publicada, tableta, otra máquina) responde `{disponible:false}`.
 * En la app nativa, la guarda del servidor local exige además la cookie `starseed_pase` de su ventana.
 *
 * POST /api/banco-llamadas · dos tipos de cuerpo:
 *   - { v: 1, ... } → informe de la app (BAN1115D) → escribe `app.json` atómicamente.
 *   - { tipo: 'resultado-prueba', id, resultado: { ok: boolean, motivo: string, linea?: string } } → escribe `<id>.resultado.json` atómicamente (PRU1128A).
 *   - { tipo: 'resumen-fallos', resumen } → escribe `fallos-matriz.json` (LAB1220G: solo fallos de la matriz de pruebas,
 *     ids de 8 hex, sin nombres ni huellas; lo recoge `pruebas_malla.py matriz fallos` para MetaGenesis).
 *
 * Ambas requieren: macOS, misma máquina, origen propio, carpeta del banco existente, ventana con pase.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mandoHabilitado } from "@/lib/mando/guardian";
import { esPeticionDeEstaMaquina } from "@/lib/seguridad/misma-maquina";
import { sanearInforme } from "@/lib/banco-llamadas/informe";
import { leerOrdenPruebaControl, type OrdenPruebaControl } from "@/lib/banco-llamadas/actor";
import { leerOrdenMalla } from "@/lib/banco-llamadas/ordenes-malla";
import { esTipoDentro } from "@/lib/banco-llamadas/ordenes-dentro";
import { leerResumenFallos } from "@/lib/banco-llamadas/tandas-pruebas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** BAN1115O: solo en macOS (la app de la Mac es quien recibe órdenes); en otro sistema la ruta responde «no disponible». */
function enMac(): boolean {
    return process.platform === "darwin" || process.env.STARSEED_BANCO_SIN_SO === "1"; // la variable solo la usan las pruebas
}

/** BAN1115O: la carpeta la crea el director de pruebas, nunca la app: si no existe, no se sirve ni se escribe nada. */
async function carpetaDelBanco(): Promise<string | null> {
    const base = process.env.STARSEED_PRODUCCION_DIR || path.join(os.homedir(), ".starseed", "produccion");
    const dir = path.join(base, "banco-llamadas");
    try {
        return (await fs.stat(dir)).isDirectory() ? dir : null;
    } catch {
        return null;
    }
}

/** PRU1128A: valida el id de resultado-prueba (mismo patrón que leerOrdenPruebaControl: sin espacios ni '/', ≤64). */
function validarIdResultado(id: unknown): string | null {
    if (typeof id !== "string") return null;
    if (id.length === 0 || id.length > 64) return null;
    if (/\s/.test(id) || id.includes("/")) return null;
    return id;
}

/** PRU1128A: valida el resultado de prueba-control (ok boolean, motivo string ≤120). */
function validarResultadoPrueba(r: unknown): { ok: boolean; motivo: string; linea?: string } | null {
    if (!r || typeof r !== "object") return null;
    const o = r as Record<string, unknown>;
    if (typeof o.ok !== "boolean") return null;
    if (typeof o.motivo !== "string") return null;
    if (o.motivo.length > 120) return null;
    // PSP1224A: la línea entera (el registro de la app la corta a los 200 caracteres).
    if (o.linea !== undefined && (typeof o.linea !== "string" || o.linea.length > 2_000 || /[\u0000-\u001f]/.test(o.linea))) return null;
    return { ok: o.ok, motivo: o.motivo, ...(o.linea ? { linea: o.linea } : {}) };
}

/** BAN1115O: si la petición trae `Origin`, es el de la propia página (mismo host); una web ajena no escribe aquí. */
function origenPropio(req: Request): boolean {
    const o = req.headers.get("origin");
    if (!o) return true;
    try {
        return new URL(o).host === (req.headers.get("host") ?? new URL(req.url).host);
    } catch {
        return false;
    }
}

async function leerJson(ruta: string): Promise<unknown> {
    try {
        const t = await fs.readFile(ruta, "utf8");
        return t.length > 64_000 ? null : (JSON.parse(t) as unknown);
    } catch {
        return null;
    }
}

export async function GET(req: Request) {
    if (!mandoHabilitado(req) || !esPeticionDeEstaMaquina(req)) {
        return Response.json({ disponible: false }, { headers: { "cache-control": "no-store" } });
    }
    const dir = enMac() ? await carpetaDelBanco() : null;
    if (!dir) return Response.json({ disponible: false }, { headers: { "cache-control": "no-store" } });
    const [ordenRaw, calma, app] = await Promise.all([leerJson(path.join(dir, "orden.json")), leerJson(path.join(dir, "calma.json")), leerJson(path.join(dir, "app.json"))]);
    // BAP1127J: validar orden prueba-control si es de ese tipo
    let orden: unknown = ordenRaw;
    if (ordenRaw && typeof ordenRaw === "object") {
        const tipo = (ordenRaw as Record<string, unknown>).tipo;
        if (tipo === "prueba-control") {
            orden = leerOrdenPruebaControl(ordenRaw); // null si inválida, la orden validada si ok
        } else if (tipo === "prueba-mensaje" || tipo === "prueba-archivo" || tipo === "prueba-llamada" || tipo === "prueba-internet" || tipo === "prueba-estacion" || esTipoDentro(tipo)) {
            orden = leerOrdenMalla(ordenRaw); // BAN1130M: órdenes hermanas de la malla · LAB1220D: prueba-internet
        }
    }
    return Response.json({ disponible: true, orden, calma, app }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
    if (!mandoHabilitado(req) || !esPeticionDeEstaMaquina(req) || !enMac() || !origenPropio(req)) return Response.json({ ok: false }, { status: 404, headers: { "cache-control": "no-store" } });
    let cuerpo: unknown = null;
    try {
        const t = await req.text();
        cuerpo = t.length > 4_000 ? null : JSON.parse(t);
    } catch {
        cuerpo = null;
    }
    if (!cuerpo || typeof cuerpo !== "object") return Response.json({ ok: false }, { status: 400, headers: { "cache-control": "no-store" } });
    const o = cuerpo as Record<string, unknown>;
    // BAN1222F: una orden de la malla la ejecuta UNA sola página. El primero que la toma crea `<id>.tomada` (exclusivo);
    // los demás reciben ya-tomada. Había dos ejecutores en la Mac y el segundo, sin motor de relevo ni enlaces,
    // contestaba «relevo-apagado» o «carril-no-disponible» y pisaba (o adelantaba) el resultado bueno.
    if (o.tipo === "tomar-orden") {
        const id = validarIdResultado(o.id);
        const marco = o.marco === "top" || o.marco === "marco" ? o.marco : null;
        if (!id || !marco || Object.keys(o).some((k) => k !== "tipo" && k !== "id" && k !== "marco")) return Response.json({ ok: false }, { status: 400, headers: { "cache-control": "no-store" } });
        const dir = await carpetaDelBanco();
        if (!dir) return Response.json({ ok: false, motivo: "sin-carpeta" }, { status: 404, headers: { "cache-control": "no-store" } });
        try {
            await fs.writeFile(path.join(dir, `${id}.tomada`), JSON.stringify({ v: 1, t: Date.now(), marco }), { encoding: "utf8", flag: "wx" });
        } catch (e) {
            if ((e as { code?: unknown })?.code === "EEXIST") return Response.json({ ok: false, motivo: "ya-tomada" }, { headers: { "cache-control": "no-store" } });
            return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
        }
        return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    }
    // PRU1128A: tipo 'resultado-prueba'
    if (o.tipo === "resultado-prueba") {
        const id = validarIdResultado(o.id);
        const resultado = validarResultadoPrueba(o.resultado);
        if (!id || !resultado) return Response.json({ ok: false }, { status: 400, headers: { "cache-control": "no-store" } });
        const dir = await carpetaDelBanco();
        if (!dir) return Response.json({ ok: false, motivo: "sin-carpeta" }, { status: 404, headers: { "cache-control": "no-store" } });
        try {
            const tmp = path.join(dir, `${id}.resultado.json.tmp-${process.pid}`);
            await fs.writeFile(tmp, JSON.stringify({ v: 1, t: Date.now(), ...resultado }), "utf8");
            await fs.rename(tmp, path.join(dir, `${id}.resultado.json`));
        } catch {
            return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
        }
        return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    }
    // LAB1220G: resumen de fallos de la matriz de pruebas (validación estricta: nada que no sea un fallo recortado)
    if (o.tipo === "resumen-fallos") {
        const resumen = leerResumenFallos(o.resumen);
        if (!resumen || Object.keys(o).some((k) => k !== "tipo" && k !== "resumen")) return Response.json({ ok: false }, { status: 400, headers: { "cache-control": "no-store" } });
        const dir = await carpetaDelBanco();
        if (!dir) return Response.json({ ok: false, motivo: "sin-carpeta" }, { status: 404, headers: { "cache-control": "no-store" } });
        try {
            const tmp = path.join(dir, `fallos-matriz.json.tmp-${process.pid}`);
            await fs.writeFile(tmp, JSON.stringify(resumen), "utf8");
            await fs.rename(tmp, path.join(dir, "fallos-matriz.json"));
        } catch {
            return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
        }
        return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    }
    // Informe de la app (BAN1115D) - requiere v: 1
    const informe = sanearInforme(cuerpo, Date.now());
    if (!informe) return Response.json({ ok: false }, { status: 400, headers: { "cache-control": "no-store" } });
    const dir = await carpetaDelBanco();
    if (!dir) return Response.json({ ok: false, motivo: "sin-carpeta" }, { status: 404, headers: { "cache-control": "no-store" } });
    try {
        const tmp = path.join(dir, `app.json.tmp-${process.pid}`);
        await fs.writeFile(tmp, JSON.stringify(informe), "utf8");
        await fs.rename(tmp, path.join(dir, "app.json"));
    } catch {
        return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
    }
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
