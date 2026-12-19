/**
 * CalDAV cliente puro — transporte inyectable.
 * Sin red, sin React, solo funciones puras para:
 * - Descubrir calendarios (PROPFIND principal → calendar-home-set)
 * - Listar eventos de una ventana (REPORT calendar-query)
 * - Crear/editar/borrar (PUT/DELETE con ETag)
 */

export interface CalDavCredentials {
  url: string;
  username: string;
  password: string;
}

export interface CalDavCalendar {
  id: string;
  name: string;
  description?: string;
  color?: string;
  url: string;
  ctag?: string;
}

export interface CalDavEvent {
  id: string;
  href: string;
  etag: string;
  ics: string;
  lastModified?: string;
}

export interface VentanaFechas {
  desde: string; // ISO YYYY-MM-DD
  hasta: string; // ISO YYYY-MM-DD
}

export interface CalDavTransport {
  request(
    method: string,
    url: string,
    options: {
      headers?: Record<string, string>;
      body?: string;
      auth?: { username: string; password: string };
    }
  ): Promise<{ status: number; headers: Record<string, string>; body: string }>;
}

export class CalDavError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly url?: string
  ) {
    super(message);
    this.name = "CalDavError";
  }
}

function construirAuthHeader(username: string, password: string): string {
  return `Basic ${btoa(`${username}:${password}`)}`;
}

export function esHostPrivado(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
    if (host.startsWith("10.") || host.startsWith("192.168.")) return true;
    if (host.match(/^172\.(1[6-9]|2[0-9]|3[0-1])\./)) return true;
    if (host.endsWith(".local") || host.endsWith(".internal")) return true;
    return false;
  } catch {
    return true;
  }
}

export function validarUrlPublica(url: string): void {
  if (esHostPrivado(url)) {
    throw new CalDavError("Host privado no permitido", 400, url);
  }
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      throw new CalDavError("Solo se permiten URLs http/https", 400, url);
    }
  } catch {
    throw new CalDavError("URL inválida", 400, url);
  }
}

export function parsearPropfindCalendars(xml: string): CalDavCalendar[] {
  const calendarios: CalDavCalendar[] = [];
  const responseMatches = xml.match(/<d:response>[\s\S]*?<\/d:response>/g) ?? [];
  for (const resp of responseMatches) {
    const hrefMatch = resp.match(/<d:href>([^<]+)<\/d:href>/);
    const displayNameMatch = resp.match(/<d:displayname>([^<]*)<\/d:displayname>/);
    const descMatch = resp.match(/<C:calendar-description>([^<]*)<\/C:calendar-description>/);
    const colorMatch = resp.match(/<C:calendar-color>([^<]*)<\/C:calendar-color>/);
    const ctagMatch = resp.match(/<C:calendar-timezone>([^<]*)<\/C:calendar-timezone>/) ??
      resp.match(/<D:getctag>([^<]*)<\/D:getctag>/) ??
      resp.match(/<C:getctag>([^<]*)<\/C:getctag>/);

    if (hrefMatch) {
      const href = hrefMatch[1].trim();
      const name = displayNameMatch?.[1]?.trim() ?? href.split("/").filter(Boolean).pop() ?? "Sin nombre";
      calendarios.push({
        id: href,
        name,
        description: descMatch?.[1]?.trim(),
        color: colorMatch?.[1]?.trim(),
        url: href,
        ctag: ctagMatch?.[1]?.trim(),
      });
    }
  }
  return calendarios;
}

export function parsearCalendarQuery(xml: string): CalDavEvent[] {
  const eventos: CalDavEvent[] = [];
  const responseMatches = xml.match(/<d:response>[\s\S]*?<\/d:response>/g) ?? [];
  for (const resp of responseMatches) {
    const hrefMatch = resp.match(/<d:href>([^<]+)<\/d:href>/);
    const etagMatch = resp.match(/<d:getetag>([^<]+)<\/d:getetag>/);
    const icsMatch = resp.match(/<C:calendar-data>([\s\S]*?)<\/C:calendar-data>/);
    const lastModMatch = resp.match(/<d:getlastmodified>([^<]+)<\/d:getlastmodified>/);

    if (hrefMatch && icsMatch) {
      const href = hrefMatch[1].trim();
      const etag = etagMatch?.[1]?.trim() ?? "";
      const ics = icsMatch[1].trim();
      eventos.push({
        id: href.split("/").filter(Boolean).pop() ?? href,
        href,
        etag,
        ics,
        lastModified: lastModMatch?.[1]?.trim(),
      });
    }
  }
  return eventos;
}

