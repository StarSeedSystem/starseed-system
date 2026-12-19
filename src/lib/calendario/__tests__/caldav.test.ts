/**
 * Tests CalDAV con transporte doble y respuestas XML reales de ejemplo.
 * Sin red: el transporte es un mock en memoria.
 */
import { describe, it, expect, vi } from "vitest";
import {
  descubrirCalendarios,
  listarEventos,
  crearEvento,
  actualizarEvento,
  borrarEvento,
  CalDavCredentials,
  VentanaFechas,
  CalDavTransport,
  CalDavCalendar,
  CalDavEvent,
  CalDavError,
  esHostPrivado,
  validarUrlPublica,
  parsearPropfindCalendars,
  parsearCalendarQuery,
  crearTransporteFetch,
} from "@/lib/calendario/caldav";

const CREDENTIALS: CalDavCredentials = {
  url: "https://caldav.example.com/remote.php/dav/",
  username: "usuario@ejemplo.com",
  password: "app-password-123",
};

const PROPFIND_RESPUESTA_NEXTCLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:OC="http://owncloud.org/ns">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Personal</d:displayname>
        <d:resourcetype>
          <d:collection/>
          <C:calendar/>
        </d:resourcetype>
        <C:calendar-description>Mi calendario personal</C:calendar-description>
        <C:calendar-color>#FF0000</C:calendar-color>
        <C:getctag>12345</C:getctag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/trabajo/</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Trabajo</d:displayname>
        <d:resourcetype>
          <d:collection/>
          <C:calendar/>
        </d:resourcetype>
        <C:calendar-description>Calendario de trabajo</C:calendar-description>
        <C:calendar-color>#00FF00</C:calendar-color>
        <C:getctag>67890</C:getctag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const PROPFIND_RESPUESTA_ICLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>/12345/calendars/Home/</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Home</d:displayname>
        <d:resourcetype>
          <d:collection/>
          <C:calendar/>
        </d:resourcetype>
        <C:calendar-description>Home calendar</C:calendar-description>
        <C:calendar-color>#007AFF</C:calendar-color>
        <D:getctag>98765</D:getctag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/12345/calendars/Work/</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Work</d:displayname>
        <d:resourcetype>
          <d:collection/>
          <C:calendar/>
        </d:resourcetype>
        <C:calendar-description>Work calendar</C:calendar-description>
        <C:calendar-color>#FF9500</C:calendar-color>
        <D:getctag>54321</D:getctag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const CALENDAR_QUERY_RESPUESTA = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/abc123.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"etag-abc123"</d:getetag>
        <C:calendar-data>BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Nextcloud//Calendar 3.5.0//EN
BEGIN:VEVENT
UID:abc123
DTSTART:20261220T150000Z
DTEND:20261220T163000Z
SUMMARY:Reunión de proyecto
DESCRIPTION:Revisión del estado
END:VEVENT
END:VCALENDAR
</C:calendar-data>
        <d:getlastmodified>Fri, 20 Dec 2026 10:00:00 GMT</d:getlastmodified>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/def456.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"etag-def456"</d:getetag>
        <C:calendar-data>BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Nextcloud//Calendar 3.5.0//EN
BEGIN:VEVENT
UID:def456
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Navidad
END:VEVENT
END:VCALENDAR
</C:calendar-data>
        <d:getlastmodified>Sat, 25 Dec 2026 00:00:00 GMT</d:getlastmodified>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

function crearTransporteMock(respuestas: Map<string, { status: number; headers: Record<string, string>; body: string }>): CalDavTransport {
  return {
    async request(method, url, options) {
      const clave = `${method}:${url}`;
      const respuesta = respuestas.get(clave);
      if (!respuesta) {
        throw new Error(`Sin mock para ${clave}`);
      }
      return respuesta;
    },
  };
}

