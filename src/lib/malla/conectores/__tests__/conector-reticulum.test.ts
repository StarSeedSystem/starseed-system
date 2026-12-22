/** DSM1222 · El conector Reticulum con un motor falso en memoria: dos aparatos y la red entre ellos. */
import { afterEach, describe, expect, it } from "vitest";
import { rangoEnlace } from "@/lib/malla/eleccion-enlace";
import { crearConectorReticulum, FALLOS_PARA_APAGAR, PREFIJO_RETICULUM } from "../conector-reticulum";
import { abrirTrama, aHex, CABECERA_TRAMA, deHex, envolver, MAX_PAQUETE, type EventoMotor, type MotorReticulum } from "../motor-reticulum";
import { __vaciarConectores, descubrirVias, registrarConector } from "../registro";

const ok = (tag: string, data?: unknown) => ({ tag: "Succeeded" as const, data: { tag, data } });
const mal = (tag: string) => ({ tag: "Failed" as const, data: { tag } });

/** Red de mentira: entrega por dirección, con el mismo tope de paquete que el motor real. */
function red() {
  const buzones = new Map<string, (e: EventoMotor) => void>();
  const usos: string[] = [];
  let n = 0;
  const motor = (p: { sinNodo?: boolean; tarde?: boolean } = {}): MotorReticulum => {
    const dir = new Uint8Array(16).fill(++n);
    const cola: EventoMotor[] = [];
    let despertar: (() => void) | null = null;
    let vivo = true;
    let sabe = !p.tarde; // «tarde»: entró después del anuncio y no conoce rutas hasta preguntar
    async function* eventos() {
      while (vivo) {
        if (cola.length) yield cola.shift()!;
        else await new Promise<void>((r) => { despertar = r; });
      }
    }
    return {
      registerSingleDestination: (o) => {
        usos.push(`registro:${o.appData ? "con-datos" : "sin-datos"}`);
        buzones.set(aHex(dir), (e) => { cola.push(e); despertar?.(); });
        return { tag: "Registered", data: dir };
      },
      attachInterface: async () => (p.sinNodo ? mal("ConnectionFailed") : ok("InterfaceAttached")),
      announce: async () => { usos.push("anuncio"); return ok("Announced"); },
      requestPath: async () => { usos.push("pregunta"); setTimeout(() => { sabe = true; }, 20); return ok("PathRequested"); },
      sendSinglePacket: async (d, b) => {
        if (b.length > 383) return mal("PayloadTooLarge");
        usos.push("paquete");
        buzones.get(aHex(d))?.({ tag: "SingleDelivery", data: { plaintext: b } });
        return ok("PacketDelivered");
      },
      establishLink: async (d) => ok("LinkEstablished", { linkId: d }),
      sendResource: async (l, b) => {
        usos.push("recurso");
        async function* trozos() { for (let i = 0; i < b.length; i += 1000) yield b.slice(i, i + 1000); }
        buzones.get(aHex(l))?.({ tag: "ResourceAvailable", data: { resource: { totalBytes: BigInt(b.length), claim: () => ({ tag: "Claimed", data: trozos() }) } } });
        return ok("ResourceSent");
      },
      closeLink: async () => { usos.push("cierre"); return ok("LinkClosed"); },
      setDestinationResourceStrategy: async () => ok("ResourceStrategySet"),
      claimEvents: () => ({ tag: "Claimed", data: eventos() }),
      hostSnapshot: () => ({ tag: "Captured", data: { routes: Array.from(buzones.keys()).filter((h) => sabe && h !== aHex(dir)).map((h) => ({ destination: deHex(h)!, hops: 2 })) } }),
      stop: async () => { vivo = false; despertar?.(); },
    };
  };
  return { motor, usos };
}
const tic = () => new Promise((r) => setTimeout(r, 5));

afterEach(() => __vaciarConectores());

describe("tramas", () => {
  it("van y vuelven, texto y binario", () => {
    const o = new Uint8Array(16).fill(7);
    expect(abrirTrama(envolver(o, "hola ñ"))).toEqual({ origen: aHex(o), datos: "hola ñ" });
    const b = abrirTrama(envolver(o, new Uint8Array([1, 2, 3]).buffer))!;
    expect(Array.from(new Uint8Array(b.datos as ArrayBuffer))).toEqual([1, 2, 3]);
  });
  it("descarta lo que no es nuestro o viene roto", () => {
    expect(abrirTrama(new Uint8Array(5))).toBeNull();
    expect(abrirTrama(new Uint8Array(20).fill(9))).toBeNull();
    const roto = envolver(new Uint8Array(16), "xx");
    roto[CABECERA_TRAMA] = 0xff;
    expect(abrirTrama(roto)).toBeNull();
  });
});

