/**
 * CalDAV puro — transporte inyectable.
 * Sin red, sin React, solo funciones puras.
 * Parsing XML con regex/string (sin DOMParser para compatibilidad Node).
 */

export interface CredencialesCalDAV {
  url: string;
  usuario: string;
  contrasena: string;
}

export interface TransporteCalDAV {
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

export interface CalendarioDescubierto {
  url: string;
  nombre: string;
  descripcion?: string;
  color?: string;
  componentes: string[];
  ctag?: string;
}

export interface VentanaFechas {
  desde: string;
  hasta: string;
}

export interface EventoCalDAV {
  uid: string;
  resumen: string;
  descripcion?: string;
  inicio: string;
  fin: string;
  todoElDia: boolean;
  ubicacion?: string;
  etag?: string;
  href?: string;
}

export interface ResultadoEscritura {
  etag: string;
  href: string;
}

function construirAuth(credenciales: CredencialesCalDAV): string {
  return "Basic " + btoa(`${credenciales.usuario}:${credenciales.contrasena}`);
}

function normalizarUrl(base: string, ruta?: string): string {
  const url = new URL(base);
  if (ruta) {
    url.pathname = url.pathname.replace(/\/+$/, "") + "/" + ruta.replace(/^\/+/, "");
  }
  return url.toString();
}

// ═══════════════════════════════════════════════════════════════════════════
// PARSING XML SIMPLE (sin DOMParser — compatible con Node)
// ═══════════════════════════════════════════════════════════════════════════

function extraerContenidoEtiqueta(xml: string, etiqueta: string): string | null {
  const regex = new RegExp(`<${etiqueta}[^>]*>([\\s\\S]*?)</${etiqueta}>`, "i");
  const match = xml.match(regex);
  return match ? match[1].trim() : null;
}

function extraerTodosContenidoEtiqueta(xml: string, etiqueta: string): string[] {
  const regex = new RegExp(`<${etiqueta}[^>]*>([\\s\\S]*?)</${etiqueta}>`, "gi");
  const resultados: string[] = [];
  let match;
  while ((match = regex.exec(xml)) !== null) {
    resultados.push(match[1].trim());
  }
  return resultados;
}

function extraerAtributo(xml: string, etiqueta: string, atributo: string): string | null {
  const regex = new RegExp(`<${etiqueta}[^>]*\\b${atributo}=["']([^"']*)["']`, "i");
  const match = xml.match(regex);
  return match ? match[1] : null;
}

function extraerHrefCalendarHomeSet(xml: string): string | null {
  // Busca <cs:calendar-home-set><d:href>...</d:href></cs:calendar-home-set>
  const homeSetMatch = xml.match(/<cs:calendar-home-set[^>]*>([\s\S]*?)<\/cs:calendar-home-set>/i);
  if (!homeSetMatch) return null;

  const hrefMatch = homeSetMatch[1].match(/<d:href[^>]*>([^<]+)<\/d:href>/i);
  return hrefMatch ? hrefMatch[1].trim() : null;
}

function extraerResponses(xml: string): string[] {
  const responses: string[] = [];
  // Dividir por <d:response> y procesar cada parte
  const partes = xml.split(/<d:response>/i);
  // La primera parte es lo que hay antes del primer <d:response> (el multistatus wrapper)
  for (let i = 1; i < partes.length; i++) {
    const endIndex = partes[i].indexOf("</d:response>");
    if (endIndex >= 0) {
      responses.push(partes[i].slice(0, endIndex));
    }
  }
  return responses;
}

function extraerPropDeResponse(responseXml: string, propPath: string): string | null {
  // propPath ej: "d:displayname" o "cs:getctag" o "cal:calendar-description"
  // Busca directamente la etiqueta sin requerir la estructura completa de propstat/prop
  const regex = new RegExp(`<${propPath}[^>]*>([\\s\\S]*?)<\/${propPath}>`, "i");
  const match = responseXml.match(regex);
  return match ? match[1].trim() : null;
}

function parsearCalendarios(xml: string, baseUrl: string): CalendarioDescubierto[] {
  const responses = extraerResponses(xml);
  const calendarios: CalendarioDescubierto[] = [];

  for (const response of responses) {
    const hrefMatch = response.match(/<d:href[^>]*>([^<]+)<\/d:href>/i);
    const href = hrefMatch ? hrefMatch[1].trim() : null;
    if (!href) continue;

    const displayname = extraerPropDeResponse(response, "d:displayname") || "Sin nombre";
    const ctag = extraerPropDeResponse(response, "cs:getctag");
    const descripcion = extraerPropDeResponse(response, "cal:calendar-description");
    const color = extraerPropDeResponse(response, "cal:calendar-color");

    // Componentes: buscar <cal:comp name="VEVENT"/>
    const componentes: string[] = [];
    const compRegex = /<cal:comp[^>]*\bname=["']([^"']*)["']/gi;
    let compMatch;
    while ((compMatch = compRegex.exec(response)) !== null) {
      componentes.push(compMatch[1]);
    }

    const urlAbsoluta = new URL(href, baseUrl).toString();

    calendarios.push({
      url: urlAbsoluta,
      nombre: displayname,
      descripcion,
      color,
      componentes: componentes.length > 0 ? componentes : ["VEVENT"],
      ctag,
    });
  }

  return calendarios;
}

function formatearFechaCalDAV(fecha: string, todoElDia: boolean): string {
  if (todoElDia) {
    return fecha.replace(/-/g, "");
  }
  return fecha.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function generarICalendario(evento: EventoCalDAV): string {
  const lineas: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StarSeed OS//CalDAV//ES",
    "BEGIN:VEVENT",
    `UID:${evento.uid}@starseed.os`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
    `SUMMARY:${escaparTextoIcs(evento.resumen)}`,
  ];

  if (evento.descripcion) {
    lineas.push(`DESCRIPTION:${escaparTextoIcs(evento.descripcion)}`);
  }

  if (evento.ubicacion) {
    lineas.push(`LOCATION:${escaparTextoIcs(evento.ubicacion)}`);
  }

  if (evento.todoElDia) {
    lineas.push(`DTSTART;VALUE=DATE:${formatearFechaCalDAV(evento.inicio, true)}`);
    lineas.push(`DTEND;VALUE=DATE:${formatearFechaCalDAV(evento.fin, true)}`);
  } else {
    lineas.push(`DTSTART:${formatearFechaCalDAV(evento.inicio, false)}Z`);
    lineas.push(`DTEND:${formatearFechaCalDAV(evento.fin, false)}Z`);
  }

  lineas.push("END:VEVENT");
  lineas.push("END:VCALENDAR");

  return lineas.join("\r\n") + "\r\n";
}

function escaparTextoIcs(texto: string): string {
  return texto
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/:/g, "\\:")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "");
}

