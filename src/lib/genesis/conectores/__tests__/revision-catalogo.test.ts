import { describe, it, expect } from "vitest";
import { marcarRevision, contarEstados } from "../revision-catalogo";

const LIMITE = { rpm: 30, porDia: null, horasMes: null, almacenamientoGb: null, nota: "30 peticiones/min" };
const op = (id: string): import("../revision-catalogo").OpcionCatalogo => ({
  id, nombre: id, tipo: "proveedor", papeles: ["escritor"], gratis: LIMITE, requiereCuenta: false,
  enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "local", licencia: null, verificado: null, fuente: "prueba",
});

describe("marcarRevision", () => {
  it("sin fechas ni opciones devuelve filas con estado sin-verificar", () => {
    const filas = marcarRevision([], {}, "2026-01-01");
    expect(filas).toHaveLength(0);
    expect(contarEstados(filas)).toEqual({ alDia: 0, aRevisar: 0, sinVerificar: 0 });
  });

  it("sin fecha en mapping → sin-verificar, null, 'Sin verificar todavía.'", () => {
    const filas = marcarRevision([op("a")], {}, "2026-01-01");
    expect(filas).toHaveLength(1);
    const f = filas[0];
    expect(f.estado).toBe("sin-verificar");
    expect(f.verificado).toBeNull();
    expect(f.diasDesde).toBeNull();
    expect(f.texto).toBe("Sin verificar todavía.");
  });

  it("fecha futura respecto a hoy → sin-verificar, 'Fecha no válida.'", () => {
    const filas = marcarRevision([op("a")], { a: "2099-12-31" }, "2026-01-01");
    const f = filas[0];
    expect(f.estado).toBe("sin-verificar");
    expect(f.texto).toBe("Fecha no válida.");
    expect(f.verificado).toBeNull();
    expect(f.diasDesde).toBeNull();
  });

  it("fecha mal formada → sin-verificar, null, 'Sin verificar todavía.'", () => {
    const filas = marcarRevision([op("a")], { a: "2026-13-01" }, "2026-01-01");
    expect(filas[0].estado).toBe("sin-verificar");
    expect(filas[0].texto).toBe("Sin verificar todavía.");
    expect(filas[0].verificado).toBeNull();

    const filas2 = marcarRevision([op("a")], { a: "ayer" }, "2026-01-01");
    expect(filas2[0].estado).toBe("sin-verificar");
    expect(filas2[0].texto).toBe("Sin verificar todavía.");
  });

  it("fecha al día (≤90) → al-dia, verificado, 'Verificado hace N días.' con singular/plural", () => {
    const ayer = new Date(Date.UTC(2026, 0, 1)).toISOString().split("T")[0]; // 2026-01-01
    const filas = marcarRevision([op("a")], { a: ayer }, "2026-01-02"); // un día después
    expect(filas[0].estado).toBe("al-dia");
    expect(filas[0].verificado).toBe(ayer);
    expect(filas[0].diasDesde).toBe(1);
    expect(filas[0].texto).toBe("Verificado hace 1 día.");
  });

  it("fecha 2 días antes → al-dia con plural", () => {
    const hace2dias = new Date(Date.UTC(2026, 0, -1)).toISOString().split("T")[0]; // 2025-12-30
    const filas = marcarRevision([op("a")], { a: hace2dias }, "2026-01-01"); // 2 días
    expect(filas[0].estado).toBe("al-dia");
    expect(filas[0].texto).toBe("Verificado hace 2 días.");
  });

  it("fecha 90 días antes → al-dia frontera", () => {
    const fecha90 = new Date(Date.UTC(2025, 9, 3)).toISOString().split("T")[0]; // approx 90 días antes de 2026-01-01
    const filas = marcarRevision([op("a")], { a: fecha90 }, "2026-01-01");
    expect(filas[0].estado).toBe("al-dia");
    expect(filas[0].diasDesde).toBeLessThanOrEqual(90);
  });

  it("fecha 91 días antes → a-revisar", () => {
    const fecha91 = new Date(Date.UTC(2025, 9, 2)).toISOString().split("T")[0]; // 91 días antes
    const filas = marcarRevision([op("a")], { a: fecha91 }, "2026-01-01");
    expect(filas[0].estado).toBe("a-revisar");
    expect(filas[0].diasDesde).toBeGreaterThan(90);
    expect(filas[0].texto).toBe("Hace 91 días de la última comprobación; conviene revisarla.");
  });

  it("conteo de estados", () => {
    const filas = [
      { id: "a", verificado: "2026-01-02", estado: "al-dia" as const, diasDesde: 1, texto: "Verificado hace 1 día." },
      { id: "b", verificado: "2025-12-01", estado: "a-revisar" as const, diasDesde: 31, texto: "Hace 31 días de la última comprobación; conviene revisarla." },
      { id: "c", verificado: null, estado: "sin-verificar" as const, diasDesde: null, texto: "Sin verificar todavía." },
    ];
    const res = contarEstados(filas);
    expect(res).toEqual({ alDia: 1, aRevisar: 1, sinVerificar: 1 });
  });

  it("mismo orden que opciones (id)", () => {
    const opciones = [op("z"), op("a"), op("m")];
    const fechas: Record<string, string> = { z: "2025-12-30", a: "2025-09-30", m: "2027-01-01" };
    const filas = marcarRevision(opciones, fechas, "2026-01-01");
    expect(filas.map((f) => f.id)).toEqual(["z", "a", "m"]);
    expect(filas[0].estado).toBe("al-dia");
    expect(filas[1].estado).toBe("a-revisar");
    expect(filas[2].estado).toBe("sin-verificar");
  });

  it("no muta las opciones originales", () => {
    const opcionesOrig = [op("x"), op("y")];
    const fechas: Record<string, string> = { x: "2026-01-02", y: "2025-12-01" };
    const hoy = "2026-01-01";
    marcarRevision(opcionesOrig, fechas, hoy);
    // verifica que verificado sigue siendo null (no lo tocó)
    expect(opcionesOrig[0].verificado).toBeNull();
    expect(opcionesOrig[1].verificado).toBeNull();
    // y que otros campos no cambiaron
    expect(opcionesOrig[0].id).toBe("x");
    expect(opcionesOrig[1].id).toBe("y");
  });
});

describe("contarEstados", () => {
  it("array vacío devuelve ceros", () => {
    expect(contarEstados([])).toEqual({ alDia: 0, aRevisar: 0, sinVerificar: 0 });
  });

  it("solo al-dia", () => {
    const filas = [
      { id: "a", verificado: "2026-01-02", estado: "al-dia" as const, diasDesde: 1, texto: "Verificado hace 1 día." },
      { id: "b", verificado: "2025-12-28", estado: "al-dia" as const, diasDesde: 4, texto: "Verificado hace 4 días." },
    ];
    expect(contarEstados(filas)).toEqual({ alDia: 2, aRevisar: 0, sinVerificar: 0 });
  });
});
