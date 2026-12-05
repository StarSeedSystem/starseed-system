/**
 * Asignaciones de conectores · casos rescatados de la rama de la nube (RTCB1013L).
 * La API de hoy vive en `src/lib/genesis/conectores/escalera.ts`: el peldaño
 * numérico (1–6) sustituye a la etiqueta que usaba el panel antiguo.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { OpcionCatalogo } from "@/lib/genesis/conectores/catalogo-opciones";
import type { GrupoSugerencias, Sugerencia } from "@/lib/genesis/conectores/sugerir";
import {
  elegirCandidatos,
  type OfertaContexto,
  type Preferencias,
  type Tarea,
} from "@/lib/genesis/conectores/escalera";
import {
  DIRECTORES,
  PAPELES,
  accionGuardar,
  agregarACadena,
  disponiblesParaFila,
  entradasDeFila,
  etiquetaFila,
  etiquetaPeldano,
  filasSugeridas,
  moverEnCadena,
  peldanoDe,
  quitarDeCadena,
  type FilaPanel,
} from "../asignaciones-panel";
import {
  AsignacionesPanel,
} from "../asignaciones-panel";
import {
  type EntradaEstadoCloudroom,
  estadoCloudroom,
  sugerenciaCloudroom,
} from "../asistente-conectores";

const GRATIS = {
  rpm: 10,
  porDia: null,
  horasMes: null,
  almacenamientoGb: null,
  nota: "10 peticiones/min",
};

function opcion(overrides: Partial<OpcionCatalogo> = {}): OpcionCatalogo {
  return {
    id: overrides.id ?? "opcion",
    nombre: overrides.nombre ?? "Opción",
    tipo: overrides.tipo ?? "proveedor",
    papeles: overrides.papeles ?? ["escritor"],
    gratis: overrides.gratis === undefined ? GRATIS : overrides.gratis,
    requiereCuenta: overrides.requiereCuenta ?? false,
    enlaceAlta: overrides.enlaceAlta ?? null,
    enlaceClave: overrides.enlaceClave ?? null,
    variables: overrides.variables ?? [],
    privacidad: overrides.privacidad ?? "local",
    licencia: overrides.licencia ?? null,
    verificado: overrides.verificado ?? null,
    fuente: overrides.fuente ?? "prueba",
  };
}

const TAREA: Tarea = { papel: "escritor", privado: false, tamano: 1000 };
const CON_PAGO: Preferencias = { permitirPago: true, topeDiario: 5, prohibidos: [] };

describe("elegirCandidatos · peldaño de cada opción", () => {
  it("deduce el peldaño de cada opción del catálogo (local, malla, contenedor y pago)", () => {
    const ofertas: OfertaContexto[] = [
      { id: "astraura-local", nombre: "Astraura local", tipo: "modelo", papel: ["escritor"] },
    ];
    const catalogo = [
      opcion({ id: "astraura-local", tipo: "modelo" }),
      opcion({ id: "pago", gratis: null }),
      opcion({ id: "malla" }),
      opcion({ id: "contenedor", tipo: "contenedor" }),
    ];

    const candidatos = elegirCandidatos({
      tarea: TAREA,
      ofertas,
      catalogo,
      vinculadas: new Set<string>(),
      preferencias: CON_PAGO,
    });

    const peldano = Object.fromEntries(candidatos.map((c) => [c.candidatoId, c.peldano]));
    expect(peldano["astraura-local"]).toBe(1);
    expect(peldano["pago"]).toBe(6);
    expect(peldano["malla"]).toBe(3);
    expect(peldano["contenedor"]).toBe(4);
  });
});

describe("AsignacionesPanel · filas por papel y director", () => {
  it("deduce el peldaño y no inventa límites gratis", () => {
    expect(peldanoDe(opcion({ id: "local" }))).toBe("local");
    expect(peldanoDe(opcion({ id: "cont", tipo: "contenedor", privacidad: "nube-sin-retencion" }))).toBe("contenedor");
    expect(peldanoDe(opcion({ id: "malla", tipo: "modelo", privacidad: "nube-sin-retencion" }))).toBe("malla");
    expect(peldanoDe(opcion({ id: "gratis", privacidad: "nube-sin-retencion" }))).toBe("gratis");
    expect(peldanoDe(opcion({ id: "pago", privacidad: "nube-con-retencion", gratis: null }))).toBe("pago");
    const sinLimite = opcion({ id: "sin-limite", gratis: { rpm: null, porDia: null, horasMes: null, almacenamientoGb: null, nota: "" } });
    const entradas = entradasDeFila({ tipo: "papel", clave: "escritor", cadena: ["sin-limite", "falta"] }, [sinLimite]);
    expect(entradas).toHaveLength(1);
    expect(entradas[0].peldano).toBe("local");
    expect(entradas[0].motivo).toContain("Límite no verificado");
  });

  it("crea una fila por cada papel y cada director, con lo local primero", () => {
    const catalogo = [
      opcion({ id: "pago", privacidad: "nube-con-retencion", gratis: null, nombre: "Pago" }),
      opcion({ id: "local", nombre: "Local" }),
      opcion({ id: "gratis", privacidad: "nube-sin-retencion", nombre: "Gratis" }),
    ];
    const filas = filasSugeridas(catalogo, 2);
    expect(filas).toHaveLength(PAPELES.length + DIRECTORES.length);
    expect(filas.filter((f) => f.tipo === "papel")).toHaveLength(7);
    expect(filas.filter((f) => f.tipo === "director")).toHaveLength(7);
    expect(filas[0]).toMatchObject({ tipo: "papel", clave: "escritor", cadena: ["local", "gratis"] });
    expect(etiquetaFila({ tipo: "director", clave: "diseno", cadena: [] })).toBe("Director · Diseño");
  });

  it("ordena, añade y quita sin mutar la cadena original", () => {
    const original = ["a", "b", "c"];
    expect(moverEnCadena(original, 0, 2)).toEqual(["b", "c", "a"]);
    expect(moverEnCadena(original, -1, 2)).toEqual(["a", "b", "c"]);
    expect(agregarACadena(original, "d")).toEqual(["a", "b", "c", "d"]);
    expect(agregarACadena(original, "b")).toEqual(["a", "b", "c"]);
    expect(quitarDeCadena(original, "b")).toEqual(["a", "c"]);
    expect(original).toEqual(["a", "b", "c"]);
  });

  it("solo ofrece opciones del papel y que no estén ya en la cadena", () => {
    const fila: FilaPanel = { tipo: "papel", clave: "escritor", cadena: ["uno"] };
    const catalogo = [opcion({ id: "uno" }), opcion({ id: "dos" }), opcion({ id: "revisor", papeles: ["revisor"] })];
    expect(disponiblesParaFila(fila, catalogo).map((o) => o.id)).toEqual(["dos"]);
    expect(disponiblesParaFila({ ...fila, tipo: "director" }, catalogo).map((o) => o.id)).toEqual(["dos", "revisor"]);
  });

  it("escribe la etiqueta del peldaño en español, con inicial mayúscula", () => {
    expect(etiquetaPeldano("local")).toBe("Local");
    expect(etiquetaPeldano("malla")).toBe("Malla");
    expect(etiquetaPeldano("contenedor")).toBe("Contenedor");
    expect(etiquetaPeldano("gratis")).toBe("Gratis");
    expect(etiquetaPeldano("pago")).toBe("Pago");
  });

  it("en PoliGenesis democrático guardar propone en vez de aplicar", () => {
    expect(accionGuardar("aplicar")).toBe("aplicar");
    expect(accionGuardar("proponer")).toBe("proponer");
    expect(accionGuardar("sin-permiso")).toBe("nada");
  });
});

describe("AsignacionesPanel · Cloudroom aplicado donde se elige el servidor", () => {
  afterEach(cleanup);

  const CLOUDROOM = opcion({
    id: "cloudroom",
    nombre: "Cloudroom",
    tipo: "contenedor",
    papeles: [],
    privacidad: "nube-con-retencion",
    requiereCuenta: true,
  });
  const FILA: FilaPanel = { tipo: "director", clave: "diseno", cadena: ["cloudroom"] };

  it("pinta el estado honesto en la fila de Cloudroom", () => {
    render(
      <AsignacionesPanel
        catalogo={[CLOUDROOM]}
        filasIniciales={[FILA]}
        cloudroom={{
          instalacion: "instalada",
          plan: { tipo: "gratis" },
          consumos: [],
          inicioCiclo: "2026-10-01T00:00:00Z",
          ahora: "2026-10-02T12:00:00Z",
          diasQueQuedan: 30,
        }}
      />,
    );
    expect(screen.getByTestId("cloudroom-estado").textContent).toContain("instalada en esta neurona");
    expect(screen.getByTestId("cloudroom-estado").textContent).toContain("100");
  });

  it("sin datos no finge instalación ni cupo", () => {
    render(<AsignacionesPanel catalogo={[CLOUDROOM]} filasIniciales={[FILA]} cloudroom={{}} />);
    expect(screen.getByTestId("cloudroom-estado").textContent).toContain("sin comprobar");
    expect(screen.getByTestId("cloudroom-estado").textContent).toContain("cupo sin lectura");
  });

  it("marca Cloudroom como sugerida solo si el sugeridor la devuelve", () => {
    const sugerencia: Sugerencia = {
      id: "cloudroom",
      nombre: "Cloudroom",
      tipo: "contenedor",
      papeles: [],
      enlaceAlta: "https://cloudroom.dev",
      enlaceClave: null,
      limite: null,
      verificado: true,
      privacidad: "nube-con-retencion",
      variables: [],
      motivo: "Tarea larga de código.",
    };
    const grupos: GrupoSugerencias[] = [
      { clave: "gratis-por-vincular", titulo: "Gratis por vincular", opciones: [sugerencia] },
    ];
    render(
      <AsignacionesPanel
        catalogo={[CLOUDROOM]}
        filasIniciales={[{ tipo: "director", clave: "diseno", cadena: [] }]}
        cloudroom={{ sugerencias: grupos }}
      />,
    );
    expect(screen.getByRole("option", { name: "Cloudroom · sugerida" })).toBeTruthy();
  });
});