describe("conector Reticulum", () => {
  async function pareja() {
    const r = red();
    const vinculos: Record<string, { neuronDeviceId: string }> = {};
    const a = crearConectorReticulum({ crearMotor: async () => r.motor(), vinculos: () => vinculos });
    const b = crearConectorReticulum({ crearMotor: async () => r.motor() });
    expect(await a.arrancar()).toBe(true);
    expect(await b.arrancar()).toBe(true);
    return { r, a, b, vinculos };
  }

  it("apagado de fábrica: sin arrancar no hay dirección, enlaces ni envíos", async () => {
    const r = red();
    const c = crearConectorReticulum({ crearMotor: async () => r.motor() });
    expect(c.direccion()).toBeNull();
    expect(await c.descubrir()).toEqual([]);
    expect(await c.enviar(PREFIJO_RETICULUM + "0".repeat(32), "x")).toBe(false);
    expect(await c.enlazar("ws://127.0.0.1:1")).toBe(false);
    expect(r.usos).toEqual([]);
  });

  it("el anuncio no lleva nombre, cuenta ni aparato", async () => {
    const { r } = await pareja();
    expect(r.usos).toEqual(["registro:sin-datos", "registro:sin-datos"]);
  });

  it("solo enseña como enlace a quien está emparejado", async () => {
    const { a, b, vinculos } = await pareja();
    expect(await a.descubrir()).toEqual([]);
    vinculos[b.direccion()!] = { neuronDeviceId: "neurona-b" };
    registrarConector(a);
    const [v] = await descubrirVias();
    expect(v.enlace).toMatchObject({ id: PREFIJO_RETICULUM + b.direccion(), alcanza: { neuronDeviceId: "neurona-b" }, cifrado: "cifrado", etiqueta: "Red Reticulum · 2 saltos" });
    expect(rangoEnlace(v.enlace)).toBeLessThan(rangoEnlace({ ...v.enlace, tipo: "rele" }));
  });

  it("lo corto va en un paquete, lo largo como recurso, y el otro lado puede contestar", async () => {
    const { r, a, b } = await pareja();
    const llegado: Array<[string, string | ArrayBuffer]> = [];
    b.alRecibir((id, d) => llegado.push([id, d]));
    const destino = PREFIJO_RETICULUM + b.direccion();
    const justo = "x".repeat(MAX_PAQUETE - CABECERA_TRAMA);
    expect(await a.enviar(destino, justo)).toBe(true);
    expect(await a.enviar(destino, justo + "x")).toBe(true);
    expect(await a.enviar(destino, new Uint8Array(5000).fill(3).buffer)).toBe(true);
    await tic();
    expect(r.usos.filter((u) => u === "paquete")).toHaveLength(1);
    expect(r.usos.filter((u) => u === "recurso")).toHaveLength(2);
    expect(r.usos.filter((u) => u === "cierre")).toHaveLength(2);
    expect(llegado.map(([, d]) => (typeof d === "string" ? d.length : d.byteLength))).toEqual([justo.length, justo.length + 1, 5000]);
    expect(llegado[0][0]).toBe(PREFIJO_RETICULUM + a.direccion());
  });

  it("quien entró tarde pregunta la ruta y luego contesta; si nadie la sabe, dice que no", async () => {
    const r = red();
    const a = crearConectorReticulum({ crearMotor: async () => r.motor() });
    const b = crearConectorReticulum({ crearMotor: async () => r.motor({ tarde: true }), esperaRutaMs: 300 });
    await a.arrancar();
    await b.arrancar();
    expect(await b.enviar(PREFIJO_RETICULUM + a.direccion(), "te oigo")).toBe(true);
    expect(r.usos.indexOf("pregunta")).toBeLessThan(r.usos.indexOf("paquete"));
    expect(await b.enviar(PREFIJO_RETICULUM + "f".repeat(32), "nadie")).toBe(false);
  });

  it("lo que pasa del tope no se envía", async () => {
    const r = red();
    const a = crearConectorReticulum({ crearMotor: async () => r.motor(), maxRecursoBytes: 1000 });
    await a.arrancar();
    expect(await a.enviar(PREFIJO_RETICULUM + "0".repeat(32), "y".repeat(2000))).toBe(false);
    expect(r.usos).not.toContain("recurso");
  });

  it("un nodo que falla tres veces se apaga, dice por qué y no se reintenta", async () => {
    const r = red();
    const c = crearConectorReticulum({ crearMotor: async () => r.motor({ sinNodo: true }) });
    await c.arrancar();
    for (let i = 0; i < FALLOS_PARA_APAGAR + 2; i++) expect(await c.enlazar("wss://nodo.ejemplo")).toBe(false);
    expect(c.medios()).toEqual([{ url: "wss://nodo.ejemplo", conectado: false, fallos: FALLOS_PARA_APAGAR, apagadoPor: "falló 3 veces seguidas (ConnectionFailed)" }]);
  });

  it("un motor que no carga no rompe nada y se puede volver a intentar", async () => {
    const r = red();
    let veces = 0;
    const c = crearConectorReticulum({ crearMotor: async () => { if (!veces++) throw new Error("sin WebAssembly"); return r.motor(); } });
    expect(await c.arrancar()).toBe(false);
    expect(await c.arrancar()).toBe(true);
    await c.detener();
    expect(c.direccion()).toBeNull();
  });
});
