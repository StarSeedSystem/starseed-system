import { describe, it, expect } from "vitest";
import {
  anunciar,
  crearFichaNodo,
  elegirDeliberador,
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
import { crearOfertaAlmacen } from "@/lib/almacenes/oferta";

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

const OFERTA_BASE = { cuentaId: "cuenta-1", activa: true, bytesOfrecidos: 50_000_000_000 };
const oferta = (p: Parameters<typeof crearOfertaAlmacen>[0] = {}) => crearOfertaAlmacen({ ...OFERTA_BASE, ...p });

describe("crearFichaNodo · oferta de almacenamiento como señal de capa", () => {
  it("nace apagada: sin oferta el campo no existe", () => {
    expect("ofertaAlmacen" in crearFichaNodo({ nodoId: "n1", medio: "mac" })).toBe(false);
  });

  it("una oferta apagada tampoco se anuncia", () => {
    const apagada = oferta({ activa: false });
    expect("ofertaAlmacen" in crearFichaNodo({ nodoId: "n2", medio: "linux", ofertaAlmacen: apagada })).toBe(false);
  });

  it("una oferta activa viaja normalizada con cuánto, a quién y con qué tope", () => {
    const ficha = crearFichaNodo({
      nodoId: "n3",
      medio: "mac",
      ofertaAlmacen: oferta({ ambito: "grupo", grupoId: "g1", bytesOfrecidos: 100, topeBytes: 60 }),
    });
    expect(ficha.ofertaAlmacen).toMatchObject({
      ambito: "grupo",
      grupoId: "g1",
      bytesOfrecidos: 60,
      topeBytes: 60,
      cuando: "siempre",
    });
  });

  it("nunca amplía el público sin identificador de grupo o comunidad", () => {
    const sinGrupo = crearFichaNodo({ nodoId: "n4", medio: "linux", ofertaAlmacen: oferta({ ambito: "grupo" }) });
    expect(sinGrupo.ofertaAlmacen?.ambito).toBe("privada");
  });
});

describe("fichaCompacta · la oferta cabe en la línea LoRa", () => {
  it("lleva el público y los GB disponibles", () => {
    const ficha = crearFichaNodo({ nodoId: "nodo-mac", medio: "mac", ofertaAlmacen: oferta({ ambito: "publica" }) });
    expect(fichaCompacta(ficha)).toContain("|ou50");
  });

  it("respeta la ventana con el reloj inyectado", () => {
    const vencida = crearFichaNodo({
      nodoId: "nodo-vencido",
      medio: "linux",
      ofertaAlmacen: oferta({ cuando: "ventana", desdeMs: 100, hastaMs: 200 }),
    });
    expect(fichaCompacta(vencida, 201)).not.toContain("|o");
    expect(fichaCompacta(vencida, 150)).toContain("|op50");
  });

  it("sigue cabiendo en 200 bytes aunque la ficha venga cargada", () => {
    const linea = fichaCompacta(
      crearFichaNodo({
        nodoId: "x".repeat(64),
        medio: "mac",
        capas: ["capa".repeat(20)],
        ofertaAlmacen: oferta({ ambito: "comunidad", comunidadId: "c1" }),
      }),
    );
    expect(new TextEncoder().encode(linea).length).toBeLessThanOrEqual(FICHA_COMPACTA_MAX_BYTES);
  });
});

describe("resumenRed · almacén ofrecido a la red", () => {
  it("cuenta solo ofertas vigentes y con capacidad disponible", () => {
    const activa = crearFichaNodo({ nodoId: "a", medio: "mac", ofertaAlmacen: oferta({ ambito: "publica" }) });
    const apagada = crearFichaNodo({ nodoId: "b", medio: "linux" });
    const vencida = crearFichaNodo({
      nodoId: "c",
      medio: "linux",
      ofertaAlmacen: oferta({ cuando: "ventana", desdeMs: 100, hastaMs: 200 }),
    });
    expect(resumenRed([activa, apagada]).conAlmacen).toBe(1);
    expect(resumenRed([activa, vencida], 201).conAlmacen).toBe(1);
    expect(resumenRed([vencida], 150).conAlmacen).toBe(1);
    expect(resumenRed([vencida], 201).conAlmacen).toBe(0);
  });
});
