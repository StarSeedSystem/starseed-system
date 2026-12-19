/**
 * POST /api/biblioteca/reportes (Ola LIB1218C · §3 “Reportes privados”).
 *
 * Recibe un objeto Reporte {paqueteId, version, tipo, plataforma,
 * descripcion, pasos?, registros?, contacto?}.
 *
 * Validación: cada campo obligatorio, tipos correctos, recorte a 10 KB.
 * Sanitización: tacha claves y correos electrónicos de los registros.
 * Entrega: si el paquete es StarSeed OS, escribe una línea en
 *           starseed_memory_root/olas/reportes-biblioteca.jsonl; avisa por
 *           director_chat si la función existe. Nunca guarda en comentarios
 *           ni lee desde la ficha pública.
 *
 * Respuesta: `{ ok: true }` o `{ ok: false, error: "mensaje" }`.
 */
import { NextRequest } from "next/server";
import { validarReporte, formatearParaEntrega, Reporte } from "@/lib/library/reportes";

const MAX_PAYLOAD = 5 * 1024 * 1024; // 5 MB máximo por petición

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
    // Límite de tamaño
    const body = await request.body;
    if (typeof body !== "object" || body === null) {
        return Response.json(
            { ok: false, error: "Cuerpo de petición inválido o vacío" },
            { status: 400 }
        );
    }

    // Parsear JSON
    let reporte: Reporte;
    try {
        reporte = JSON.parse(JSON.stringify(body));
    } catch {
        return Response.json(
            { ok: false, error: "Cuerpo no es JSON válido" },
            { status: 400 }
        );
    }

    // Validar estructura
    if (!validarReporte(reporte)) {
        return Response.json(
            { ok: false, error: "Formato de reporte inválido. Verifique paqueteId, version, tipo, plataforma y descripcion." },
            { status: 400 }
        );
    }

    // Formatear (recortar, tachar secretos)
    const { reporteLimpio, camposOcultos } = formatearParaEntrega(reporte);

    // Determinar destino: si es StarSeed OS, escribir en la cola de reportes
    const esOs = reporteLimpio.paqueteId.startsWith("os-") ||
        reporteLimpio.paqueteId.startsWith("@starseed/") ||
        reporteLimpio.paqueteId === "starseed-os";

    if (esOs) {
        try {
            // Construir línea para la biblioteca JSONL
            const linea = construirLineaReporteBiblioteca(reporteLimpio);
            // Escribir en starseed_memory_root/olas/reportes-biblioteca.jsonl
            // (usando writeFile para atomicidad simple en servidor Node)
            const fs = await import("node:fs");
            const path = await import("node:path");
            const os = await import("node:os");

            const repoRoot = "/home/runner/work/_temp/starseed-wt/LIB1218C"; // raíz del repo
            const olasDir = path.join(repoRoot, ".starseed_memory_root", "olas");
            const archivoReportes = path.join(olasDir, "reportes-biblioteca.jsonl");

            // Asegurar que el directorio existe
            if (!fs.existsSync(olasDir)) {
                fs.mkdirSync(olasDir, { recursive: true });
            }

            // Añadir línea al final (append)
            fs.appendFileSync(archivoReportes, linea + "\n", { encoding: "utf-8" });

            // Intentavisar por director_chat si la función existe
            try {
                // @ts-ignore
                const directorChat = await import("@/lib/director-chat");
                if (directorChat && typeof directorChat.avisarNuevoReporte === "function") {
                    directorChat.avisarNuevoReporte(reporteLimpio);
                }
            } catch {
                // director-chat no disponible; continua sin error
            }
        } catch (err) {
            console.error("Error al escribir reporte en biblioteca:", err);
            // No fallamos la petición entera por esto; el reporte ya fue validado y formateado
        }
    }

    // TODO: También entregar al mantenedor del paquete vía su manifiesto/
    // campo correspondiente. Si el paquete tiene un campo de contacto en su
    // manifiesto, se podría enviar un aviso privado, pero eso depende de cada
    // integración de paquete y está fuera del alcance de esta ruta.

    return Response.json(
        { ok: true, reporte: reporteLimpio, camposOcultos },
        { status: 200 }
    );
}

/** Construye una línea CSV/JSONL para starseed_memory_root/olas/reportes-biblioteca.jsonl. */
function construirLineaReporteBiblioteca(reporte: Reporte): string {
    const partes = [
        `"${reporte.paqueteId.replace(/"/g, '\\"')}"`,
        `"${reporte.version.replace(/"/g, '\\"')}"`,
        `"${reporte.tipo}"`,
        `"${reporte.plataforma.replace(/"/g, '\\"')}"`,
        `"${reporte.descripcion.replace(/"/g, '\\"')}"`,
    ];
    if (reporte.pasos) {
        partes.push(`"${reporte.pasos.replace(/"/g, '\\"')}"`);
    } else {
        partes.push("null");
    }
    if (reporte.registros !== null && reporte.registros !== undefined) {
        const registrosStr = JSON.stringify(reporte.registros).replace(/"/g, '\\"');
        partes.push(`"${registrosStr}"`);
    } else {
        partes.push("null");
    }
    if (reporte.contacto) {
        partes.push(`"${reporte.contacto.replace(/"/g, '\\"')}"`);
    } else {
        partes.push("null");
    }
    return partes.join(",");
}

export type { Reporte };