function parsearEventosCalDAV(xml: string): EventoCalDAV[] {
  const responses = extraerResponses(xml);
  const eventos: EventoCalDAV[] = [];

  for (const response of responses) {
    const hrefMatch = response.match(/<d:href[^>]*>([^<]+)<\/d:href>/i);
    const href = hrefMatch ? hrefMatch[1].trim() : undefined;

    const etag = extraerPropDeResponse(response, "d:getetag");
    const calData = extraerPropDeResponse(response, "cal:calendar-data");

    if (!calData) continue;

    const icsEvento = parsearVEvent(calData);
    if (icsEvento) {
      eventos.push({
        ...icsEvento,
        etag,
        href,
      });
    }
  }

  return eventos;
}

function parsearVEvent(ics: string): Omit<EventoCalDAV, "etag" | "href"> | null {
  const lineas = ics.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split("\n");
  let enEvento = false;
  const evento: Partial<EventoCalDAV> = {};

  for (const linea of lineas) {
    const l = linea.trim();

    if (l === "BEGIN:VEVENT") {
      enEvento = true;
      continue;
    }

    if (l === "END:VEVENT") {
      enEvento = false;
      break;
    }

    if (!enEvento) continue;

    if (l.startsWith("SUMMARY:")) {
      evento.resumen = desescaparTextoIcs(l.slice(8));
    } else if (l.startsWith("DESCRIPTION:")) {
      evento.descripcion = desescaparTextoIcs(l.slice(12));
    } else if (l.startsWith("LOCATION:")) {
      evento.ubicacion = desescaparTextoIcs(l.slice(9));
    } else if (l.startsWith("UID:")) {
      evento.uid = l.slice(4);
    } else if (l.startsWith("DTSTART")) {
      const parsed = parsearDtProp(l);
      evento.inicio = parsed.valor;
      evento.todoElDia = parsed.esFecha;
    } else if (l.startsWith("DTEND")) {
      const parsed = parsearDtProp(l);
      evento.fin = parsed.valor;
    }
  }

  if (!evento.uid || !evento.resumen || !evento.inicio || !evento.fin) {
    return null;
  }

  return {
    uid: evento.uid,
    resumen: evento.resumen,
    descripcion: evento.descripcion,
    inicio: evento.inicio,
    fin: evento.fin,
    todoElDia: evento.todoElDia ?? false,
    ubicacion: evento.ubicacion,
  };
}

