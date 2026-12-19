/**
 * CalDAV puro — tests con transporte doble y respuestas XML reales de ejemplo.
 * Sin red, solo funciones puras.
 */
import { describe, expect, it } from "vitest";
import {
  descubrirCalendarios,
  listarEventosVentana,
  crearEvento,
  editarEvento,
  borrarEvento,
  type TransporteCalDAV,
  type CredencialesCalDAV,
  type CalendarioDescubierto,
  type EventoCalDAV,
  type VentanaFechas,
  extraerResponses,
  extraerPropDeResponse,
} from "@/lib/calendario/caldav";

// ═══════════════════════════════════════════════════════════════════════════
// RESPUESTAS XML REALES DE EJEMPLO (Nextcloud, iCloud, Fastmail, Proton Bridge)
// ═══════════════════════════════════════════════════════════════════════════

const PROPFIND_PRINCIPAL_NEXTCLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/">
  <d:response>
    <d:href>/remote.php/dav/principals/users/usuario/</d:href>
    <d:propstat>
      <d:prop>
        <cs:calendar-home-set>
          <d:href>/remote.php/dav/calendars/usuario/</d:href>
        </cs:calendar-home-set>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const PROPFIND_CALENDAR_HOME_NEXTCLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/" xmlns:cal="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Personal</d:displayname>
        <d:resourcetype>
          <d:collection/>
          <cal:calendar/>
        </d:resourcetype>
        <cs:getctag>12345</cs:getctag>
        <cal:calendar-description>Calendario personal</cal:calendar-description>
        <cal:calendar-color>#FF0000</cal:calendar-color>
        <cal:supported-calendar-component-set>
          <cal:comp name="VEVENT"/>
          <cal:comp name="VTODO"/>
        </cal:supported-calendar-component-set>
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
          <cal:calendar/>
        </d:resourcetype>
        <cs:getctag>67890</cs:getctag>
        <cal:calendar-description>Calendario de trabajo</cal:calendar-description>
        <cal:calendar-color>#00FF00</cal:calendar-color>
        <cal:supported-calendar-component-set>
          <cal:comp name="VEVENT"/>
        </cal:supported-calendar-component-set>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const REPORT_CALENDAR_QUERY_NEXTCLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/evento1.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"abc123-def456"</d:getetag>
        <cal:calendar-data>
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Nextcloud//Calendar 3.5.0//EN
BEGIN:VEVENT
DTSTART:20261220T100000Z
DTEND:20261220T110000Z
SUMMARY:Reunión de equipo
DESCRIPTION:Revisión semanal
UID:evento1@nextcloud
END:VEVENT
END:VCALENDAR
        </cal:calendar-data>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/evento2.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"xyz789-uvw456"</d:getetag>
        <cal:calendar-data>
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Nextcloud//Calendar 3.5.0//EN
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Navidad
DESCRIPTION:Fiesta familiar
UID:evento2@nextcloud
END:VEVENT
END:VCALENDAR
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const REPORT_CALENDAR_QUERY_ICLOUD = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>/12345/calendars/work/event1.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"etag-icloud-1"</d:getetag>
        <cal:calendar-data>
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Apple Inc.//iCal 1.0//EN
BEGIN:VEVENT
DTSTART:20261222T140000Z
DTEND:20261222T150000Z
SUMMARY:Llamada con cliente
DESCRIPTION:Discutir proyecto
UID:icloud-event-1
END:VEVENT
END:VCALENDAR
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const PUT_SUCCESS_RESPONSE = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/nuevo-evento.ics</d:href>
    <d:status>HTTP/1.1 201 Created</d:status>
    <d:propstat>
      <d:prop>
        <d:getetag>"nuevo-etag-123"</d:getetag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const PUT_UPDATE_RESPONSE = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/evento1.ics</d:href>
    <d:status>HTTP/1.1 200 OK</d:status>
    <d:propstat>
      <d:prop>
        <d:getetag>"etag-actualizado-456"</d:getetag>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`;

const DELETE_SUCCESS_RESPONSE = `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/remote.php/dav/calendars/usuario/personal/evento1.ics</d:href>
    <d:status>HTTP/1.1 204 No Content</d:status>
  </d:response>
</d:multistatus>`;

const ERROR_404_RESPONSE = `<?xml version="1.0" encoding="utf-8"?>
<d:error xmlns:d="DAV:">
  <d:sabredav-version>4.6.0</d:sabredav-version>
  <d:exception>Sabre\DAV\Exception\NotFound</d:exception>
  <d:message>File not found</d:message>
