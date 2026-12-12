/**
 * GET/POST /api/mando/latido (Ola 298 · LT2 · 2026-09-08)
 * ─────────────────────────────────────────────────────────────────────────────
 * GET  → { ok, hora, build, direccion }: el latido mínimo de Genesis. No lee chats ni
 *        medidores: responde siempre al instante con la hora, el build y quién dirige
 *        (desde caché de 30 s). Es la sonda del túnel y de la autocuración de la página.
 * POST → { accion: "revivir", cola, trabajadores? }  — relanza una cola huérfana
 *        (rechaza si está viva: dos orquestadores se pisarían).
 *        { accion: "autocuracion", activa } — enciende/apaga el interruptor
 *        (por defecto APAGADA: se enciende a propósito).
 *        { accion: "barrido" } — revive hasta 2 huérfanas por pasada, si el
 *        interruptor está encendido.
 *
 * ⚠️ Nada de esto arranca solo desde el módulo: quien dispara el barrido es la
 * interfaz de Genesis (LT3) o una tarea programada; esta ruta solo responde a
 * quien la llama. Seguridad: puerta única `guardianMando` — 404 fuera de
 * local/STARSEED_MANDO; sesión solo en producción no local; nunca devuelve
 * claves ni rutas absolutas del disco.
 */

import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import { barridoAutocuracion, guardarAutocuracion, revivir } from "@/lib/mando/latido-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_ALMACEN = { "Cache-Control": "no-store" };
const VIGENCIA_DIRECCION_MS = 30_000;

/**
 * (2026-12-12, medido) Con la Mac cargada esta ruta llegó a tardar 31 s y devolver 17 KB, y la
 * página de otros aparatos decía «la Mac está apagada o sin túnel» con la Mac viva. Ahora el GET
 * es de tiempo constante: solo hora, build y quién dirige, sin leer chats ni medidores. La
 * dirección se recuerda 30 s; con la sonda del túnel y la autocuración basta el código de estado.
 */
let direccionGuardada: { at: number; valor: string } = { at: 0, valor: "claude" };

/** Quién dirige, desde caché: `STARSEED_DIRECCION_MOTOR` manda; luego el archivo; «claude». */
function quienDirige(ahora: number): string {
    if (ahora - direccionGuardada.at < VIGENCIA_DIRECCION_MS) return direccionGuardada.valor;
    let valor = process.env.STARSEED_DIRECCION_MOTOR?.trim() ?? "";
    if (!valor) {
        try {
            const crudo = readFileSync(path.join(os.homedir(), ".starseed", "direccion-motor.json"), "utf8");
            const guardado = JSON.parse(crudo) as { motor?: unknown };
            if (typeof guardado.motor === "string") valor = guardado.motor.trim();
        } catch {
            // Sin archivo se mantiene la dirección de siempre.
        }
    }
    // Solo un nombre corto («hermes», «claude»…): nada de rutas ni contenido raro del archivo.
    const limpio = valor.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
    direccionGuardada = { at: ahora, valor: limpio || "claude" };
    return direccionGuardada.valor;
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const ahora = Date.now();
    return Response.json(
        {
            ok: true,
            hora: new Date(ahora).toISOString(),
            build: process.env.NEXT_PUBLIC_BUILD ?? null,
            direccion: quienDirige(ahora),
        },
        { headers: SIN_ALMACEN },
    );
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    let cuerpo: Record<string, unknown>;
    try {
        const crudo = (await peticion.json()) as unknown;
        cuerpo = typeof crudo === "object" && crudo !== null ? (crudo as Record<string, unknown>) : {};
    } catch {
        return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
    }
    const accion = typeof cuerpo.accion === "string" ? cuerpo.accion : "";

    if (accion === "revivir") {
        const cola = typeof cuerpo.cola === "string" ? cuerpo.cola.trim().toLowerCase() : "";
        if (cola === "") return Response.json({ error: "Falta la cola a revivir." }, { status: 400 });
        // Trabajadores opcional: sin valor usa el que decida `revivir` (2); el
        // orquestador techa el real en 1–8, aquí solo se rechazan burradas.
        const trabajadores = typeof cuerpo.trabajadores === "number" && Number.isFinite(cuerpo.trabajadores)
            ? Math.min(8, Math.max(1, Math.round(cuerpo.trabajadores)))
            : undefined;
        const r = await revivir(cola, trabajadores);
        return Response.json(r, { status: r.ok ? 200 : 409, headers: SIN_ALMACEN });
    }

    if (accion === "autocuracion") {
        if (typeof cuerpo.activa !== "boolean") {
            return Response.json({ error: "«activa» debe ser true o false." }, { status: 400 });
        }
        const estado = await guardarAutocuracion(cuerpo.activa);
        return Response.json({ ok: true, autocuracion: estado }, { headers: SIN_ALMACEN });
    }

    if (accion === "barrido") {
        const r = await barridoAutocuracion();
        return Response.json(r, { status: r.ok ? 200 : 500, headers: SIN_ALMACEN });
    }

    return Response.json({ error: "Acción desconocida." }, { status: 400 });
}