describe("utilidades CalDAV", () => {
  it("esHostPrivado detecta localhost y rangos privados", () => {
    expect(esHostPrivado("http://localhost:8080")).toBe(true);
    expect(esHostPrivado("http://127.0.0.1")).toBe(true);
    expect(esHostPrivado("http://10.0.0.1")).toBe(true);
    expect(esHostPrivado("http://192.168.1.1")).toBe(true);
    expect(esHostPrivado("http://172.16.0.1")).toBe(true);
    expect(esHostPrivado("http://172.31.255.255")).toBe(true);
    expect(esHostPrivado("http://mi-servidor.local")).toBe(true);
    expect(esHostPrivado("https://caldav.example.com")).toBe(false);
    expect(esHostPrivado("https://icloud.com")).toBe(false);
  });

  it("validarUrlPublica lanza en hosts privados", () => {
    expect(() => validarUrlPublica("http://localhost")).toThrow(CalDavError);
    expect(() => validarUrlPublica("http://192.168.1.1")).toThrow(CalDavError);
    expect(() => validarUrlPublica("https://caldav.example.com")).not.toThrow();
  });

  it("parsearPropfindCalendars extrae calendarios de Nextcloud", () => {
    const calendarios = parsearPropfindCalendars(PROPFIND_RESPUESTA_NEXTCLOUD);
    expect(calendarios.length).toBe(2);
    expect(calendarios[0]).toMatchObject({
      id: "/remote.php/dav/calendars/usuario/personal/",
      name: "Personal",
      description: "Mi calendario personal",
      color: "#FF0000",
      ctag: "12345",
    });
    expect(calendarios[1]).toMatchObject({
      id: "/remote.php/dav/calendars/usuario/trabajo/",
      name: "Trabajo",
      color: "#00FF00",
    });
  });

  it("parsearPropfindCalendars extrae calendarios de iCloud", () => {
    const calendarios = parsearPropfindCalendars(PROPFIND_RESPUESTA_ICLOUD);
    expect(calendarios.length).toBe(2);
    expect(calendarios[0].name).toBe("Home");
    expect(calendarios[0].color).toBe("#007AFF");
    expect(calendarios[1].name).toBe("Work");
  });

  it("parsearCalendarQuery extrae eventos con ETag e iCalendar", () => {
    const eventos = parsearCalendarQuery(CALENDAR_QUERY_RESPUESTA);
    expect(eventos.length).toBe(2);
    expect(eventos[0]).toMatchObject({
      id: "abc123.ics",
      href: "/remote.php/dav/calendars/usuario/personal/abc123.ics",
      etag: '"etag-abc123"',
    });
    expect(eventos[0].ics).toContain("Reunión de proyecto");
    expect(eventos[1].ics).toContain("Navidad");
  });
});

describe("descubrirCalendarios", () => {
  it("descubre calendarios con transporte mock (Nextcloud)", async () => {
    const transport = crearTransporteMock(
      new Map([
        [
          "PROPFIND:https://caldav.example.com/remote.php/dav/.well-known/caldav",
          { status: 207, headers: {}, body: PROPFIND_RESPUESTA_NEXTCLOUD },
        ],
      ])
    );
    const calendarios = await descubrirCalendarios(CREDENTIALS, transport);
    expect(calendarios.length).toBe(2);
    expect(calendarios[0].name).toBe("Personal");
  });

  it("lanza CalDavError en 401", async () => {
    const transport = crearTransporteMock(
      new Map([
        [
          "PROPFIND:https://caldav.example.com/remote.php/dav/.well-known/caldav",
          { status: 401, headers: {}, body: "Unauthorized" },
        ],
      ])
    );
    await expect(descubrirCalendarios(CREDENTIALS, transport)).rejects.toThrow(CalDavError);
  });

  it("lanza CalDavError en host privado", async () => {
    const credsPrivado = { ...CREDENTIALS, url: "http://localhost:8080/dav/" };
    const transport = crearTransporteFetch();
    await expect(descubrirCalendarios(credsPrivado, transport)).rejects.toThrow(CalDavError);
  });
});

describe("listarEventos", () => {
  const VENTANA: VentanaFechas = { desde: "2026-12-20", hasta: "2026-12-27" };
  const CALENDAR_URL = "https://caldav.example.com/remote.php/dav/calendars/usuario/personal/";

  it("lista eventos en ventana con transporte mock", async () => {
    const transport = crearTransporteMock(
      new Map([
        [
          `REPORT:${CALENDAR_URL}`,
          { status: 207, headers: {}, body: CALENDAR_QUERY_RESPUESTA },
        ],
      ])
    );
    const eventos = await listarEventos(CALENDAR_URL, CREDENTIALS, VENTANA, transport);
    expect(eventos.length).toBe(2);
    expect(eventos[0].ics).toContain("Reunión de proyecto");
  });

  it("lanza CalDavError en 404", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`REPORT:${CALENDAR_URL}`, { status: 404, headers: {}, body: "Not Found" }],
      ])
    );
    await expect(listarEventos(CALENDAR_URL, CREDENTIALS, VENTANA, transport)).rejects.toThrow(CalDavError);
  });
});