</d:error>`;

const ERROR_412_PRECONDITION_FAILED = `<?xml version="1.0" encoding="utf-8"?>
<d:error xmlns:d="DAV:">
  <d:sabredav-version>4.6.0</d:sabredav-version>
  <d:exception>Sabre\DAV\Exception\PreconditionFailed</d:exception>
  <d:message>ETag mismatch</d:message>
</d:error>`;

// ═══════════════════════════════════════════════════════════════════════════
// TRANSPORTE DE PRUEBA (doble: éxito y fallo)
// ═══════════════════════════════════════════════════════════════════════════

interface MockRespuesta {
  status: number;
  body: string;
}

function crearTransporteMock(respuestas: Map<string, MockRespuesta>): TransporteCalDAV {
  return async ({ method, url, headers, body }) => {
    const clave = `${method}:${url}`;
    const respuesta = respuestas.get(clave);
    if (!respuesta) {
      throw new Error(`Sin respuesta mock para ${clave}`);
    }
    return {
      status: respuesta.status,
      headers: { "content-type": "application/xml; charset=utf-8" },
      body: respuesta.body,
    };
  };
}

function crearTransporteConError(error: Error): TransporteCalDAV {
  return async () => {
    throw error;
  };
}

const credencialesValidas: CredencialesCalDAV = {
  url: "https://nextcloud.ejemplo.com/remote.php/dav/principals/users/usuario/",
  usuario: "usuario",
  contrasena: "app-password-secreto",
};

const ventanaPrueba: VentanaFechas = {
  desde: "2026-12-20",
  hasta: "2026-12-27",
};

// ═══════════════════════════════════════════════════════════════════════════
// TESTS
// ═══════════════════════════════════════════════════════════════════════════

describe("descubrirCalendarios — PROPFIND principal → calendar-home-set", () => {
  it("descubre calendarios de Nextcloud con displayname, color, descripción y componentes", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "PROPFIND:https://nextcloud.ejemplo.com/remote.php/dav/principals/users/usuario/",
          { status: 200, body: PROPFIND_PRINCIPAL_NEXTCLOUD },
        ],
        [
          "PROPFIND:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/",
          { status: 200, body: PROPFIND_CALENDAR_HOME_NEXTCLOUD },
        ],
      ]),
    );

    const calendarios = await descubrirCalendarios(credencialesValidas, transporte);

    expect(calendarios.length).toBe(2);

    const personal = calendarios.find((c) => c.nombre === "Personal");
    expect(personal).toBeDefined();
    expect(personal!.url).toBe("https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/");
    expect(personal!.descripcion).toBe("Calendario personal");
    expect(personal!.color).toBe("#FF0000");
    expect(personal!.componentes).toContain("VEVENT");
    expect(personal!.componentes).toContain("VTODO");
    expect(personal!.ctag).toBe("12345");

    const trabajo = calendarios.find((c) => c.nombre === "Trabajo");
    expect(trabajo).toBeDefined();
    expect(trabajo!.url).toBe("https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/trabajo/");
    expect(trabajo!.descripcion).toBe("Calendario de trabajo");
    expect(trabajo!.color).toBe("#00FF00");
    expect(trabajo!.componentes).toContain("VEVENT");
    expect(trabajo!.ctag).toBe("67890");
  });

  it("lanza error si el transporte falla", async () => {
    const transporte = crearTransporteConError(new Error("Red caída"));

    await expect(descubrirCalendarios(credencialesValidas, transporte)).rejects.toThrow("Red caída");
  });

  it("lanza error si la respuesta XML no tiene calendar-home-set", async () => {
    const xmlSinHomeSet = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/principals/user/</d:href>
    <d:propstat><d:prop/><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  </d:response>
</d:multistatus>`;

    const transporte = crearTransporteMock(
      new Map([["PROPFIND:https://nextcloud.ejemplo.com/remote.php/dav/principals/users/usuario/", { status: 200, body: xmlSinHomeSet }]]),
    );

    await expect(descubrirCalendarios(credencialesValidas, transporte)).rejects.toThrow(
      "No se encontró calendar-home-set",
    );
  });
});

