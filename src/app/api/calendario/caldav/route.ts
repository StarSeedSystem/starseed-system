import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { buildUrl, safeFetch, SsrfError, resolveAndPin } from "@/lib/security/ssrf";
import { descubrirCalendarios, listarEventosVentana, crearEvento, editarEvento, borrarEvento, type CredencialesCalDAV, type VentanaFechas, type EventoCalDAV } from "@/lib/calendario/caldav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CUERPO = 64 * 1024;
const SIN_CACHE = { "Cache-Control": "no-store" } as const;

function json(datos: unknown, status = 200): NextResponse {
  return NextResponse.json(datos, { status, headers: SIN_CACHE });
}

function tacharSecreto(valor: string): string {
  if (!valor) return "";
  if (valor.length <= 4) return "****";
  return valor.slice(0, 2) + "****" + valor.slice(-2);
}

function tacharCredencialesEnError(error: Error, credenciales?: CredencialesCalDAV): Error {
  const mensaje = error.message
    .replace(credenciales?.contrasena ?? "", tacharSecreto(credenciales?.contrasena ?? ""))
    .replace(credenciales?.usuario ?? "", tacharSecreto(credenciales?.usuario ?? ""));
  return new Error(mensaje);
}

async function verificarSesion(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

function validarHostNoPrivado(url: string): { valido: boolean; error?: string } {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      return { valido: false, error: "Host local no permitido" };
    }

    const ipv4Privada = /^(10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|192\.168\.)/;
    const ipv6Privada = /^(fc00:|fd00:|fe80:|::1$|::ffff:10\.|::ffff:172\.(1[6-9]|2[0-9]|3[0-1])\.|::ffff:192\.168\.)/;

    if (ipv4Privada.test(hostname) || ipv6Privada.test(hostname)) {
      return { valido: false, error: "Host privado no permitido" };
    }

    return { valido: true };
  } catch {
    return { valido: false, error: "URL inválida" };
  }
}

interface TransporteServidor {
  (peticion: {
    method: "PROPFIND" | "REPORT" | "PUT" | "DELETE";
    url: string;
    headers: Record<string, string>;
    body?: string;
  }): Promise<{
    status: number;
    headers: Record<string, string>;
    body: string;
  }>;
}

