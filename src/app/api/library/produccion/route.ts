// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal privada) — lectura real multicapa
// ---------------------------------------------------------------------------
// Lista carpetas reales y sirve archivos desde Maggabox / Google Drive montado /
// manifiesto local sin depender de localhost:8765.
// ════════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from "next/server";
import {
    esRutaSeguraCapa,
    leerArchivoCapaReal,
    leerRawArchivoCapaReal,
    listarCarpetaCapaReal,
    raizNotasMetaGenesis,
} from "@/lib/library/produccion-capa-servidor";
import { exigirDuenoCapaProduccion } from "@/lib/library/puerta-capa-produccion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<Response> {
    const bloqueo = await exigirDuenoCapaProduccion(request);
    if (bloqueo) return bloqueo;

    const { searchParams } = new URL(request.url);
    const accion = searchParams.get("accion") || "carpeta";
    const ruta = searchParams.get("ruta") || "";

    if (!esRutaSeguraCapa(ruta)) {
        return NextResponse.json(
            { error: "Ruta no válida" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
        );
    }

    const raizNotas = raizNotasMetaGenesis();

    try {
        if (accion === "raw") {
            const raw = await leerRawArchivoCapaReal(ruta, { raizNotas });
            if (!raw) {
                return NextResponse.json(
                    { error: "Archivo no encontrado" },
                    { status: 404, headers: { "Cache-Control": "no-store" } },
                );
            }
            return new Response(new Uint8Array(raw.buffer), {
                headers: {
                    "Content-Type": raw.mime,
                    "Content-Disposition": raw.mime === "application/pdf" ? "inline" : `inline; filename="${encodeURIComponent(raw.nombre)}"`,
                    "Cache-Control": "no-store",
                },
            });
        }

        if (accion === "archivo") {
            const archivo = await leerArchivoCapaReal(ruta, { raizNotas });
            return NextResponse.json(archivo, {
                headers: { "Cache-Control": "no-store" },
            });
        }

        if (accion === "indice") {
            const raiz = await listarCarpetaCapaReal("", { raizNotas });
            const casos = raiz.items
                .filter((i) => i.tipo === "folder")
                .map((i) => ({
                    id: i.ruta,
                    nombre: i.nombre,
                    categoria: i.ruta,
                    etapas: [],
                    estado: "en-trabajo",
                    fase: 1,
                    hay: true,
                    falta: [],
                    historial: [],
                    driveLink: i.driveLink,
                }));
            return NextResponse.json(
                {
                    casos,
                    capa: ["produccion-starseed"],
                    actualizado: raiz.actualizado,
                    metadatos: raiz.metadatos,
                },
                { headers: { "Cache-Control": "no-store" } },
            );
        }

        const contenido = await listarCarpetaCapaReal(ruta, { raizNotas });
        return NextResponse.json(contenido, {
            headers: { "Cache-Control": "no-store" },
        });
    } catch (error) {
        const msg = error instanceof Error ? error.message : "Error interno";
        const status = msg.includes("no encontrado") ? 404 : 500;
        return NextResponse.json(
            { error: msg },
            { status, headers: { "Cache-Control": "no-store" } },
        );
    }
}