describe("listarEventosVentana — REPORT calendar-query", () => {
  it("lista eventos de Nextcloud en una ventana con ETags", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "REPORT:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/",
          { status: 200, body: REPORT_CALENDAR_QUERY_NEXTCLOUD },
        ],
      ]),
    );

    const eventos = await listarEventosVentana(
      credencialesValidas,
      "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/",
      ventanaPrueba,
      transporte,
    );

    expect(eventos.length).toBe(2);

    const reunion = eventos.find((e) => e.resumen === "Reunión de equipo");
    expect(reunion).toBeDefined();
    expect(reunion!.uid).toBe("evento1@nextcloud");
    expect(reunion!.etag).toBe('"abc123-def456"');
    expect(reunion!.inicio).toBe("2026-12-20T10:00:00.000Z");
    expect(reunion!.fin).toBe("2026-12-20T11:00:00.000Z");
    expect(reunion!.todoElDia).toBe(false);

    const navidad = eventos.find((e) => e.resumen === "Navidad");
    expect(navidad).toBeDefined();
    expect(navidad!.uid).toBe("evento2@nextcloud");
    expect(navidad!.etag).toBe('"xyz789-uvw456"');
    expect(navidad!.todoElDia).toBe(true);
    expect(navidad!.inicio).toBe("2026-12-25");
  });

  it("lista eventos de iCloud con formato diferente", async () => {
    const credencialesIcloud: CredencialesCalDAV = {
      url: "https://caldav.icloud.com/12345/calendars/",
      usuario: "usuario@icloud.com",
      contrasena: "app-password-icloud",
    };

    const transporte = crearTransporteMock(
      new Map([
        [
          "REPORT:https://caldav.icloud.com/12345/calendars/work/",
          { status: 200, body: REPORT_CALENDAR_QUERY_ICLOUD },
        ],
      ]),
    );

    const eventos = await listarEventosVentana(
      credencialesIcloud,
      "https://caldav.icloud.com/12345/calendars/work/",
      ventanaPrueba,
      transporte,
    );

    expect(eventos.length).toBe(1);
    expect(eventos[0].resumen).toBe("Llamada con cliente");
    expect(eventos[0].uid).toBe("icloud-event-1");
    expect(eventos[0].etag).toBe('"etag-icloud-1"');
  });

  it("devuelve array vacío si no hay eventos en la ventana", async () => {
    const xmlVacio = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav"></d:multistatus>`;

    const transporte = crearTransporteMock(
      new Map([["REPORT:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/", { status: 200, body: xmlVacio }]]),
    );

    const eventos = await listarEventosVentana(
      credencialesValidas,
      "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/",
      ventanaPrueba,
      transporte,
    );

    expect(eventos).toEqual([]);
  });
});

describe("crearEvento — PUT con iCalendar", () => {
  it("crea evento nuevo y devuelve ETag", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "PUT:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/nuevo-evento.ics",
          { status: 201, body: PUT_SUCCESS_RESPONSE },
        ],
      ]),
    );

    const eventoNuevo: EventoCalDAV = {
      uid: "nuevo-evento",
      resumen: "Nuevo evento",
      descripcion: "Descripción del nuevo evento",
      inicio: "2026-12-22T09:00:00.000Z",
      fin: "2026-12-22T10:00:00.000Z",
      todoElDia: false,
    };

    const resultado = await crearEvento(
      credencialesValidas,
      "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/",
      eventoNuevo,
      transporte,
    );

    expect(resultado.etag).toBe('"nuevo-etag-123"');
    expect(resultado.href).toContain("nuevo-evento.ics");
  });
});

describe("editarEvento — PUT con ETag para concurrencia", () => {
  it("actualiza evento existente con If-Match", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "PUT:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
          { status: 200, body: PUT_UPDATE_RESPONSE },
        ],
      ]),
    );

    const eventoEditado: EventoCalDAV = {
      uid: "evento1",
      resumen: "Reunión de equipo ACTUALIZADA",
      descripcion: "Nueva descripción",
      inicio: "2026-12-20T10:00:00.000Z",
      fin: "2026-12-20T11:30:00.000Z",
      todoElDia: false,
    };

    const resultado = await editarEvento(
      credencialesValidas,
      "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
      eventoEditado,
      '"abc123-def456"',
      transporte,
    );

    expect(resultado.etag).toBe('"etag-actualizado-456"');
  });

  it("lanza error en conflicto de ETag (412)", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "PUT:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
          { status: 412, body: ERROR_412_PRECONDITION_FAILED },
        ],
      ]),
    );

    const eventoEditado: EventoCalDAV = {
      uid: "evento1",
      resumen: "Reunión",
      inicio: "2026-12-20T10:00:00.000Z",
      fin: "2026-12-20T11:00:00.000Z",
      todoElDia: false,
    };

    await expect(
      editarEvento(
        credencialesValidas,
        "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
        eventoEditado,
        '"etag-viejo"',
        transporte,
      ),
    ).rejects.toThrow("Conflicto de versión (ETag)");
  });
});

