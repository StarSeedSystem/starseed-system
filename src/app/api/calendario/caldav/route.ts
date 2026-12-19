import { NextRequest, NextResponse } from "next/server";
import {
  descubrirCalendarios,
  listarEventos,
  crearEvento,
  actualizarEvento,
  borrarEvento,
  CalDavCredentials,
  VentanaFechas,
  crearTransporteFetch,
  CalDavError,
} from "@/lib/calendario/caldav";
import { connectorCredentials, setConnectorCredentials } from "@/lib/connectors/connector-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Accion =
  | "descubrir"
  | "listar"
  | "crear"
  | "actualizar"
  | "borrar"
  | "guardar-credenciales"
  | "probar-conexion"
  | "google"
  | "microsoft"
  | "credenciales";

type GetAccion = "google" | "microsoft" | "credenciales";

interface CalDavRequestBody {
  accion: Accion;
  url?: string;
  username?: string;
  password?: string;
  calendarUrl?: string;
  ventana?: VentanaFechas;
  ics?: string;
  etag?: string;
  eventUrl?: string;
  serviceId?: string;
}

function tacharSecreto(valor: string): string {
  if (!valor) return "";
  if (valor.length <= 4) return "****";
  return valor.slice(0, 2) + "****" + valor.slice(-2);
}

function errorRespuesta(error: unknown, url?: string): NextResponse {
  const mensaje = error instanceof CalDavError
    ? error.message
    : error instanceof Error
      ? error.message
      : "Error desconocido";
  const status = error instanceof CalDavError ? error.status ?? 500 : 500;
  const safeUrl = url ? tacharSecreto(url) : undefined;
  return NextResponse.json(
    { ok: false, error: mensaje, url: safeUrl },
    { status }
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: CalDavRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Cuerpo JSON inválido" }, { status: 400 });
  }

  const { accion } = body;

  if (accion === "guardar-credenciales") {
    const { serviceId, url, username, password } = body;
    if (!serviceId || !url || !username || !password) {
      return NextResponse.json({ ok: false, error: "Faltan campos requeridos" }, { status: 400 });
    }
    try {
      setConnectorCredentials(serviceId, {
        fields: { url, username, password },
        enabled: true,
      });
      return NextResponse.json({ ok: true });
    } catch (e) {
      return errorRespuesta(e);
    }
  }

  if (accion === "probar-conexion") {
    const { serviceId } = body;
    if (!serviceId) {
      return NextResponse.json({ ok: false, error: "Falta serviceId" }, { status: 400 });
    }
    const credsGuardadas = connectorCredentials(serviceId);
    if (!credsGuardadas?.enabled || !credsGuardadas.fields.url || !credsGuardadas.fields.username || !credsGuardadas.fields.password) {
      return NextResponse.json({ ok: false, error: "No hay credenciales guardadas para este servicio" }, { status: 400 });
    }
    try {
      const creds: CalDavCredentials = {
        url: credsGuardadas.fields.url,
        username: credsGuardadas.fields.username,
        password: credsGuardadas.fields.password,
      };
      const calendarios = await descubrirCalendarios(creds, crearTransporteFetch());
      return NextResponse.json({ ok: true, calendarios: calendarios.length });
    } catch (e) {
      return errorRespuesta(e, credsGuardadas.fields.url);
    }
  }

  let creds: CalDavCredentials;
  if (body.serviceId) {
    const guardadas = connectorCredentials(body.serviceId);
    if (!guardadas?.enabled || !guardadas.fields.url || !guardadas.fields.username || !guardadas.fields.password) {
      return NextResponse.json({ ok: false, error: "Credenciales no configuradas para este servicio" }, { status: 400 });
    }
    creds = {
      url: guardadas.fields.url,
      username: guardadas.fields.username,
      password: guardadas.fields.password,
    };
  } else if (body.url && body.username && body.password) {
    creds = { url: body.url, username: body.username, password: body.password };
  } else {
    return NextResponse.json({ ok: false, error: "Credenciales requeridas (serviceId o url+username+password)" }, { status: 400 });
  }

  const transport = crearTransporteFetch();

  try {
    switch (accion) {
      case "descubrir": {
        const calendarios = await descubrirCalendarios(creds, transport);
        return NextResponse.json({ ok: true, calendarios });
      }
      case "listar": {
        if (!body.calendarUrl || !body.ventana) {
          return NextResponse.json({ ok: false, error: "Faltan calendarUrl o ventana" }, { status: 400 });
        }
        const eventos = await listarEventos(body.calendarUrl, creds, body.ventana, transport);
        return NextResponse.json({ ok: true, eventos });
      }
      case "crear": {
        if (!body.calendarUrl || !body.ics) {
          return NextResponse.json({ ok: false, error: "Faltan calendarUrl o ics" }, { status: 400 });
        }
        const resultado = await crearEvento(body.calendarUrl, creds, body.ics, transport);
        return NextResponse.json({ ok: true, ...resultado });
      }
      case "actualizar": {
        if (!body.eventUrl || !body.ics || !body.etag) {
          return NextResponse.json({ ok: false, error: "Faltan eventUrl, ics o etag" }, { status: 400 });
        }
        const nuevoEtag = await actualizarEvento(body.eventUrl, creds, body.ics, body.etag, transport);
        return NextResponse.json({ ok: true, etag: nuevoEtag });
      }
      case "borrar": {
        if (!body.eventUrl || !body.etag) {
          return NextResponse.json({ ok: false, error: "Faltan eventUrl o etag" }, { status: 400 });
        }
        await borrarEvento(body.eventUrl, creds, body.etag, transport);
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ ok: false, error: `Acción desconocida: ${accion}` }, { status: 400 });
    }
  } catch (e) {
    return errorRespuesta(e, creds.url);
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const accion = searchParams.get("accion") as GetAccion | null;
  const serviceId = searchParams.get("serviceId");

  if (accion === "google" || accion === "microsoft") {
    const provider = accion === "google" ? "google-calendar" : "outlook-calendar";
    const clientId = process.env[`${provider.toUpperCase().replace("-", "_")}_CLIENT_ID`];
    const clientSecret = process.env[`${provider.toUpperCase().replace("-", "_")}_CLIENT_SECRET`];
    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { ok: false, error: `Falta que el dueño configure el cliente OAuth de ${accion}` },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, configured: true });
  }

  if (accion === "credenciales" && serviceId) {
    const guardadas = connectorCredentials(serviceId);
    if (!guardadas) {
      return NextResponse.json({ ok: true, configured: false });
    }
    return NextResponse.json({
      ok: true,
      configured: guardadas.enabled,
      url: guardadas.fields.url ? tacharSecreto(guardadas.fields.url) : undefined,
      username: guardadas.fields.username ? tacharSecreto(guardadas.fields.username) : undefined,
    });
  }

  return NextResponse.json({ ok: false, error: "Acción GET no soportada" }, { status: 400 });
}