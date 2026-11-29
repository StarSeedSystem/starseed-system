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

const ofertaActiva = (p: Partial<OfertaCapacidadAlmacen> = {}) =>
  crearOfertaAlmacen({ cuentaId: "cuenta-1", activa: true, bytesOfrecidos: 50_000_000_000, ...p });

describe("crearFichaNodo · oferta de almacenamiento (ALC1125F)", () => {
  it("incluye la oferta activa ya saneada y omite la apagada", () => {
    const con = crearFichaNodo({ nodoId: "n1", medio: "linux", ofertaAlmacen: ofertaActiva({ ambito: "publica" }) });
    expect(con.ofertaAlmacen?.activa).toBe(true);
    expect(con.ofertaAlmacen?.ambito).toBe("publica");
    const sin = crearFichaNodo({
      nodoId: "n2",
      medio: "linux",
      ofertaAlmacen: crearOfertaAlmacen({ cuentaId: "c", activa: false, bytesOfrecidos: 10 }),
    });
    expect(sin.ofertaAlmacen).toBeUndefined();
    expect(crearFichaNodo({ nodoId: "n3", medio: "linux" }).ofertaAlmacen).toBeUndefined();
  });

  it("no enciende sin dueño ni amplía el público sin identificador", () => {
    const sinDueno = crearFichaNodo({
      nodoId: "n4",
      medio: "mac",
      ofertaAlmacen: { activa: true, cuentaId: "", ambito: "publica", bytesOfrecidos: 100, topeBytes: 100, cuando: "siempre" },
    });
    expect(sinDueno.ofertaAlmacen).toBeUndefined();
    const grupo = crearFichaNodo({ nodoId: "n5", medio: "mac", ofertaAlmacen: ofertaActiva({ ambito: "grupo" }) });
    expect(grupo.ofertaAlmacen?.ambito).toBe("privada");
  });
});

describe("fichaCompacta · anuncia la oferta de almacén", () => {
  it("añade el público y los GB disponibles dentro del tope de bytes", () => {
    const ficha = crearFichaNodo({
      nodoId: "nodo-oferta",
      medio: "linux",
      ofertaAlmacen: ofertaActiva({ ambito: "grupo", grupoId: "g1", bytesOfrecidos: 5_000_000_000, topeBytes: 5_000_000_000 }),
    });
    const linea = fichaCompacta(ficha, AHORA);
    expect(linea).toContain("|og5");
    expect(new TextEncoder().encode(linea).length).toBeLessThanOrEqual(FICHA_COMPACTA_MAX_BYTES);
  });

  it("usa un código por ámbito", () => {
    const linea = (p: Partial<OfertaCapacidadAlmacen>) =>
      fichaCompacta(
        crearFichaNodo({
          nodoId: "n",
          medio: "mac",
          ofertaAlmacen: ofertaActiva({ ...p, bytesOfrecidos: 2_000_000_000, topeBytes: 2_000_000_000 }),
        }),
        AHORA,
      );
    expect(linea({ ambito: "privada" })).toContain("|op2");
    expect(linea({ ambito: "grupo", grupoId: "g" })).toContain("|og2");
    expect(linea({ ambito: "comunidad", comunidadId: "c" })).toContain("|om2");
    expect(linea({ ambito: "publica" })).toContain("|ou2");
  });

  it("no anuncia una oferta vencida ni agotada", () => {
    const ventana = crearFichaNodo({
      nodoId: "v",
      medio: "linux",
      ofertaAlmacen: ofertaActiva({ cuando: "ventana", desdeMs: 100, hastaMs: 200 }),
    });
    expect(fichaCompacta(ventana, 201)).not.toContain("|op");
    expect(fichaCompacta(ventana, 150)).toContain("|op50");
    const agotada = crearFichaNodo({ nodoId: "a", medio: "linux", ofertaAlmacen: ofertaActiva({ bytesOfrecidos: 0 }) });
    expect(fichaCompacta(agotada, AHORA)).not.toContain("|op");
  });
});

describe("resumenRed · nodos que ofrecen almacén", () => {
  it("cuenta solo las ofertas vigentes con capacidad", () => {
    const activa = crearFichaNodo({ nodoId: "r1", medio: "linux", ofertaAlmacen: ofertaActiva() });
    const apagada = crearFichaNodo({ nodoId: "r2", medio: "linux" });
    const ventana = crearFichaNodo({
      nodoId: "r3",
      medio: "linux",
      ofertaAlmacen: ofertaActiva({ cuando: "ventana", desdeMs: 100, hastaMs: 200 }),
    });
    expect(resumenRed([activa, apagada], AHORA).conAlmacen).toBe(1);
    expect(resumenRed([activa, apagada, ventana], 201).conAlmacen).toBe(1);
    expect(resumenRed([activa, apagada, ventana], 150).conAlmacen).toBe(2);
  });
});
