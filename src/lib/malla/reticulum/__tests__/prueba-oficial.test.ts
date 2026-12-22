/**
 * Parte pura de la prueba manual con Reticulum oficial (DSM1222G). Aquí no se instala ni se arranca nada:
 * la prueba de verdad se lanza a mano (`deploy/reticulum/COMPATIBILIDAD.md`).
 */
import { describe, expect, it } from "vitest";
import { configurar, decidir, limpiar, versionesPedidas } from "../../../../../deploy/reticulum/prueba-oficial.mjs";

const bien = { ok: true, detalle: "2 saltos" };
const mal = { ok: false, detalle: "sin ruta" };

describe("decidir", () => {
  it("solo culpa a nuestro motor si el control con dos nodos oficiales funcionó", () => {
    expect(decidir(bien, mal)).toBe("incompatible");
    expect(decidir(mal, mal)).toBe("no concluyente");
  });
  it("es compatible cuando nuestro paquete llega", () => {
    expect(decidir(bien, bien)).toBe("compatible");
  });
  it("si lo nuestro llega y el control no, avisa de que el control falló", () => {
    expect(decidir(mal, bien)).toBe("compatible (el control falló)");
  });
});

describe("configurar", () => {
  it("el nodo intermedio reenvía y escucha solo en este aparato", () => {
    const c = configurar("nodo", 4242);
    expect(c).toContain("enable_transport = Yes");
    expect(c).toContain("listen_ip = 127.0.0.1");
    expect(c).toContain("listen_port = 4242");
  });
  it("los extremos no reenvían y nadie comparte instancia: si no, el control se saltaría el nodo", () => {
    const c = configurar("extremo", 4242);
    expect(c).toContain("enable_transport = No");
    expect(c).toContain("target_port = 4242");
    for (const papel of ["nodo", "extremo"] as const) expect(configurar(papel, 1)).toContain("share_instance = No");
  });
});

describe("versionesPedidas", () => {
  it("sin argumentos prueba las del encargo y la última", () => {
    expect(versionesPedidas([])).toEqual(["1.5.4", "1.5.7", "1.6.0", "ultima"]);
  });
  it("rechaza lo que no es una versión: acaba en una orden de pip", () => {
    expect(versionesPedidas(["1.6.2"])).toEqual(["1.6.2"]);
    expect(() => versionesPedidas(["--index-url=x"])).toThrow(/versión/);
  });
});

describe("limpiar", () => {
  it("quita las carpetas personales y se queda con el final del registro", () => {
    const r = limpiar("una\n/casa/ana/x falló\nfin\n", ["/casa/ana"], 2);
    expect(r).toBe("…/x falló\nfin");
  });
});
