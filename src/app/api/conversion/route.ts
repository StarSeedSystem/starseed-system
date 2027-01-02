/**
 * /api/conversion — convertir archivos con Filee en ESTA neurona (PDF y Office → md: antes markitdown).
 * ─────────────────────────────────────────────────────────────────────────────
 * GET  ?de=<formato o nombre>  → { filee: {instalado, version, donde}, destinos?: {nombre, ids, destinos, conMotor} }
 * POST multipart {archivo, a, calidad?} → el archivo convertido (binario), con
 *      `X-Conversion-Nombre`, `X-Conversion-Salidas` y `X-Conversion-Motor`; si falla, JSON {ok:false, motivo}.
 * Puerta: el guardián de Genesis (sin sesión solo la propia máquina; fuera de local, sesión de
 * MetaGenesis; 404 en un despliegue sin neurona). La conversión gasta la CPU de la neurona.
 * Los destinos «mejorar-…» (más resolución de una imagen) los hace Upscayl si está instalado.
 * Contrato: `architecture/conversion-archivos.md`. La lógica vive en `src/lib/conversion/`.
 */

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
<<<<<<< HEAD
import { convertirDocumentoAMarkdown, type ResultadoDocumento } from "@/lib/conocimiento/documento-a-texto";
import { convertirConFilee, destinosFilee, estadoFilee, MAX_BYTES_CONVERSION, nombreSeguro } from "@/lib/conversion/filee-servidor";
import { formatoDe, nombreDeSalida } from "@/lib/conversion/formatos";
=======
import { conMejoras, esMejora } from "@/lib/conversion/formatos";
import { estadoUpscayl, mejorarConUpscayl } from "@/lib/conversion/upscayl-servidor";
import { convertirConFilee, destinosFilee, estadoFilee, MAX_BYTES_CONVERSION } from "@/lib/conversion/filee-servidor";
>>>>>>> 4b388a850e (Ola 1022C · Carril de alta capacidad en la nube · REP-upscayl-upscaylb: Integrar upscayl/upscayl en StarSeed OS)

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Vercel Hobby admite 1–300 s: con 900 cada despliegue de producción fallaba en «Deploying outputs»
// (invalid_max_duration, desde el 2026-10-25). En la neurona (`next start`) este valor no limita nada.
export const maxDuration = 300;

const SIN_CACHE = { "Cache-Control": "no-store" };
const CON_MARKITDOWN = new Set(["pdf", "docx", "pptx", "xlsx", "xls"]);

/** markitdown sobre una copia en una carpeta temporal propia, que se borra siempre. */
async function conMarkitdown(bytes: Uint8Array, nombre: string): Promise<ResultadoDocumento> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "starseed-markitdown-"));
    try {
        const ruta = path.join(dir, nombreSeguro(nombre));
        await fs.writeFile(ruta, bytes);
        return await convertirDocumentoAMarkdown({ ruta, carpeta: dir });
    } finally {
        await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
}

export async function GET(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;
    const url = new URL(request.url);
    const est = await estadoFilee(url.searchParams.get("fresco") === "1");
    const filee = { instalado: est.instalado, version: est.version, donde: est.donde };
    const de = url.searchParams.get("de");
    if (!de) return Response.json({ filee }, { headers: SIN_CACHE });
    const destinos = conMejoras(est.instalado ? await destinosFilee(de) : null, de, Boolean(await estadoUpscayl()));
    return Response.json({ filee, destinos }, { headers: SIN_CACHE });
}

export async function POST(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;
    const largo = Number(request.headers.get("content-length") ?? 0);
    if (largo > MAX_BYTES_CONVERSION + 1024 * 1024) {
        return Response.json({ ok: false, motivo: "El archivo es demasiado grande para convertirlo aquí." }, { status: 413, headers: SIN_CACHE });
    }
    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        return Response.json({ ok: false, motivo: "Se esperaba un formulario con el archivo." }, { status: 400, headers: SIN_CACHE });
    }
    const archivo = form.get("archivo");
    const a = String(form.get("a") ?? "");
    const calidad = form.get("calidad");
    if (!(archivo instanceof Blob)) {
        return Response.json({ ok: false, motivo: "Falta el archivo." }, { status: 400, headers: SIN_CACHE });
    }
    const nombre = String(form.get("nombre") ?? (archivo as File).name ?? "archivo");
    const bytes = new Uint8Array(await archivo.arrayBuffer());
<<<<<<< HEAD
    const doc = formatoDe(a) === "md" && CON_MARKITDOWN.has(formatoDe(nombre)) ? await conMarkitdown(bytes, nombre) : null;
    if (doc?.ok) {
        const salida = encodeURIComponent(nombreDeSalida(nombre, "md"));
        return new Response(doc.markdown, {
            headers: {
                ...SIN_CACHE,
                "Content-Type": "text/markdown; charset=utf-8",
                "Content-Disposition": `attachment; filename*=UTF-8''${salida}`,
                "X-Conversion-Nombre": salida,
                "X-Conversion-Salidas": "1",
                "X-Conversion-Motor": "markitdown",
            },
        });
    }
    // Si markitdown no pudo (o no es un documento), Filee sigue como siempre.
    const r = await convertirConFilee({ bytes, nombre, a, calidad: calidad === null ? null : Number(calidad) });
=======
    const mejora = esMejora(a);
    const r = mejora
        ? await mejorarConUpscayl({ bytes, nombre, a })
        : await convertirConFilee({ bytes, nombre, a, calidad: calidad === null ? null : Number(calidad) });
>>>>>>> 4b388a850e (Ola 1022C · Carril de alta capacidad en la nube · REP-upscayl-upscaylb: Integrar upscayl/upscayl en StarSeed OS)
    if (!r.ok || !r.bytes) {
        // Sin Filee, el motivo útil es el de markitdown (qué falta o qué le pasa al documento).
        const motivo = (r.status === 503 ? doc?.motivo : null) ?? r.motivo ?? "No se pudo convertir.";
        return Response.json({ ok: false, motivo }, { status: r.status ?? 500, headers: SIN_CACHE });
    }
    const motor = mejora ? "upscayl" : `filee ${(await estadoFilee()).version ?? ""}`.trim();
    const nombreSalida = r.nombre ?? "convertido";
    // Blob en vez del Uint8Array: BodyInit no acepta un Uint8Array sobre ArrayBufferLike.
    return new Response(new Blob([r.bytes as Uint8Array<ArrayBuffer>]), {
        status: 200,
        headers: {
            ...SIN_CACHE,
            "Content-Type": r.tipo ?? "application/octet-stream",
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombreSalida)}`,
            "X-Conversion-Nombre": encodeURIComponent(nombreSalida),
            "X-Conversion-Salidas": String(r.salidas ?? 1),
            "X-Conversion-Motor": motor,
            "X-Conversion-Ms": String(r.ms ?? 0),
        },
    });
}