function parsearDtProp(linea: string): { valor: string; esFecha: boolean } {
  const esFecha = linea.includes("VALUE=DATE") || /^DTSTART;?[^:]*:\d{8}$/.test(linea) || /^DTEND;?[^:]*:\d{8}$/.test(linea);
  const valor = linea.slice(linea.indexOf(":") + 1);

  if (esFecha) {
    return {
      valor: `${valor.slice(0, 4)}-${valor.slice(4, 6)}-${valor.slice(6, 8)}`,
      esFecha: true,
    };
  }

  const esUtc = valor.endsWith("Z");
  const fechaHora = valor.replace("Z", "");
  const fecha = `${fechaHora.slice(0, 4)}-${fechaHora.slice(4, 6)}-${fechaHora.slice(6, 8)}`;
  const hora = fechaHora.length >= 15 ? `${fechaHora.slice(9, 11)}:${fechaHora.slice(11, 13)}:${fechaHora.slice(13, 15)}` : "00:00:00";

  return {
    valor: `${fecha}T${hora}${esUtc ? "Z" : ""}`,
    esFecha: false,
  };
}

function desescaparTextoIcs(texto: string): string {
  return texto
    .replace(/\\n/g, "\n")
    .replace(/\\:/g, ":")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function extraerEtagDeRespuesta(xml: string): string | null {
  return extraerPropDeResponse(xml, "d:getetag");
}

function extraerHrefDeRespuesta(xml: string): string | null {
  const match = xml.match(/<d:href[^>]*>([^<]+)<\/d:href>/i);
  return match ? match[1].trim() : null;
}

function verificarErrorCalDAV(status: number, body: string): Error | null {
  if (status >= 200 && status < 300) return null;

  if (status === 404) return new Error("No encontrado");
  if (status === 412) return new Error("Conflicto de versión (ETag)");
  if (status === 401) return new Error("No autorizado: credenciales inválidas");
  if (status === 403) return new Error("Prohibido: sin permisos en este calendario");
  if (status === 409) return new Error("Conflicto: el recurso ya existe");

  return new Error(`Error CalDAV: ${status}`);
}

export async function descubrirCalendarios(
  credenciales: CredencialesCalDAV,
  transporte: TransporteCalDAV,
): Promise<CalendarioDescubierto[]> {
  const auth = construirAuth(credenciales);

  const resPrincipal = await transporte({
    method: "PROPFIND",
    url: credenciales.url,
    headers: {
      Authorization: auth,
      Depth: "0",
      "Content-Type": "application/xml; charset=utf-8",
    },
    body: `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop>
    <cs:calendar-home-set/>
  </d:prop>
</d:propfind>`,
  });

  const error = verificarErrorCalDAV(resPrincipal.status, resPrincipal.body);
  if (error) throw error;

  const calendarHomeSet = extraerHrefCalendarHomeSet(resPrincipal.body);
  if (!calendarHomeSet) {
    throw new Error("No se encontró calendar-home-set en la respuesta del servidor");
  }

  const calendarHomeUrl = new URL(calendarHomeSet, credenciales.url).toString();

  const resCalendarios = await transporte({
    method: "PROPFIND",
    url: calendarHomeUrl,
    headers: {
      Authorization: auth,
      Depth: "1",
      "Content-Type": "application/xml; charset=utf-8",
    },
    body: `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/" xmlns:cal="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:displayname/>
    <d:resourcetype/>
    <cs:getctag/>
    <cal:calendar-description/>
    <cal:calendar-color/>
    <cal:supported-calendar-component-set/>
  </d:prop>
</d:propfind>`,
  });

  const error2 = verificarErrorCalDAV(resCalendarios.status, resCalendarios.body);
  if (error2) throw error2;

  return parsearCalendarios(resCalendarios.body, calendarHomeUrl);
}

export async function listarEventosVentana(
  credenciales: CredencialesCalDAV,
  calendarioUrl: string,
  ventana: VentanaFechas,
  transporte: TransporteCalDAV,
): Promise<EventoCalDAV[]> {
  const auth = construirAuth(credenciales);

  const desdeFormateado = ventana.desde.replace(/-/g, "") + "T000000Z";
  const hastaFormateado = ventana.hasta.replace(/-/g, "") + "T235959Z";

  const res = await transporte({
    method: "REPORT",
    url: calendarioUrl,
    headers: {
      Authorization: auth,
      Depth: "1",
      "Content-Type": "application/xml; charset=utf-8",
    },
    body: `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag/>
    <c:calendar-data/>
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="${desdeFormateado}" end="${hastaFormateado}"/>
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`,
  });

  const error = verificarErrorCalDAV(res.status, res.body);
  if (error) throw error;

  return parsearEventosCalDAV(res.body);
}

export async function crearEvento(
  credenciales: CredencialesCalDAV,
  calendarioUrl: string,
  evento: EventoCalDAV,
  transporte: TransporteCalDAV,
): Promise<ResultadoEscritura> {
  const auth = construirAuth(credenciales);
  const ics = generarICalendario(evento);
  const urlEvento = normalizarUrl(calendarioUrl, `${evento.uid}.ics`);

  const res = await transporte({
    method: "PUT",
    url: urlEvento,
    headers: {
      Authorization: auth,
      "Content-Type": "text/calendar; charset=utf-8",
    },
    body: ics,
  });

  const error = verificarErrorCalDAV(res.status, res.body);
  if (error) throw error;

  const etag = extraerEtagDeRespuesta(res.body);
  const href = extraerHrefDeRespuesta(res.body);

  if (!etag) {
    throw new Error("El servidor no devolvió ETag tras crear el evento");
  }

  return { etag, href: href ?? urlEvento };
}

export async function editarEvento(
  credenciales: CredencialesCalDAV,
  eventoUrl: string,
  evento: EventoCalDAV,
  etag: string,
  transporte: TransporteCalDAV,
): Promise<ResultadoEscritura> {
  const auth = construirAuth(credenciales);
  const ics = generarICalendario(evento);

  const res = await transporte({
    method: "PUT",
    url: eventoUrl,
    headers: {
      Authorization: auth,
      "Content-Type": "text/calendar; charset=utf-8",
      "If-Match": etag,
    },
    body: ics,
  });

  const error = verificarErrorCalDAV(res.status, res.body);
  if (error) throw error;

  const nuevoEtag = extraerEtagDeRespuesta(res.body);
  const href = extraerHrefDeRespuesta(res.body);

  if (!nuevoEtag) {
    throw new Error("El servidor no devolvió ETag tras actualizar el evento");
  }

  return { etag: nuevoEtag, href: href ?? eventoUrl };
}

export async function borrarEvento(
  credenciales: CredencialesCalDAV,
  eventoUrl: string,
  etag: string,
  transporte: TransporteCalDAV,
): Promise<void> {
  const auth = construirAuth(credenciales);

  const res = await transporte({
    method: "DELETE",
    url: eventoUrl,
    headers: {
      Authorization: auth,
      "If-Match": etag,
    },
  });

  const error = verificarErrorCalDAV(res.status, res.body);
  if (error) throw error;
}

export { generarICalendario, escaparTextoIcs, desescaparTextoIcs, parsearVEvent, extraerResponses, extraerPropDeResponse, parsearEventosCalDAV };