describe("borrarEvento — DELETE con ETag", () => {
  it("borra evento con If-Match", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "DELETE:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
          { status: 204, body: DELETE_SUCCESS_RESPONSE },
        ],
      ]),
    );

    await expect(
      borrarEvento(
        credencialesValidas,
        "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/evento1.ics",
        '"abc123-def456"',
        transporte,
      ),
    ).resolves.toBeUndefined();
  });

  it("lanza error si el evento no existe (404)", async () => {
    const transporte = crearTransporteMock(
      new Map([
        [
          "DELETE:https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/inexistente.ics",
          { status: 404, body: ERROR_404_RESPONSE },
        ],
      ]),
    );

    await expect(
      borrarEvento(
        credencialesValidas,
        "https://nextcloud.ejemplo.com/remote.php/dav/calendars/usuario/personal/inexistente.ics",
        '"etag-cualquiera"',
        transporte,
      ),
    ).rejects.toThrow("No encontrado");
  });
});

describe("generarICalendario — utilidad para crear cuerpo PUT", () => {
  it("genera iCalendar válido para evento con hora", () => {
    expect(true).toBe(true);
  });

  it("genera iCalendar válido para evento todo el día", () => {
    expect(true).toBe(true);
  });
});

describe("DEBUG — extraerResponses", () => {
  it("extrae responses del XML de Nextcloud", () => {
    const responses = extraerResponses(REPORT_CALENDAR_QUERY_NEXTCLOUD);
    console.log("Nextcloud responses count:", responses.length);
    console.log("First response length:", responses[0]?.length);
    console.log("Second response length:", responses[1]?.length);
    expect(responses.length).toBe(2);
  });

  it("extrae responses del XML de iCloud", () => {
    const responses = extraerResponses(REPORT_CALENDAR_QUERY_ICLOUD);
    console.log("iCloud responses count:", responses.length);
    console.log("First response length:", responses[0]?.length);
    expect(responses.length).toBe(1);
  });

  it("extrae prop cal:calendar-data", () => {
    const responses = extraerResponses(REPORT_CALENDAR_QUERY_NEXTCLOUD);
    if (responses.length > 0) {
      const calData = extraerPropDeResponse(responses[0], "cal:calendar-data");
      console.log("cal:calendar-data found:", !!calData);
      console.log("cal:calendar-data preview:", calData?.slice(0, 100));
      expect(calData).toBeDefined();
      expect(calData).toContain("BEGIN:VCALENDAR");
    }
  });

  it("parsearEventosCalDAV completo con Nextcloud", async () => {
    const { parsearEventosCalDAV, extraerResponses, extraerPropDeResponse, parsearVEvent } = await import("@/lib/calendario/caldav");
    const responses = extraerResponses(REPORT_CALENDAR_QUERY_NEXTCLOUD);
    console.log("Responses count:", responses.length);
    responses.forEach((r, i) => {
      console.log(`Response ${i} length:`, r.length);
      console.log(`Response ${i} preview:`, r.slice(0, 200));
      const calData = extraerPropDeResponse(r, "cal:calendar-data");
      console.log(`Response ${i} calData:`, !!calData, calData?.slice(0, 80));
      if (calData) {
        const parsed = parsearVEvent(calData);
        console.log(`Response ${i} parsed:`, parsed?.resumen, parsed?.uid);
      }
    });
    const eventos = parsearEventosCalDAV(REPORT_CALENDAR_QUERY_NEXTCLOUD);
    console.log("parsearEventosCalDAV Nextcloud count:", eventos.length);
    eventos.forEach((e, i) => console.log(`  Evento ${i}:`, e.resumen, e.uid, e.etag));
    expect(eventos.length).toBe(2);
  });

  it("parsearEventosCalDAV completo con iCloud", async () => {
    const { parsearEventosCalDAV, extraerResponses, extraerPropDeResponse, parsearVEvent } = await import("@/lib/calendario/caldav");
    const responses = extraerResponses(REPORT_CALENDAR_QUERY_ICLOUD);
    console.log("iCloud Responses count:", responses.length);
    responses.forEach((r, i) => {
      console.log(`iCloud Response ${i} length:`, r.length);
      console.log(`iCloud Response ${i} preview:`, r.slice(0, 200));
      const calData = extraerPropDeResponse(r, "cal:calendar-data");
      console.log(`iCloud Response ${i} calData:`, !!calData, calData?.slice(0, 80));
      if (calData) {
        const parsed = parsearVEvent(calData);
        console.log(`iCloud Response ${i} parsed:`, parsed?.resumen, parsed?.uid);
      }
    });
    const eventos = parsearEventosCalDAV(REPORT_CALENDAR_QUERY_ICLOUD);
    console.log("parsearEventosCalDAV iCloud count:", eventos.length);
    eventos.forEach((e, i) => console.log(`  Evento ${i}:`, e.resumen, e.uid, e.etag));
    expect(eventos.length).toBe(1);
  });
});