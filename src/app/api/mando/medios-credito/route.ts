import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import { leerCreditosPago } from "@/lib/mando/creditos-pago";
import { leerProgreso } from "@/lib/mando/lector-local";
import { resumirMediosCredito, type MediosCredito } from "@/lib/mando/medios-credito";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAIZ = process.cwd();
const CLOUDROOM_HILOS = path.join(os.homedir(), ".starseed", "cloudroom-hilos.json");

async function leerRegistroCloudroom(): Promise<Record<string, unknown>> {
    try {
        const crudo = await readFile(CLOUDROOM_HILOS, "utf8");
        const datos = JSON.parse(crudo) as unknown;
        if (Array.isArray(datos)) {
            const registro: Record<string, unknown> = {};
            for (const h of datos) {
                if (h && typeof h === "object" && typeof (h as Record<string, unknown>).hilo === "string") {
                    registro[(h as Record<string, unknown>).hilo as string] = h;
                }
            }
            return registro;
        }
        if (datos && typeof datos === "object" && Array.isArray((datos as { hilos?: unknown }).hilos)) {
            const registro: Record<string, unknown> = {};
            for (const h of (datos as { hilos: unknown[] }).hilos) {
                if (h && typeof h === "object" && typeof (h as Record<string, unknown>).hilo === "string") {
                    registro[(h as Record<string, unknown>).hilo as string] = h;
                }
            }
            return registro;
        }
        return {};
    } catch {
        return {};
    }
}

export async function GET(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    try {
        const [creditosPago, progreso, registroCloudroom] = await Promise.all([
            leerCreditosPago().catch(() => null),
            leerProgreso().catch(() => ({})),
            leerRegistroCloudroom(),
        ]);

        const medidores = creditosPago?.medidores ?? {};
        const ahora = Date.now();

        const resumen: MediosCredito = resumirMediosCredito({
            medidores,
            registro: registroCloudroom,
            progreso,
            ahora,
        });

        return Response.json(resumen, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err);
        return Response.json(
            { medios: [], cloudroom: null, error: `No se pudo generar el resumen: ${mensaje}` },
            { status: 500, headers: { "Cache-Control": "no-store" } },
        );
    }
}