// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { SYNCED_KEYS } from "@/lib/settings-sync";
import {
  CLAVE_DISENOS_CREACION,
  guardarDiseno,
  listarDisenos,
  empaquetarDisenoParaBiblioteca,
  type DisenoCreacion,
} from "@/lib/creacion/disenos-almacen";
import { allPackages, findPackage, install } from "../packages";

const base: DisenoCreacion = {
  id: "mi-diseno",
  nombre: "Mi diseño",
  descripcion: "Tokens propios",
  autor: "Tú",
  version: "1.0.0",
  origen: "cuenta",
  visibilidad: "malla",
  tokens: { vars: { "--ss-acento": "#10b981" } },
  fechaCreacion: 1,
  fechaActualizacion: 1,
};

describe("diseños del Centro de Creación ↔ Biblioteca (§4.4)", () => {
  beforeEach(() => window.localStorage.clear());

  it("la clave de diseños viaja con la cuenta", () => {
    expect((SYNCED_KEYS as readonly string[]).includes(CLAVE_DISENOS_CREACION)).toBe(true);
  });

  it("un diseño guardado aparece en la Biblioteca como paquete design con su visibilidad", () => {
    expect(findPackage("mi-diseno")).toBeUndefined();
    expect(guardarDiseno(base).ok).toBe(true);
    const pkg = allPackages().find((p) => p.id === "mi-diseno");
    expect(pkg?.kind).toBe("design");
    expect(pkg?.payload.visibilidad).toBe("malla");
  });

  it("instalar un paquete de otra cuenta lo guarda en los diseños propios", async () => {
    const ajeno = { ...empaquetarDisenoParaBiblioteca(base), id: "ajeno-1", author: "Ana" };
    const res = await install(ajeno);
    expect(res.ok).toBe(true);
    const guardado = listarDisenos().find((d) => d.id === "ajeno-1");
    expect(guardado?.origen).toBe("biblioteca");
    expect(guardado?.autor).toBe("Ana");
  });

  it("instalar un diseño que ya es propio no lo duplica", async () => {
    guardarDiseno(base);
    const res = await install(empaquetarDisenoParaBiblioteca(base));
    expect(res.ok).toBe(true);
    expect(listarDisenos()).toHaveLength(1);
  });
});
