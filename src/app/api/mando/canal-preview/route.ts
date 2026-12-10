/**
 * GET /api/mando/canal-preview — Previews externos e internos seguros
 * A) ?url=https://... → valida, cache 10 min (máx 100), descarga ≤256 KB (4 s), parsea OG, JSON no-store
 * B) ?archivo=<ruta> → valida, busca en capas privadas, verifica path.resolve, devuelve con mime seguro
 */
import { existsSync, readdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";

import { guardianMando } from "@/lib/mando/guardian";
import { esUrlExternaSegura, extraerMetadatosOpenGraph, mimeSeguroPorExtension, resolverRutaSeguraCapa } from "@/lib/mando/preview-enlaces-canal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface EntradaCache {
    datos: { url: string; dominio: string; titulo: string; descripcion: string; faviconUrl: string; imagenUrl: string };
    expira: number;
}

const CACHE: Map<string, EntradaCache> = new Map();
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 100;
const MAX_HTML_BYTES = 256 * 1024;
const FETCH_TIMEOUT_MS = 4_000;

function limpiarCache(): void {
    const ahora = Date.now();
    for (const [k, v] of CACHE) if (v.expira <= ahora) CACHE.delete(k);
    while (CACHE.size > CACHE_MAX) {
        const primera = CACHE.keys().next().value;
        if (primera === undefined) break;
        CACHE.delete(primera);
    }
}

async function descargarHtml(url: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetch(url, {
            redirect: "manual",
            signal: controller.signal,
            headers: { "User-Agent": "StarSeed-CanalPreview/1.0" },
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.length;
            if (total > MAX_HTML_BYTES) throw new Error("Tamaño excedido");
            chunks.push(value);
        }
        return new TextDecoder().decode(Buffer.concat(chunks));
    } finally {
        clearTimeout(timeout);
    }
}

function getCacheKey(url: string): string {
    return url;
}

async function handleUrlMode(url: string): Promise<Response> {
    if (!esUrlExternaSegura(url)) {
        return Response.json({ error: "URL no permitida" }, { status: 400 });
    }
    limpiarCache();
    const clave = getCacheKey(url);
    const cached = CACHE.get(clave);
    if (cached && cached.expira > Date.now()) {
        return Response.json(cached.datos, { headers: { "Cache-Control": "no-store" } });
    }
    const html = await descargarHtml(url);
    const baseUrl = new URL(url).origin;
    const datos = extraerMetadatosOpenGraph(html, baseUrl);
    CACHE.set(clave, { datos, expira: Date.now() + CACHE_TTL_MS });
    return Response.json(datos, { headers: { "Cache-Control": "no-store" } });
}

function raicesPermitidas(): string[] {
    const home = homedir();
    const lista = [
        path.join(home, "StarSeed-almacen", "capas_privadas", "maggasukha", "produccion-starseed"),
        path.join(home, ".starseed", "produccion", "taller"),
        path.join(process.env.STARSEED_ROOT ?? process.cwd(), "starseed_memory_root", "produccion", "produccion-starseed"),
    ];
    const cloud = path.join(home, "Library", "CloudStorage");
    if (existsSync(cloud)) {
        try {
            for (const d of readdirSync(cloud)) {
                if (!d.startsWith("GoogleDrive-")) continue;
                for (const sub of ["My Drive", "Mi unidad"]) {
                    const p = path.join(cloud, d, sub, "Pláticas y videos", "Producción StarSeed");
                    if (existsSync(p)) lista.push(p);
                }
            }
        } catch {
            // Ignora carpetas sin acceso
        }
    }
    return lista;
}

async function handleArchivoMode(rel: string): Promise<Response> {
    if (!resolverRutaSeguraCapa(rel)) {
        return Response.json({ error: "Ruta no permitida" }, { status: 400 });
    }
    if (!mimeSeguroPorExtension(rel)) {
        return Response.json({ error: "Extensión no segura" }, { status: 400 });
    }
    for (const raiz of raicesPermitidas()) {
        const absoluta = path.resolve(raiz, rel);
        if (!absoluta.startsWith(path.resolve(raiz))) continue;
        try {
            await stat(absoluta);
            const contenido = await readFile(absoluta);
            const ext = path.extname(rel).toLowerCase();
            const mime = ext === ".txt" ? "text/plain"
                : ext === ".md" ? "text/markdown"
                : ext === ".json" ? "application/json"
                : ext === ".png" ? "image/png"
                : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
                : ext === ".gif" ? "image/gif"
                : ext === ".webp" ? "image/webp"
                : ext === ".svg" ? "image/svg+xml"
                : "application/octet-stream";
            return new Response(contenido, { headers: { "Content-Type": mime, "Cache-Control": "no-store" } });
        } catch {
            continue;
        }
    }
    return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const { searchParams } = new URL(peticion.url);
    const url = searchParams.get("url");
    const archivo = searchParams.get("archivo");
    if (url) return handleUrlMode(url);
    if (archivo) return handleArchivoMode(archivo);
    return Response.json({ error: "Falta parámetro «url» o «archivo»" }, { status: 400 });
}
