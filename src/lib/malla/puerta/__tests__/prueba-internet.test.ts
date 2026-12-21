/**
 * LAB1220D · prueba de internet compartido: lista cerrada de URLs propias, motivos de la puerta traducidos a
 * los de la prueba y sesión de prueba que fija la ruta (puerta, relevo, carril) solo para el host de prueba.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  ORIGEN_PRUEBA_INTERNET,
  RECURSOS_PRUEBA_INTERNET,
  URLS_PRUEBA_INTERNET,
  abrirSesionPruebaInternet,
  cerrarSesionPruebaInternet,
  carrilDeVia,
  motivoDePuerta,
  recursoPorBytes,
  recursoPorUrl,
  sesionPruebaPara,
  urlDeRecurso,
} from "@/lib/malla/puerta/prueba-internet";
import { atenderEntradas, type PostLocal } from "@/lib/malla/puerta/puente-local";

const abiertas: Array<ReturnType<typeof abrirSesionPruebaInternet>> = [];
const abrir = (p: Parameters<typeof abrirSesionPruebaInternet>[0]) => {
  const s = abrirSesionPruebaInternet(p);
  abiertas.push(s);
  return s;
};

afterEach(() => {
  for (const s of abiertas.splice(0)) cerrarSesionPruebaInternet(s);
});

describe("lista cerrada de URLs de prueba", () => {
  it("solo https al OS desplegado, sin consulta ni credenciales", () => {
    expect(ORIGEN_PRUEBA_INTERNET).toBe("https://starseed-os.vercel.app");
    for (const u of URLS_PRUEBA_INTERNET) {
      const p = new URL(u);
      expect(p.origin).toBe(ORIGEN_PRUEBA_INTERNET);
      expect(p.search).toBe("");
      expect(p.username + p.password).toBe("");
    }
  });

  it("el tamaño conocido de cada recurso es el del archivo publicado (public/)", () => {
    for (const r of RECURSOS_PRUEBA_INTERNET) {
      const ruta = join(process.cwd(), "public", r.ruta);
      if (r.bytes === null) {
        // tamaño variable (se mide, no se compara): debe existir o generarse en la build
        expect(r.ruta).toBe("/version.json");
        continue;
      }
      expect(statSync(ruta).size, r.ruta).toBe(r.bytes);
      expect(readFileSync(ruta).length).toBe(r.bytes);
    }
  });

  it("recursoPorUrl solo reconoce las URLs exactas de la lista", () => {
    expect(recursoPorUrl(URLS_PRUEBA_INTERNET[1])).not.toBeNull();
    for (const u of ["https://example.com/", `${ORIGEN_PRUEBA_INTERNET}/api/x`, `${URLS_PRUEBA_INTERNET[1]}?a=1`, `${URLS_PRUEBA_INTERNET[1]}#x`, URLS_PRUEBA_INTERNET[1].replace("https", "http"), 7, null]) {
      expect(recursoPorUrl(u), String(u)).toBeNull();
    }
  });

  it("recursoPorBytes elige el menor con al menos ese tamaño y nada por encima del mayor", () => {
    const conocidos = RECURSOS_PRUEBA_INTERNET.filter((r) => r.bytes !== null).map((r) => r.bytes as number).sort((a, b) => a - b);
    expect(recursoPorBytes(1)?.bytes).toBe(conocidos[0]);
    expect(recursoPorBytes(conocidos[0] + 1)?.bytes).toBe(conocidos[1]);
    expect(recursoPorBytes(conocidos[conocidos.length - 1])?.bytes).toBe(conocidos[conocidos.length - 1]);
    expect(recursoPorBytes(conocidos[conocidos.length - 1] + 1)).toBeNull();
    expect(urlDeRecurso(recursoPorBytes(1)!)).toBe(`${ORIGEN_PRUEBA_INTERNET}${recursoPorBytes(1)!.ruta}`);
  });
});

describe("motivos de la puerta → motivos de la prueba", () => {
  it("política y cupo se distinguen; lo demás llega tal cual (saneado)", () => {
    for (const m of ["apagada", "revocada", "otra-cuenta", "rele-no-permitido", "puerto-no-permitido", "desactivado", "uso-desactivado", "red-medida"]) expect(motivoDePuerta(m), m).toBe("politica-denegada");
    for (const m of ["cuota", "tope-movil", "banco"]) expect(motivoDePuerta(m), m).toBe("cupo-agotado");
    expect(motivoDePuerta("sin-puertas")).toBe("sin-puertas");
    expect(motivoDePuerta("raro con espacios y = signos")).toBe("raro-con-espacios-y-signos");
    expect(motivoDePuerta("")).toBe("fallo");
  });

  it("carrilDeVia traduce el carril de la orden al carril de la puerta", () => {
    expect(carrilDeVia("auto")).toBeNull();
    expect(carrilDeVia(undefined)).toBeNull();
    expect(carrilDeVia("ble-gatt")).toBe("bluetooth");
    expect(carrilDeVia("ble-l2cap")).toBe("bluetooth");
    expect(carrilDeVia("wifi-direct")).toBe("wifiP2p");
    expect(carrilDeVia("wifi-aware")).toBe("wifiP2p");
    expect(carrilDeVia("lan-tcp")).toBe("redLocal");
  });
});

describe("sesión de prueba: fija la ruta solo para el host de prueba y caduca", () => {
  it("solo el host de prueba, solo hasta que caduca", () => {
    const host = new URL(ORIGEN_PRUEBA_INTERNET).hostname;
    const s = abrir({ host, puerta: "c", relevo: "b", carril: "bluetooth", hasta: 1000 });
    expect(sesionPruebaPara(host, s.token, 999)).toBe(s);
    expect(sesionPruebaPara("example.com", s.token, 999)).toBeNull();
    expect(sesionPruebaPara(host, s.token, 1001)).toBeNull();
    cerrarSesionPruebaInternet(s);
    expect(sesionPruebaPara(host, s.token, 0)).toBeNull();
  });

  it("LAB1221 · la sesión solo vale con SU token: el tráfico real al mismo host no la pisa y dos ejecuciones no se mezclan", () => {
    const host = new URL(ORIGEN_PRUEBA_INTERNET).hostname;
    const a = abrir({ host, puerta: "c", relevo: null, carril: null, hasta: 1000 });
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(sesionPruebaPara(host, undefined, 1)).toBeNull(); // sin token: tráfico normal
    expect(sesionPruebaPara(host, true, 1)).toBeNull();
    expect(sesionPruebaPara(host, "otro-token-cualquiera-0001", 1)).toBeNull();
    const b = abrir({ host, puerta: "d", relevo: null, carril: null, hasta: 1000 });
    expect(b.token).not.toBe(a.token);
    expect(sesionPruebaPara(host, a.token, 1)).toBeNull(); // la ejecución vieja ya no toma la ruta de la nueva
    expect(sesionPruebaPara(host, b.token, 1)).toBe(b);
    cerrarSesionPruebaInternet(a); // cerrar la vieja no cierra la nueva
    expect(sesionPruebaPara(host, b.token, 1)).toBe(b);
  });

  it("no se abre para un host que no es de la lista", () => {
    expect(() => abrirSesionPruebaInternet({ host: "example.com", puerta: "c", relevo: null, carril: null, hasta: Date.now() + 1000 })).toThrow();
  });

  it("atenderEntradas abre el túnel con la ruta fijada y anota apertura y cierre en la sesión", async () => {
    const host = new URL(ORIGEN_PRUEBA_INTERNET).hostname;
    const s = abrir({ host, puerta: "c", relevo: "b", carril: "bluetooth", hasta: Date.now() + 60_000 });
    const pedidas: Array<{ host: string; port: number; o: unknown }> = [];
    let cerrarTunel: ((m: string) => void) | null = null;
    const gestor = {
      abrirTunel: async (h: string, p: number, o?: unknown) => {
        pedidas.push({ host: h, port: p, o });
        return {
          id: "t1", tipo: "datos" as const, puerta: "c", vecino: "b", enlace: "Bluetooth directo", saltos: 1,
          escribir: async () => true,
          alDatos: () => undefined,
          alCerrar: (cb: (m: string) => void) => {
            if (h === host && o) cerrarTunel = cb; // el túnel de la prueba (el del mismo host sin token no cuenta)
          },
          cerrar: () => undefined,
        };
      },
    };
    let entregadas = false;
    const post: PostLocal = async (accion) => {
      if (accion === "pendientes") {
        if (entregadas) return new Promise<Response>(() => undefined);
        entregadas = true;
        return new Response(
          JSON.stringify({ tuberias: [{ id: "x1", host, port: 443, prueba: s.token }, { id: "x2", host: "example.com", port: 443 }, { id: "x3", host, port: 443 }] }),
          { status: 200 },
        );
      }
      if (accion.startsWith("leer")) return new Promise<Response>(() => undefined);
      return new Response("{}", { status: 200 });
    };
    const h = atenderEntradas(post, gestor);
    await new Promise((r) => setTimeout(r, 30));
    h.detener();
    const deLaPrueba = pedidas.find((x) => x.host === host)!;
    const otra = pedidas.find((x) => x.host === "example.com")!;
    expect(deLaPrueba.o).toEqual({ soloPuerta: "c", soloVecino: "b", soloCarril: "bluetooth" });
    expect(otra.o).toBeUndefined(); // el resto del tráfico no se toca
    expect(pedidas.filter((x) => x.host === host).map((x) => x.o)).toEqual([{ soloPuerta: "c", soloVecino: "b", soloCarril: "bluetooth" }, undefined]); // LAB1221: mismo host sin token, ruta normal
    expect(s.apertura).toMatchObject({ puerta: "c", vecino: "b", saltos: 1, enlace: "Bluetooth directo" });
    cerrarTunel!("cuota");
    expect(s.cierre).toBe("cuota");
  });

  it("si el túnel no abre, la sesión guarda el motivo de la puerta", async () => {
    const host = new URL(ORIGEN_PRUEBA_INTERNET).hostname;
    const s = abrir({ host, puerta: "c", relevo: null, carril: null, hasta: Date.now() + 60_000 });
    let entregadas = false;
    const post: PostLocal = async (accion) => {
      if (accion === "pendientes") {
        if (entregadas) return new Promise<Response>(() => undefined);
        entregadas = true;
        return new Response(JSON.stringify({ tuberias: [{ id: "x1", host, port: 443, prueba: s.token }] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };
    const h = atenderEntradas(post, { abrirTunel: async () => ({ error: "apagada" }) });
    await new Promise((r) => setTimeout(r, 30));
    h.detener();
    expect(s.error).toBe("apagada");
    expect(s.apertura).toBeNull();
  });
});
