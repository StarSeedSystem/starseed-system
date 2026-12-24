/** PIN1224C — la cadena de permisos: cuándo frena un cambio de versión, cuánto vale el toque y qué se anota. */
import { afterEach, describe, expect, it } from "vitest";
import { TOPE_PERMISO_EN_MARCHA_MS, VIGENCIA_CADENA_MS, cadenaVigente, lineaPaso, lineasLista, marcarPermisoEnMarcha, permisoEnMarcha } from "../permisos-cadena";
import { catalogoDe } from "../permisos-inicio";

afterEach(() => marcarPermisoEnMarcha(null));

describe("permisos-cadena", () => {
  it("el permiso en marcha caduca: quien no vuelve no bloquea las versiones nuevas", () => {
    expect(permisoEnMarcha(1000)).toBe(false);
    marcarPermisoEnMarcha(1000);
    expect(permisoEnMarcha(1000 + TOPE_PERMISO_EN_MARCHA_MS - 1)).toBe(true);
    expect(permisoEnMarcha(1000 + TOPE_PERMISO_EN_MARCHA_MS)).toBe(false);
  });
  it("la marca de seguir solo vale un rato; vacía, rota o futura no vale", () => {
    expect(cadenaVigente("5000", 6000)).toBe(true);
    expect(cadenaVigente("5000", 5000 + VIGENCIA_CADENA_MS)).toBe(false);
    for (const raw of [null, "", "x", "9000"]) expect(cadenaVigente(raw, 6000)).toBe(false);
  });
  it("lo anotado cabe en el registro (200 caracteres) con la lista entera de Android", () => {
    const ids = catalogoDe("android").map((d) => d.id);
    const lineas = lineasLista(ids, Object.fromEntries(ids.map((id) => [id, "concedido"])));
    for (const l of lineas) expect(l.length).toBeLessThanOrEqual(200);
    for (const id of ids) expect(lineas.join(" ")).toContain(`${id}=si`);
    expect(lineasLista(["vpn"], {})).toEqual(["permisos-lista 1/1 vpn=-"]);
    expect(lineaPaso("alarmas", "abrir-ajustes", "omitido", 12.4)).toBe("permiso-paso id=alarmas accion=abrir-ajustes r=omitido ms=12");
  });
});