describe("crearEvento", () => {
  const CALENDAR_URL = "https://caldav.example.com/remote.php/dav/calendars/usuario/personal/";
  const ICS_EVENTO = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//StarSeed OS//Sincrómetro//ES
BEGIN:VEVENT
UID:nuevo-evento-123
DTSTART:20261220T150000Z
DTEND:20261220T163000Z
SUMMARY:Nuevo evento
DESCRIPTION:Creado desde test
END:VEVENT
END:VCALENDAR`;

  it("crea evento y devuelve href y etag", async () => {
    const transport = crearTransporteMock(
      new Map([
        [
          `PUT:${CALENDAR_URL}nuevo-evento-123.ics`,
          { status: 201, headers: { etag: '"etag-nuevo-123"' }, body: "" },
        ],
      ])
    );
    const resultado = await crearEvento(CALENDAR_URL, CREDENTIALS, ICS_EVENTO, transport);
    expect(resultado.href).toContain("nuevo-evento-123.ics");
    expect(resultado.etag).toBe("etag-nuevo-123");
  });

  it("lanza CalDavError en 409 (conflicto)", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`PUT:${CALENDAR_URL}nuevo-evento-123.ics`, { status: 409, headers: {}, body: "Conflict" }],
      ])
    );
    await expect(crearEvento(CALENDAR_URL, CREDENTIALS, ICS_EVENTO, transport)).rejects.toThrow(CalDavError);
  });
});

describe("actualizarEvento", () => {
  const EVENT_URL = "https://caldav.example.com/remote.php/dav/calendars/usuario/personal/abc123.ics";
  const ICS_ACTUALIZADO = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//StarSeed OS//Sincrómetro//ES
BEGIN:VEVENT
UID:abc123
DTSTART:20261220T160000Z
DTEND:20261220T173000Z
SUMMARY:Reunión actualizada
END:VEVENT
END:VCALENDAR`;

  it("actualiza evento con ETag y devuelve nuevo ETag", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`PUT:${EVENT_URL}`, { status: 200, headers: { etag: '"etag-nuevo-456"' }, body: "" }],
      ])
    );
    const nuevoEtag = await actualizarEvento(EVENT_URL, CREDENTIALS, ICS_ACTUALIZADO, "etag-abc123", transport);
    expect(nuevoEtag).toBe("etag-nuevo-456");
  });

  it("lanza CalDavError en 412 (precondition failed)", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`PUT:${EVENT_URL}`, { status: 412, headers: {}, body: "Precondition Failed" }],
      ])
    );
    await expect(actualizarEvento(EVENT_URL, CREDENTIALS, ICS_ACTUALIZADO, "etag-viejo", transport)).rejects.toThrow(CalDavError);
  });
});

describe("borrarEvento", () => {
  const EVENT_URL = "https://caldav.example.com/remote.php/dav/calendars/usuario/personal/abc123.ics";

  it("borra evento con ETag", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`DELETE:${EVENT_URL}`, { status: 204, headers: {}, body: "" }],
      ])
    );
    await expect(borrarEvento(EVENT_URL, CREDENTIALS, "etag-abc123", transport)).resolves.toBeUndefined();
  });

  it("no lanza en 404 (ya borrado)", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`DELETE:${EVENT_URL}`, { status: 404, headers: {}, body: "Not Found" }],
      ])
    );
    await expect(borrarEvento(EVENT_URL, CREDENTIALS, "etag-abc123", transport)).resolves.toBeUndefined();
  });

  it("lanza CalDavError en 412", async () => {
    const transport = crearTransporteMock(
      new Map([
        [`DELETE:${EVENT_URL}`, { status: 412, headers: {}, body: "Precondition Failed" }],
      ])
    );
    await expect(borrarEvento(EVENT_URL, CREDENTIALS, "etag-viejo", transport)).rejects.toThrow(CalDavError);
  });
});

describe("transporte doble: fetch real vs mock", () => {
  it("crearTransporteFetch devuelve transporte con fetch", () => {
    const transport = crearTransporteFetch();
    expect(typeof transport.request).toBe("function");
  });

  it("mismo test pasa con transporte mock y con transporte fetch (simulado)", async () => {
    const VENTANA: VentanaFechas = { desde: "2026-12-20", hasta: "2026-12-27" };
    const CALENDAR_URL = "https://caldav.example.com/remote.php/dav/calendars/usuario/personal/";

    const transportMock = crearTransporteMock(
      new Map([
        [`REPORT:${CALENDAR_URL}`, { status: 207, headers: {}, body: CALENDAR_QUERY_RESPUESTA }],
      ])
    );

    const eventosMock = await listarEventos(CALENDAR_URL, CREDENTIALS, VENTANA, transportMock);
    expect(eventosMock.length).toBe(2);

    const transportFetch = crearTransporteFetch();
    const originalFetch = global.fetch;
    const mockFetch = vi.fn().mockResolvedValue({
      status: 207,
      headers: new Map(),
      text: () => Promise.resolve(CALENDAR_QUERY_RESPUESTA),
    });
    global.fetch = mockFetch;

    try {
      const eventosFetch = await listarEventos(CALENDAR_URL, CREDENTIALS, VENTANA, transportFetch);
      expect(eventosFetch.length).toBe(2);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("credenciales desde bóveda (conector)", () => {
  it("CalDavCredentials se construye desde campos de conector", () => {
    const campos = {
      url: "https://caldav.example.com/dav/",
      username: "user@test.com",
      password: "secret",
    };
    const creds: CalDavCredentials = {
      url: campos.url,
      username: campos.username,
      password: campos.password,
    };
    expect(creds.url).toBe(campos.url);
    expect(creds.username).toBe(campos.username);
    expect(creds.password).toBe(campos.password);
  });
});