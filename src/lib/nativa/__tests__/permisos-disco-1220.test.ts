import { describe, expect, it } from "vitest";
import { GUARDADO_VACIO, abrirAsistente, colaDe, reducirAsistente } from "../permisos-inicio";

// PRM1220A · Al entrar en la app de la Mac, la lista de permisos se abría sola y se quedaba «Esperando al sistema…»
// con «Acceso total al disco», que macOS no deja leer: ni «Omitir este» ni cerrar respondían.
describe("PRM1220A · permisos que el sistema no deja leer", () => {
  it("lo omitido mientras se esperaba cuenta como visto: la lista no vuelve a abrirse sola por él", () => {
    expect(colaDe("macos", { ...GUARDADO_VACIO, vistos: ["disco-completo"] }, {}, false).map((d) => d.id)).not.toContain("disco-completo");
  });

  it("esperando «Acceso total al disco», omitir y cerrar funcionan", () => {
    let e = abrirAsistente("macos", GUARDADO_VACIO, true);
    e = reducirAsistente(e, { t: "empezar" });
    e = reducirAsistente(e, { t: "pedir", id: "disco-completo" });
    expect(e.esperando).toBe("disco-completo");
    const omitido = reducirAsistente(e, { t: "omitir" });
    expect(omitido.esperando).toBeNull();
    expect(omitido.resultados["disco-completo"]).toBe("omitido");
    expect(reducirAsistente(e, { t: "cerrar" }).fase).toBe("oculto");
    expect(reducirAsistente(e, { t: "omitir-todo" }).fase).toBe("resumen");
  });

  it("un aviso que sí se lee (micrófono) sigue sin poder omitirse mientras espera respuesta", () => {
    let e = abrirAsistente("macos", GUARDADO_VACIO, true);
    e = reducirAsistente(e, { t: "empezar" });
    e = reducirAsistente(e, { t: "pedir", id: "microfono" });
    expect(e.esperando).toBe("microfono");
    expect(reducirAsistente(e, { t: "omitir" }).esperando).toBe("microfono");
  });
});
