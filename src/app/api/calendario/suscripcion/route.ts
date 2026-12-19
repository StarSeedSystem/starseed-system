/**
 * GET /api/calendario/suscripcion?url=
 * Proxy seguro para.fetch de calendarios .ics externos.
 * - Acepta solo https:// o webcal:// (convertido a https)
 * - Rechaza direcciones privadas/locales (RFC 1918, loopback, link-local)
 * - Límite: 2 MB, timeout 10 s
 * - Devuelve texto plano del .ics
 */
import { NextRequest, NextResponse } from "next/server";

const LIMITE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

function esUrlPrivadaOlocal(url: string): boolean {
  try {
    const u = new URL(url);
    const hostname = u.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return true;
    if (hostname.endsWith(".local") || hostname.endsWith(".internal")) return true;
    if (/^10\./.test(hostname) || /^192\.168\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true;
    if (/^169\.254\./.test(hostname)) return true;
    if (/^fc00:/i.test(hostname) || /^fe80:/i.test(hostname)) return true;
    return false;
  } catch {
    return true;
  }
}

function normalizarUrlWebcal(url: string): string {
  if (url.startsWith("webcal://")) {
    return "https://" + url.slice("webcal://".length);
  }
  return url;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const urlParam = request.nextUrl.searchParams.get("url");
  if (!urlParam) {
    return NextResponse.json({ error: "Parámetro 'url' requerido" }, { status: 400 });
  }

  const urlNormalizada = normalizarUrlWebcal(urlParam.trim());

  if (!urlNormalizada.startsWith("https://")) {
    return NextResponse.json(
      { error: "Solo se permiten URLs https:// o webcal://" },
      { status: 400 }
    );
  }

  if (esUrlPrivadaOlocal(urlNormalizada)) {
    return NextResponse.json(
      { error: "Direcciones privadas o locales no permitidas" },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(urlNormalizada, {
      signal: controller.signal,
      headers: { Accept: "text/calendar, text/plain, */*" },
      redirect: "follow",
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      return NextResponse.json(
        { error: `HTTP ${response.status}: ${response.statusText}` },
        { status: 502 }
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return NextResponse.json(
        { error: "No se pudo leer el cuerpo de la respuesta" },
        { status: 502 }
      );
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.length;
        if (totalBytes > LIMITE_BYTES) {
          reader.cancel();
          return NextResponse.json(
            { error: "Archivo supera el límite de 2 MB" },
            { status: 413 }
          );
        }
        chunks.push(value);
      }
    }

    const decoder = new TextDecoder("utf-8");
    let texto = "";
    for (const chunk of chunks) {
      texto += decoder.decode(chunk, { stream: true });
    }
    texto += decoder.decode();

    return new NextResponse(texto, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === "AbortError") {
      return NextResponse.json(
        { error: "Tiempo de espera agotado (10 s)" },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error de red desconocido" },
      { status: 502 }
    );
  }
}

export const runtime = "edge";
export const dynamic = "force-dynamic";