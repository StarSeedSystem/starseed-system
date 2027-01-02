import { describe, it, expect } from "vitest";
import {
  anunciar,
  crearFichaNodo,
  elegirDeliberador,
  elegirViaRadio,
  elegirReflejo,
  fichaCompacta,
  FICHA_COMPACTA_MAX_BYTES,
  filtrarPorPrivacidad,
  iniciarPublicacionCapacidades,
  permitePrivacidad,
  resumenRed,
  type CapacidadesNodo,
  type DatosFichaNodo,
} from "../capacidades-nodo";
import { selectDeliberatorNode, selectReflejoNode } from "../lan-sync";
import { resolveNetworkCapacities } from "@/ai/astraura/router";
import { crearOfertaAlmacen, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";

const AHORA = 1000000;

const nodoNavegador: CapacidadesNodo = {
  nodoId: "nodo-nav", medio: "navegador", needle: { version: "3.0.0", adaptador: "sha-256-a1" },
  bitnet: null, jev: false, ramLibreMb: 512, cpu: 20, t: AHORA,
};

const nodoMac: CapacidadesNodo = {
  nodoId: "nodo-mac", medio: "mac", needle: { version: "3.0.0", adaptador: "sha-256-a2" },
  bitnet: { tokPorS: 9.5, ctx: 2048, ocupado: true }, jev: true, ramLibreMb: 4096, cpu: 85, t: AHORA,
};

const nodoNube: CapacidadesNodo = {
  nodoId: "nodo-nube", medio: "nube", needle: { version: "3.1.0", adaptador: "sha-256-a3" },
  bitnet: { tokPorS: 25.0, ctx: 4096, ocupado: false }, jev: true, ramLibreMb: 8192, cpu: 15, t: AHORA,
};

const nodoViejo: CapacidadesNodo = {
  nodoId: "nodo-viejo", medio: "linux", needle: { version: "2.0.0" },
  bitnet: { tokPorS: 30.0, ctx: 4096, ocupado: false }, jev: false, ramLibreMb: 2048, cpu: 10, t: AHORA - 70000,
};

const nodoAndroid: CapacidadesNodo = {
  nodoId: "nodo-android", medio: "android", needle: null, bitnet: null, jev: false,
  ramLibreMb: 256, cpu: 50, t: AHORA,
};

const fixtureCincoNodos: CapacidadesNodo[] = [
  nodoNavegador,
  nodoMac,
  nodoNube,
  nodoViejo,
  nodoAndroid,
];

describe("capacidades-nodo", () => {
  it("anunciar genera el mensaje correcto para el bus de la mesh", () => {
    const msg = anunciar(nodoNube);
    expect(msg.tema).toBe("astraura/capacidades");
    expect(msg.origen).toBe("nodo-nube");
    expect(msg.payload).toEqual(nodoNube);
    expect(msg.t).toBe(AHORA);
  });

  it("elegirDeliberador selecciona el nodo con BitNet libre y latido < 60s", () => {
    const deliberador = elegirDeliberador(fixtureCincoNodos, AHORA);
    expect(deliberador).not.toBeNull();
    expect(deliberador?.nodoId).toBe("nodo-nube");
  });

  it("elegirDeliberador devuelve null si no hay candidato con BitNet libre o latido reciente", () => {
    const resultado = elegirDeliberador([nodoNavegador, nodoMac, nodoAndroid], AHORA);
    expect(resultado).toBeNull();
  });

  it("elegirReflejo prefiere el propio nodo si tiene Needle", () => {
    const reflejoPropio = elegirReflejo(fixtureCincoNodos, "nodo-nav");
    expect(reflejoPropio?.nodoId).toBe("nodo-nav");
  });

  it("elegirReflejo selecciona el más cercano con Needle si el propio no tiene Needle", () => {
    const reflejoCercano = elegirReflejo(fixtureCincoNodos, "nodo-android");
    expect(reflejoCercano).not.toBeNull();
    expect(reflejoCercano?.needle).not.toBeNull();
    expect(reflejoCercano?.nodoId).toBe("nodo-mac");
  });

  it("resumenRed calcula métricas de la red correctamente", () => {
    const resumen = resumenRed(fixtureCincoNodos);
    expect(resumen.nodos).toBe(5);
    expect(resumen.conNeedle).toBe(4);
    expect(resumen.conBitnet).toBe(3);
    expect(resumen.conJev).toBe(2);
    expect(resumen.adaptadorMasNuevo).toBe("sha-256-a3");
  });

  it("conecta con lan-sync y router para resolver deliberador y reflejo", () => {
    expect(selectDeliberatorNode(fixtureCincoNodos, AHORA)?.nodoId).toBe("nodo-nube");
    expect(selectReflejoNode(fixtureCincoNodos, "nodo-nav")?.nodoId).toBe("nodo-nav");

    const res = resolveNetworkCapacities({ kind: "reasoning", needsVision: false, chars: 10, difficulty: 0.5 }, fixtureCincoNodos, AHORA);
    expect(res.deliberador?.nodoId).toBe("nodo-nube");
  });
});

describe("crearFichaNodo · campos nuevos discoLibreGb y almacen", () => {
  it("incluye discoLibreGb y almacen cuando están presentes", () => {
    const entrada: DatosFichaNodo = {
      nodoId: "test-nodo-1",
      medio: "mac",
      discoLibreGb: 256,
      almacen: ["/mnt/data", "/home/user"],
    };
    const ficha = crearFichaNodo(entrada);
    expect(ficha.discoLibreGb).toBe(256);
    expect(ficha.almacen).toEqual(["/mnt/data", "/home/user"]);
  });

  it("omite discoLibreGb y almacen cuando no están presentes (compatibilidad hacia atrás)", () => {
    const entrada: DatosFichaNodo = {
      nodoId: "test-nodo-2",
      medio: "linux",
    };
    const ficha = crearFichaNodo(entrada);
    expect(ficha.discoLibreGb).toBeUndefined();
    expect(ficha.almacen).toBeUndefined();
  });

  it("permite discoLibreGb null explícito", () => {
    const entrada: DatosFichaNodo = {
      nodoId: "test-nodo-3",
      medio: "nube",
      discoLibreGb: null,
      almacen: [],
    };
    const ficha = crearFichaNodo(entrada);
    expect(ficha.discoLibreGb).toBeNull();
    expect(ficha.almacen).toEqual([]);
  });

  it("mantiene los campos existentes intactos", () => {
    const entrada: DatosFichaNodo = {
      nodoId: "test-nodo-4",
      medio: "android",
      ramLibreMb: 4096,
      cpu: 15,
      jev: true,
      discoLibreGb: 128,
      almacen: ["/storage/emulated/0"],
    };
    const ficha = crearFichaNodo(entrada);
    expect(ficha.ramLibreMb).toBe(4096);
    expect(ficha.cpu).toBe(15);
    expect(ficha.jev).toBe(true);
    expect(ficha.discoLibreGb).toBe(128);
    expect(ficha.almacen).toEqual(["/storage/emulated/0"]);
  });
});

describe("ALC1125Fb · oferta de almacenamiento como señal de capa", () => {
  const AHORA_OFERTA = 10_000_000;
  const GB = 1_000_000_000;

  function ofertaActiva(extra: Partial<OfertaCapacidadAlmacen> = {}): OfertaCapacidadAlmacen {
    return crearOfertaAlmacen({
      activa: true,
      cuentaId: "cuenta-1",
      ambito: "publica",
      bytesOfrecidos: 5 * GB,
      topeBytes: 5 * GB,
      cuando: "siempre",
      ...extra,
    });
  }

  it("crearFichaNodo anuncia la oferta activa y la sanea", () => {
    const ficha = crearFichaNodo({ nodoId: "n-oferta", medio: "mac", ofertaAlmacen: ofertaActiva() });
    expect(ficha.ofertaAlmacen?.activa).toBe(true);
    expect(ficha.ofertaAlmacen?.ambito).toBe("publica");
    expect(ficha.ofertaAlmacen?.bytesOfrecidos).toBe(5 * GB);
  });

  it("crearFichaNodo no anuncia oferta apagada ni ausente (apagada por defecto)", () => {
    const sinOferta = crearFichaNodo({ nodoId: "n-sin", medio: "linux" });
    expect(sinOferta.ofertaAlmacen).toBeUndefined();

    const apagada = crearFichaNodo({
      nodoId: "n-apagada",
      medio: "linux",
      ofertaAlmacen: crearOfertaAlmacen({ activa: false, cuentaId: "c", bytesOfrecidos: 1 }),
    });
    expect(apagada.ofertaAlmacen).toBeUndefined();
  });

  it("fichaCompacta incluye el segmento o<ambito><GB> si la oferta está vigente", () => {
    const ficha = crearFichaNodo({ nodoId: "n-compacta", medio: "mac", ofertaAlmacen: ofertaActiva() });
    const linea = fichaCompacta(ficha);
    expect(linea).toContain("|ou5");
    expect(new TextEncoder().encode(linea).length).toBeLessThanOrEqual(FICHA_COMPACTA_MAX_BYTES);
  });

  it("fichaCompacta omite el segmento si la ventana de la oferta ya pasó", () => {
    const oferta = ofertaActiva({ cuando: "ventana", desdeMs: 1_000, hastaMs: 2_000 });
    const ficha = crearFichaNodo({ nodoId: "n-ventana", medio: "mac", ofertaAlmacen: oferta });
    expect(ficha.ofertaAlmacen).toBeDefined();
    expect(fichaCompacta(ficha)).not.toContain("|o");
  });

  it("fichaCompacta dice a quién va la oferta (privada, grupo, comunidad, pública)", () => {
    const privada = crearFichaNodo({ nodoId: "n-priv", medio: "mac", ofertaAlmacen: ofertaActiva({ ambito: "privada" }) });
    const grupo = crearFichaNodo({ nodoId: "n-grupo", medio: "mac", ofertaAlmacen: ofertaActiva({ ambito: "grupo", grupoId: "g-1" }) });
    const comunidad = crearFichaNodo({ nodoId: "n-com", medio: "mac", ofertaAlmacen: ofertaActiva({ ambito: "comunidad", comunidadId: "c-1" }) });
    expect(fichaCompacta(privada)).toContain("|op5");
    expect(fichaCompacta(grupo)).toContain("|og5");
    expect(fichaCompacta(comunidad)).toContain("|om5");
  });

  it("resumenRed cuenta conAlmacen solo las ofertas vigentes", () => {
    const vigente = crearFichaNodo({ nodoId: "n-v", medio: "mac", ofertaAlmacen: ofertaActiva() });
    const caducada = crearFichaNodo({
      nodoId: "n-c",
      medio: "linux",
      ofertaAlmacen: ofertaActiva({ cuando: "ventana", desdeMs: 1_000, hastaMs: 2_000 }),
    });
    const sinOferta = crearFichaNodo({ nodoId: "n-s", medio: "nube" });
    const resumen = resumenRed([vigente, caducada, sinOferta], AHORA_OFERTA);
    expect(resumen.conAlmacen).toBe(1);
  });
});

describe("elegirViaRadio", () => {
  const p = (os: string, mobile: boolean, webSerial: boolean, webBluetooth: boolean) => elegirViaRadio({ os, mobile, webSerial, webBluetooth });

  it("móvil con Bluetooth → ble; escritorio con serie → USB; sin nada → daemon", () => {
    expect(p("android", true, true, true).via).toBe("ble");
    expect(p("windows", false, true, true).via).toBe("serial");
    expect(p("linux", false, true, true).texto).toMatch(/meshtasticd/);
    expect(p("ios", true, false, false).via).toBe("daemon");
    expect(p("linux", false, false, false).texto).toMatch(/instala meshtasticd.*servidor web/);
    expect(p("linux", false, true, true).texto).toMatch(/servidor web/);
  });

  it("la guía de meshtasticd solo se enseña donde sirve", () => {
    expect(p("linux", false, true, true).guia).toBe(true);
    expect(p("ios", true, false, false).guia).toBe(true);
    expect(p("windows", false, true, true).guia).toBe(false);
    expect(p("android", true, true, true).guia).toBe(false);
  });
});