export async function descubrirCalendarios(
  creds: CalDavCredentials,
  transport: CalDavTransport
): Promise<CalDavCalendar[]> {
  validarUrlPublica(creds.url);

  const principalUrl = creds.url.replace(/\/+$/, "") + "/.well-known/caldav";
  const propfindBody = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:displayname/>
    <d:resourcetype/>
    <C:calendar-description/>
    <C:calendar-color/>
    <C:getctag/>
  </d:prop>
</d:propfind>`;

  const resp = await transport.request("PROPFIND", principalUrl, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      Depth: "1",
      Authorization: construirAuthHeader(creds.username, creds.password),
    },
    body: propfindBody,
    auth: { username: creds.username, password: creds.password },
  });

  if (resp.status === 401) throw new CalDavError("Credenciales inválidas", 401, creds.url);
  if (resp.status >= 400) throw new CalDavError(`Error descubriendo calendarios: ${resp.status}`, resp.status, creds.url);

  const calendarios = parsearPropfindCalendars(resp.body);
  if (calendarios.length === 0) {
    const homeSetUrl = creds.url.replace(/\/+$/, "") + "/.well-known/caldav";
    const homeResp = await transport.request("PROPFIND", homeSetUrl, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        Depth: "1",
        Authorization: construirAuthHeader(creds.username, creds.password),
      },
      body: propfindBody,
    });
    if (homeResp.status < 400) {
      return parsearPropfindCalendars(homeResp.body);
    }
  }
  return calendarios;
}

export async function listarEventos(
  calendarUrl: string,
  creds: CalDavCredentials,
  ventana: VentanaFechas,
  transport: CalDavTransport
): Promise<CalDavEvent[]> {
  validarUrlPublica(calendarUrl);

  const desde = ventana.desde.replace(/-/g, "") + "T000000Z";
  const hasta = ventana.hasta.replace(/-/g, "") + "T235959Z";

  const reportBody = `<?xml version="1.0" encoding="utf-8"?>
<C:calendar-query xmlns:d="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag/>
    <C:calendar-data/>
    <d:getlastmodified/>
  </d:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${desde}" end="${hasta}"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`;

  const resp = await transport.request("REPORT", calendarUrl, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      Depth: "1",
      Authorization: construirAuthHeader(creds.username, creds.password),
    },
    body: reportBody,
    auth: { username: creds.username, password: creds.password },
  });

  if (resp.status === 401) throw new CalDavError("Credenciales inválidas", 401, calendarUrl);
  if (resp.status >= 400) throw new CalDavError(`Error listando eventos: ${resp.status}`, resp.status, calendarUrl);

  return parsearCalendarQuery(resp.body);
}

export async function crearEvento(
  calendarUrl: string,
  creds: CalDavCredentials,
  ics: string,
  transport: CalDavTransport
): Promise<{ href: string; etag: string }> {
  validarUrlPublica(calendarUrl);

  const uidMatch = ics.match(/UID:([^\r\n]+)/);
  const uid = uidMatch?.[1]?.trim() ?? `starseed-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const eventUrl = calendarUrl.replace(/\/+$/, "") + "/" + encodeURIComponent(uid) + ".ics";

  const resp = await transport.request("PUT", eventUrl, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      Authorization: construirAuthHeader(creds.username, creds.password),
    },
    body: ics,
    auth: { username: creds.username, password: creds.password },
  });

  if (resp.status === 401) throw new CalDavError("Credenciales inválidas", 401, eventUrl);
  if (resp.status >= 400) throw new CalDavError(`Error creando evento: ${resp.status}`, resp.status, eventUrl);

  const etag = resp.headers["etag"]?.replace(/^["']|["']$/g, "") ?? "";
  return { href: eventUrl, etag };
}

export async function actualizarEvento(
  eventUrl: string,
  creds: CalDavCredentials,
  ics: string,
  etag: string,
  transport: CalDavTransport
): Promise<string> {
  validarUrlPublica(eventUrl);

  const resp = await transport.request("PUT", eventUrl, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "If-Match": etag,
      Authorization: construirAuthHeader(creds.username, creds.password),
    },
    body: ics,
    auth: { username: creds.username, password: creds.password },
  });

  if (resp.status === 401) throw new CalDavError("Credenciales inválidas", 401, eventUrl);
  if (resp.status === 412) throw new CalDavError("ETag no coincide (conflicto de versión)", 412, eventUrl);
  if (resp.status >= 400) throw new CalDavError(`Error actualizando evento: ${resp.status}`, resp.status, eventUrl);

  return resp.headers["etag"]?.replace(/^["']|["']$/g, "") ?? etag;
}

export async function borrarEvento(
  eventUrl: string,
  creds: CalDavCredentials,
  etag: string,
  transport: CalDavTransport
): Promise<void> {
  validarUrlPublica(eventUrl);

  const resp = await transport.request("DELETE", eventUrl, {
    headers: {
      "If-Match": etag,
      Authorization: construirAuthHeader(creds.username, creds.password),
    },
    auth: { username: creds.username, password: creds.password },
  });

  if (resp.status === 401) throw new CalDavError("Credenciales inválidas", 401, eventUrl);
  if (resp.status === 412) throw new CalDavError("ETag no coincide (conflicto de versión)", 412, eventUrl);
  if (resp.status >= 400 && resp.status !== 404) throw new CalDavError(`Error borrando evento: ${resp.status}`, resp.status, eventUrl);
}

export function crearTransporteFetch(): CalDavTransport {
  return {
    async request(method, url, options) {
      const res = await fetch(url, {
        method,
        headers: options.headers,
        body: options.body,
      });
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      const body = await res.text();
      return { status: res.status, headers, body };
    },
  };
}