function crearTransporteServidor(credenciales: CredencialesCalDAV): TransporteServidor {
  return async ({ method, url, headers, body }) => {
    const auth = "Basic " + Buffer.from(`${credenciales.usuario}:${credenciales.contrasena}`).toString("base64");

    const urlObj = new URL(url);
    const pin = await resolveAndPin(urlObj);
    if (pin.blocked) {
      throw new SsrfError("blocked", "Destino bloqueado por seguridad", 403);
    }

    const fetchHeaders: Record<string, string> = {
      ...headers,
      Authorization: auth,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    try {
      const fetchInit: RequestInit & { dispatcher?: unknown } = {
        method,
        headers: fetchHeaders,
        body,
        signal: controller.signal,
        cache: "no-store",
        redirect: "manual",
      };

      if (pin.ip) {
        const { Agent } = await import("undici");
        fetchInit.dispatcher = new Agent({ connect: { lookup: (_, __, cb) => cb(null, pin.ip, pin.family) } });
      }

      const res = await fetch(url, fetchInit);

      const responseHeaders: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });

      const responseBody = await res.text();

      return {
        status: res.status,
        headers: responseHeaders,
        body: responseBody,
      };
    } catch (err: unknown) {
      if (err instanceof SsrfError) throw err;
      if ((err as Error)?.name === "AbortError") {
        throw new Error("Tiempo de espera agotado al contactar el servidor CalDAV");
      }
      throw new Error(`Error de red: ${(err as Error)?.message || "desconocido"}`);
    } finally {
      clearTimeout(timeout);
    }
  };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const userId = await verificarSesion();
  if (!userId) {
    return json({ error: "Necesitas iniciar sesión" }, 401);
  }

  let cuerpo: unknown;
  try {
    const texto = await req.text();
    if (!texto || texto.length > MAX_CUERPO) {
      return json({ error: "Petición vacía o demasiado grande" }, 400);
    }
    cuerpo = JSON.parse(texto);
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }

  const accion = (cuerpo as { accion?: string }).accion;
  if (!accion) {
    return json({ error: "Falta 'accion' en el cuerpo" }, 400);
  }

  const credenciales = (cuerpo as { credenciales?: CredencialesCalDAV }).credenciales;
  if (!credenciales?.url || !credenciales?.usuario || !credenciales?.contrasena) {
    return json({ error: "Credenciales incompletas (url, usuario, contrasena)" }, 400);
  }

  const validacionHost = validarHostNoPrivado(credenciales.url);
  if (!validacionHost.valido) {
    return json({ error: validacionHost.error }, 400);
  }

  const transporte = crearTransporteServidor(credenciales);

  try {
    switch (accion) {
      case "descubrir": {
        const calendarios = await descubrirCalendarios(credenciales, transporte);
        return json({ calendarios });
      }

      case "listar": {
        const calendarioUrl = (cuerpo as { calendarioUrl?: string }).calendarioUrl;
        const ventana = (cuerpo as { ventana?: VentanaFechas }).ventana;
        if (!calendarioUrl || !ventana) {
          return json({ error: "Falta calendarioUrl o ventana" }, 400);
        }
        const eventos = await listarEventosVentana(credenciales, calendarioUrl, ventana, transporte);
        return json({ eventos });
      }

      case "crear": {
        const calendarioUrl = (cuerpo as { calendarioUrl?: string }).calendarioUrl;
        const evento = (cuerpo as { evento?: EventoCalDAV }).evento;
        if (!calendarioUrl || !evento) {
          return json({ error: "Falta calendarioUrl o evento" }, 400);
        }
        const resultado = await crearEvento(credenciales, calendarioUrl, evento, transporte);
        return json({ etag: resultado.etag, href: resultado.href }, 201);
      }

      case "editar": {
        const eventoUrl = (cuerpo as { eventoUrl?: string }).eventoUrl;
        const evento = (cuerpo as { evento?: EventoCalDAV }).evento;
        const etag = (cuerpo as { etag?: string }).etag;
        if (!eventoUrl || !evento || !etag) {
          return json({ error: "Falta eventoUrl, evento o etag" }, 400);
        }
        const resultado = await editarEvento(credenciales, eventoUrl, evento, etag, transporte);
        return json({ etag: resultado.etag, href: resultado.href });
      }

      case "borrar": {
        const eventoUrl = (cuerpo as { eventoUrl?: string }).eventoUrl;
        const etag = (cuerpo as { etag?: string }).etag;
        if (!eventoUrl || !etag) {
          return json({ error: "Falta eventoUrl o etag" }, 400);
        }
        await borrarEvento(credenciales, eventoUrl, etag, transporte);
        return json({ ok: true });
      }

      default:
        return json({ error: `Acción desconocida: ${accion}` }, 400);
    }
  } catch (error: unknown) {
    const err = error as Error;
    const mensajeTachado = tacharCredencialesEnError(err, credenciales).message;

    if (err instanceof SsrfError) {
      return json({ error: mensajeTachado }, err.httpStatus);
    }

    if (mensajeTachado.includes("No autorizado") || mensajeTachado.includes("credenciales inválidas")) {
      return json({ error: "Credenciales inválidas para el servidor CalDAV" }, 401);
    }

    if (mensajeTachado.includes("Prohibido") || mensajeTachado.includes("sin permisos")) {
      return json({ error: "Sin permisos en este calendario" }, 403);
    }

    if (mensajeTachado.includes("No encontrado")) {
      return json({ error: "Recurso no encontrado" }, 404);
    }

    if (mensajeTachado.includes("Conflicto de versión") || mensajeTachado.includes("ETag")) {
      return json({ error: "Conflicto de versión: el evento fue modificado por otro cliente" }, 409);
    }

    if (mensajeTachado.includes("Tiempo de espera")) {
      return json({ error: "El servidor CalDAV no responde" }, 504);
    }

    return json({ error: mensajeTachado }, 500);
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const userId = await verificarSesion();
  if (!userId) {
    return json({ error: "Necesitas iniciar sesión" }, 401);
  }

  const url = req.nextUrl.searchParams.get("url");
  const usuario = req.nextUrl.searchParams.get("usuario");
  const contrasena = req.nextUrl.searchParams.get("contrasena");

  if (!url || !usuario || !contrasena) {
    return json({ error: "Faltan parámetros: url, usuario, contrasena" }, 400);
  }

  const credenciales: CredencialesCalDAV = { url, usuario, contrasena };

  const validacionHost = validarHostNoPrivado(url);
  if (!validacionHost.valido) {
    return json({ error: validacionHost.error }, 400);
  }

  const transporte = crearTransporteServidor(credenciales);

  try {
    const calendarios = await descubrirCalendarios(credenciales, transporte);
    return json({ calendarios });
  } catch (error: unknown) {
    const err = error as Error;
    const mensajeTachado = tacharCredencialesEnError(err, credenciales).message;

    if (err instanceof SsrfError) {
      return json({ error: mensajeTachado }, err.httpStatus);
    }

    if (mensajeTachado.includes("No autorizado") || mensajeTachado.includes("credenciales inválidas")) {
      return json({ error: "Credenciales inválidas" }, 401);
    }

    if (mensajeTachado.includes("Prohibido")) {
      return json({ error: "Sin permisos" }, 403);
    }

    return json({ error: mensajeTachado }, 500);
  }
}