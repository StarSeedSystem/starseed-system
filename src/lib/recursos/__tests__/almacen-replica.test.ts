import { describe, it, expect } from "vitest";
import {
  clasificarPrincipal,
  estadoReplica,
  puedeBorrar,
  type CopiaAlmacen,
} from "../almacen-replica";

const copia = (p: Partial<CopiaAlmacen> & { id: string }): CopiaAlmacen => ({
  medio: "ssd-1",
  clase: "disco-interno",
  dispositivo: "mac",
  verificada: true,
  esOrigen: false,
  ...p,
});

const origen = copia({ id: "o", esOrigen: true });
const externa = copia({ id: "e", medio: "usb-1", clase: "disco-externo" });
const nube = copia({ id: "n", medio: "drive", clase: "nube", dispositivo: "nube" });

describe("clasificarPrincipal", () => {
  it("elige la copia de origen", () => {
    expect(clasificarPrincipal([externa, origen])?.id).toBe("o");
  });
  it("sin origen, la primera verificada", () => {
    const sinVerificar = copia({ id: "x", verificada: false });
    expect(clasificarPrincipal([sinVerificar, externa])?.id).toBe("e");
  });
  it("sin copias devuelve null", () => {
    expect(clasificarPrincipal([])).toBeNull();
  });
});

describe("estadoReplica", () => {
  it("copia única no cumple", () => {
    const r = estadoReplica([origen]);
    expect(r.cumple).toBe(false);
    expect(r.nivel).toBe("unica");
  });
  it("dos carpetas del mismo disco no suman", () => {
    const r = estadoReplica([origen, copia({ id: "b" })]);
    expect(r.cumple).toBe(false);
    expect(r.mediosDistintos).toBe(1);
  });
  it("dos medios de clase distinta sin copia fuera del origen no cumple", () => {
    const r = estadoReplica([origen, externa]);
    expect(r.cumple).toBe(false);
    expect(r.motivo).toMatch(/fuera del origen/);
  });
  it("dos medios de clase distinta y una copia fuera del origen cumple", () => {
    expect(estadoReplica([origen, externa, nube]).cumple).toBe(true);
  });
  it("una copia sin verificar no cuenta", () => {
    const r = estadoReplica([origen, externa, { ...nube, verificada: false }]);
    expect(r.cumple).toBe(false);
  });
});

describe("puedeBorrar", () => {
  const todas = [origen, externa, nube];
  it("niega borrar la principal", () => {
    const r = puedeBorrar(origen, todas, false);
    expect(r.permitido).toBe(false);
    expect(r.motivo).toMatch(/principal/);
  });
  it("niega borrar si está fijado", () => {
    expect(puedeBorrar(externa, todas, true).permitido).toBe(false);
  });
  it("permite si basta otra copia verificada aunque una tercera no lo esté", () => {
    const r = puedeBorrar(externa, [origen, externa, { ...nube, verificada: false }], false);
    expect(r.permitido).toBe(true);
  });
  it("niega si la única otra copia no está verificada", () => {
    const r = puedeBorrar(externa, [{ ...origen, verificada: false }, externa], false);
    expect(r.permitido).toBe(false);
    expect(r.motivo).toMatch(/verificada/);
  });
  it("niega si la otra copia vive en el mismo disco", () => {
    const hermana = copia({ id: "h", medio: "usb-1", clase: "disco-externo" });
    expect(puedeBorrar(externa, [externa, hermana], false).permitido).toBe(false);
  });
  it("permite borrar una réplica con otra verificada en otro medio", () => {
    expect(puedeBorrar(externa, todas, false).permitido).toBe(true);
  });
  it("niega borrar la única copia", () => {
    expect(puedeBorrar(externa, [externa], false).permitido).toBe(false);
  });
});
