import { beforeEach, describe, expect, it } from "vitest";
import {
  _reiniciarDiagnosticoPermisos,
  leerEstadosSistema,
  lineaDiagnosticoPermisos,
  lineaDiagnosticoPermisosCorta,
  type DepsEjecutor,
} from "../permisos-inicio-ejecutor";

/** (PRM1221C) «Llamadas sobre la pantalla de bloqueo» en Android: de dónde sale y qué queda anotado. */
function deps(respuestas: Record<string, { ok: boolean; valor?: unknown; motivo?: string }>, reloj = { t: 0 }) {
  const anotadas: string[] = [];
  const d: DepsEjecutor = {
    llamar: async (c, args) => {
      if (c === "ble_registro_anexar") {
        anotadas.push(...((args?.lineas as string[]) ?? []));
        return { ok: true, valor: 1 as never };
      }
      const r = respuestas[c];
      return (r ?? { ok: false, motivo: "no existe" }) as never;
    },
    pedirMedio: null,
    pedirNotificaciones: null,
    dormir: async (ms) => {
      reloj.t += ms;
    },
    ahora: () => reloj.t,
  };
  return { d, anotadas, reloj };
}

const servicio = (estados: Record<string, string>) => ({ ok: true, valor: { plataforma: "android", sesion: "", estados } });

describe("PRM1221C · pantalla completa en la lista de Android", () => {
  beforeEach(() => _reiniciarDiagnosticoPermisos());

  it("lo que midió el servicio (servicio.json) manda sobre las llamadas nativas", async () => {
    const { d } = deps({
      permisos_sistema_estado: servicio({ llamadas: "concedido" }),
      llamada_nativa_capacidades: { ok: true, valor: { nativa: false, pantalla_completa: "no-aplica", motivo: "Este APK no trae…" } },
    });
    expect((await leerEstadosSistema("android", d)).estados.llamadas).toBe("concedido");
  });

  it("un APK que no lo mide en el servicio sigue leyéndolo de las llamadas nativas", async () => {
    const { d } = deps({
      permisos_sistema_estado: servicio({}),
      llamada_nativa_capacidades: { ok: true, valor: { nativa: true, pantalla_completa: "denegado" } },
    });
    expect((await leerEstadosSistema("android", d)).estados.llamadas).toBe("no-concedido");
  });

  it("anota en enlaces.log qué dijo cada fuente, una vez por minuto si no cambia", async () => {
    const { d, anotadas, reloj } = deps({
      permisos_sistema_estado: servicio({ llamadas: "no-concedido", "no-molestar": "concedido" }),
      llamada_nativa_capacidades: { ok: true, valor: { nativa: true, pantalla_completa: "denegado", motivo: "" } },
    });
    await leerEstadosSistema("android", d);
    await leerEstadosSistema("android", d);
    expect(anotadas).toHaveLength(1);
    expect(anotadas[0]).toContain("servicio[llamadas=no-concedido,no-molestar=concedido");
    expect(anotadas[0]).toContain("llamada_nativa_capacidades[ok nativa=true pantalla_completa=denegado");
    reloj.t += 61_000;
    await leerEstadosSistema("android", d);
    expect(anotadas).toHaveLength(2);
  });

  it("macOS no anota nada", async () => {
    const { d, anotadas } = deps({ permisos_sistema_estado: servicio({}) });
    await leerEstadosSistema("macos", d);
    expect(anotadas).toHaveLength(0);
  });

  it("la línea no lleva nada raro del motivo y dice cuando el comando falla", () => {
    const l = lineaDiagnosticoPermisos({}, false, "sin comando <script>\nx", {});
    expect(l).toContain("llamada_nativa_capacidades[fallo sin comando scriptx]");
    expect(l).not.toMatch(/[<>\n]/);
    expect(l).toContain("lista[llamadas=-,");
  });

  it("PRM1221D · la versión corta cabe en el registro del enlace (≤ 200) y dice lo mismo", () => {
    const l = lineaDiagnosticoPermisosCorta(
      { llamadas: "no-concedido", "no-molestar": "concedido" },
      true,
      { nativa: true, pantalla_completa: "denegado", motivo: "x".repeat(300) },
      { llamadas: "no-concedido", "no-molestar": "concedido", "todos-archivos": "concedido", accesibilidad: "concedido" },
    );
    expect(l).toBe("permisos-diag ll/nm/ta/ac/bt servicio=no/si/-/-/- lista=no/si/si/si/- llamadas_nativas=ok,nativa=1,pc=denegado");
    expect(l.length).toBeLessThanOrEqual(200);
    expect(lineaDiagnosticoPermisosCorta({}, false, "boom", {})).toContain("llamadas_nativas=fallo");
  });
});
