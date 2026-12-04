/**
 * Elección de enlace del transporte universal y reparto multitrayecto (puro).
 * Contrato: architecture/transporte-universal-sin-internet.md.
 */
import { describe, expect, it } from "vitest";
import {
  crearSelectorPonderado,
  elegirEnlaces,
  enlacesParaReparto,
  LORA_MAX_BYTES,
  planReparto,
  rangoEnlace,
  type EnlaceDisponible,
} from "@/lib/malla/eleccion-enlace";

function enlace(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): EnlaceDisponible {
  return {
    etiqueta: p.id,
    alcanza: { syncDeviceId: "B" },
    abierto: true,
    sinInternet: false,
    admite: { mensaje: true, archivo: true, flujo: false },
    ...p,
  };
}

const local = enlace({ id: "local:1", tipo: "local", sinInternet: true, admite: { mensaje: true, archivo: true, flujo: true } });
const cuentaLan = enlace({ id: "cuenta:B", tipo: "cuenta", ruta: "misma-red-local", rttMs: 4 });
const cuentaNet = enlace({ id: "cuenta:B2", tipo: "cuenta", ruta: "internet-directo", rttMs: 40 });
const cuentaTurn = enlace({ id: "cuenta:B3", tipo: "cuenta", ruta: "reenviado-turn", rttMs: 90 });
const rele = enlace({ id: "rele", tipo: "rele", alcanza: { difusion: true }, admite: { mensaje: true, archivo: false, flujo: false } });
const lora = enlace({ id: "lora", tipo: "lora", alcanza: { difusion: true }, sinInternet: true, maxBytes: LORA_MAX_BYTES, admite: { mensaje: true, archivo: false, flujo: false } });

describe("elegirEnlaces — del más directo al menos directo", () => {
  it("ordena local > P2P por la red local > P2P por internet > TURN > relé > LoRa", () => {
    const todos = [lora, rele, cuentaTurn, cuentaNet, cuentaLan, local];
    const r = elegirEnlaces(todos, { syncDeviceId: "B", identidadRele: "fp", nodoLora: 7 }, "mensaje", 50);
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["local:1", "cuenta:B", "cuenta:B2", "cuenta:B3", "rele", "lora"]);
    expect(r.elegidos.map((e) => e.rango)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("dentro del mismo rango gana la menor latencia medida y la que no tiene medida va detrás", () => {
    const a = enlace({ id: "cuenta:a", tipo: "cuenta", rttMs: 80 });
    const b = enlace({ id: "cuenta:b", tipo: "cuenta", rttMs: 12 });
    const c = enlace({ id: "cuenta:c", tipo: "cuenta", rttMs: null });
    expect(elegirEnlaces([a, c, b], { syncDeviceId: "B" }, "mensaje").elegidos.map((e) => e.enlace.id)).toEqual(["cuenta:b", "cuenta:a", "cuenta:c"]);
  });

  it("LoRa solo lleva mensajes cortos y nunca archivos; el relé no lleva archivos", () => {
    const grande = elegirEnlaces([lora], { nodoLora: 3 }, "mensaje", LORA_MAX_BYTES + 1);
    expect(grande.elegidos).toHaveLength(0);
    expect(grande.descartados[0].motivo).toMatch(/supera/);
    const archivo = elegirEnlaces([lora, rele], { nodoLora: 3, identidadRele: "fp" }, "archivo", 10);
    expect(archivo.elegidos).toHaveLength(0);
    expect(archivo.descartados.map((d) => d.motivo).join(" ")).toMatch(/LoRa no lleva archivos.*relé del servidor no lleva archivos/);
  });

  it("relé y LoRa solo cuentan si el destino trae su identidad (huella o nodo)", () => {
    const r = elegirEnlaces([rele, lora], { uid: "u1" }, "mensaje", 10);
    expect(r.elegidos).toHaveLength(0);
    expect(r.descartados.every((d) => d.motivo === "no llega a ese destino")).toBe(true);
  });

  it("descarta lo cerrado y dice por qué; un destino por enlace concreto manda sobre todo", () => {
    const cerrado = enlace({ id: "local:2", tipo: "local", abierto: false });
    const r = elegirEnlaces([cerrado, cuentaNet], { syncDeviceId: "B" }, "mensaje");
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["cuenta:B2"]);
    expect(r.descartados).toContainEqual({ id: "local:2", tipo: "local", motivo: "no está abierto ahora" });
    expect(elegirEnlaces([local, cuentaLan], { enlaceId: "cuenta:B" }, "mensaje").elegidos.map((e) => e.enlace.id)).toEqual(["cuenta:B"]);
  });

  it("las llamadas (flujo) solo van por el enlace local", () => {
    const r = elegirEnlaces([cuentaLan, local], { syncDeviceId: "B" }, "flujo");
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["local:1"]);
    expect(r.descartados[0].motivo).toMatch(/audio ni vídeo/);
  });

  it("un destino «persona» llega por cualquiera de sus aparatos (uid)", () => {
    const otro = enlace({ id: "par:v1", tipo: "par", alcanza: { syncDeviceId: "Z", uid: "u9" } });
    expect(elegirEnlaces([otro, local], { uid: "u9" }, "mensaje").elegidos.map((e) => e.enlace.id)).toEqual(["par:v1"]);
    expect(rangoEnlace(otro)).toBe(2);
  });
});

describe("enlacesParaReparto — solo P2P y solo al MISMO aparato", () => {
  it("no reparte un archivo entre aparatos distintos de la misma persona", () => {
    const movil = enlace({ id: "local:m", tipo: "local", alcanza: { syncDeviceId: "M", uid: "u" } });
    const movilCuenta = enlace({ id: "cuenta:M", tipo: "cuenta", ruta: "misma-red-local", alcanza: { syncDeviceId: "M", uid: "u" } });
    const portatil = enlace({ id: "cuenta:P", tipo: "cuenta", ruta: "misma-red-local", rttMs: 1, alcanza: { syncDeviceId: "P", uid: "u" } });
    const r = elegirEnlaces([portatil, movilCuenta, movil, rele], { uid: "u", identidadRele: "fp" }, "archivo");
    expect(enlacesParaReparto(r).map((e) => e.id)).toEqual(["local:m", "cuenta:M"]);
  });
});

describe("planReparto — proporcional a la capacidad medida", () => {
  it("suma siempre el total y respeta la proporción", () => {
    const r = planReparto(16 * 1024 * 100, 16 * 1024, [
      { id: "a", capacidadKbps: 30_000 },
      { id: "b", capacidadKbps: 10_000 },
    ]);
    expect(r.trozos).toBe(100);
    expect(r.porEnlace).toEqual({ a: 75, b: 25 });
  });

  it("sin medida no inventa velocidad: cuenta como la mediana de los medidos, o todos iguales", () => {
    const r = planReparto(9, 1, [{ id: "a", capacidadKbps: 2000 }, { id: "b", capacidadKbps: null }, { id: "c" }]);
    expect(r.porEnlace).toEqual({ a: 3, b: 3, c: 3 });
    const sin = planReparto(10, 1, [{ id: "x" }, { id: "y" }]);
    expect(sin.porEnlace.x + sin.porEnlace.y).toBe(10);
    expect(Math.abs(sin.porEnlace.x - sin.porEnlace.y)).toBeLessThanOrEqual(1);
  });

  it("un archivo vacío no tiene trozos y uno pequeño tiene uno", () => {
    expect(planReparto(0, 1024, [{ id: "a" }]).trozos).toBe(0);
    expect(planReparto(5, 1024, [{ id: "a" }]).porEnlace).toEqual({ a: 1 });
  });
});

describe("crearSelectorPonderado — intercalado y con saltos", () => {
  it("intercala según el peso (3:1) en vez de agotar uno primero", () => {
    const s = crearSelectorPonderado([{ id: "a", peso: 3 }, { id: "b", peso: 1 }]);
    const orden = Array.from({ length: 8 }, () => s.siguiente());
    expect(orden.filter((x) => x === "a")).toHaveLength(6);
    expect(orden.filter((x) => x === "b")).toHaveLength(2);
    expect(orden.slice(0, 4)).toContain("b");
  });

  it("salta el enlace excluido y devuelve null si no queda ninguno", () => {
    const s = crearSelectorPonderado([{ id: "a", peso: 1 }, { id: "b", peso: 1 }]);
    expect(s.siguiente(new Set(["a"]))).toBe("b");
    expect(s.siguiente(new Set(["a", "b"]))).toBeNull();
  });
});

describe("LocalSend — solo archivos por la red local desde la app nativa o un servidor", () => {
  const localSend = enlace({
    id: "local:ls",
    tipo: "local",
    protocolo: "localsend",
    consentido: true,
    sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false },
  });

  it("vale para archivos desde la app nativa y desde un servidor, y su motivo lo dice", () => {
    const app = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 1200, { medioEmisor: "app-nativa" });
    expect(app.elegidos.map((e) => e.enlace.id)).toEqual(["local:ls"]);
    expect(app.elegidos[0].motivo).toMatch(/LocalSend/);
    const servidor = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 1200, { medioEmisor: "servidor" });
    expect(servidor.elegidos).toHaveLength(1);
  });

  it("LocalSend + archivo: se admite", () => {
    const r = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 10, { medioEmisor: "app-nativa" });
    expect(r.elegidos).toHaveLength(1);
    expect(r.elegidos[0].enlace.id).toBe("local:ls");
  });

  it("LocalSend + mensaje: se descarta", () => {
    const r = elegirEnlaces([localSend], { syncDeviceId: "B" }, "mensaje", 10, { medioEmisor: "app-nativa" });
    expect(r.elegidos).toHaveLength(0);
    expect(r.descartados[0].motivo).toBe("LocalSend solo lleva archivos, no mensajes");
  });

  it("LocalSend + flujo: se descarta", () => {
    const r = elegirEnlaces([localSend], { syncDeviceId: "B" }, "flujo", 10, { medioEmisor: "app-nativa" });
    expect(r.elegidos).toHaveLength(0);
    expect(r.descartados[0].motivo).toBe("LocalSend no lleva audio ni vídeo: solo archivos");
  });

  it("no vale para mensajes ni para flujos, y dice por qué", () => {
    const mensaje = elegirEnlaces([localSend], { syncDeviceId: "B" }, "mensaje", 10, { medioEmisor: "app-nativa" });
    expect(mensaje.elegidos).toHaveLength(0);
    expect(mensaje.descartados[0].motivo).toMatch(/solo lleva archivos, no mensajes/);
    const flujo = elegirEnlaces([localSend], { syncDeviceId: "B" }, "flujo", 0, { medioEmisor: "app-nativa" });
    expect(flujo.elegidos).toHaveLength(0);
    expect(flujo.descartados[0].motivo).toMatch(/audio ni vídeo/);
  });

  it("no vale desde el navegador ni sin declarar el medio emisor", () => {
    const navegador = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 10, { medioEmisor: "navegador" });
    expect(navegador.elegidos).toHaveLength(0);
    expect(navegador.descartados[0].motivo).toMatch(/app nativa o un servidor/);
    const sinDeclarar = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 10);
    expect(sinDeclarar.elegidos).toHaveLength(0);
    expect(sinDeclarar.descartados[0].motivo).toMatch(/app nativa o un servidor/);
  });

  it("lo privado solo va a la misma cuenta o por vínculo consentido", () => {
    const sinVinculo = { ...localSend, consentido: false };
    const ajeno = elegirEnlaces([sinVinculo], { syncDeviceId: "B" }, "archivo", 10, { medioEmisor: "app-nativa", clase: "privado", miUid: "yo" });
    expect(ajeno.elegidos).toHaveLength(0);
    expect(ajeno.descartados[0].motivo).toMatch(/misma cuenta o con vínculo consentido/);
    const propia = elegirEnlaces(
      [{ ...sinVinculo, alcanza: { uid: "yo" } }],
      { uid: "yo" },
      "archivo",
      10,
      { medioEmisor: "app-nativa", clase: "privado", miUid: "yo" },
    );
    expect(propia.elegidos).toHaveLength(1);
    const consentido = elegirEnlaces([localSend], { syncDeviceId: "B" }, "archivo", 10, { medioEmisor: "app-nativa", clase: "privado" });
    expect(consentido.elegidos).toHaveLength(1);
  });

  it("un LocalSend que no es local se descarta; el enlace StarSeed de siempre no cambia", () => {
    const porCuenta = enlace({ id: "cuenta:ls", tipo: "cuenta", protocolo: "localsend" });
    const r = elegirEnlaces([porCuenta, local], { syncDeviceId: "B" }, "archivo", 10, { medioEmisor: "app-nativa" });
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["local:1"]);
    expect(r.descartados[0].motivo).toMatch(/solo vale por un enlace local/);
  });
});

describe("red local de la app nativa (MLT1107A) — rango 0, respaldo del WebRTC", () => {
  const nativo = enlace({
    id: "nativo:192.168.1.20",
    tipo: "nativo",
    alcanza: { neuronDeviceId: "N-B", syncDeviceId: "B" },
    sinInternet: true,
    ruta: "misma-red-local",
    rttMs: 3,
    admite: { mensaje: true, archivo: true, flujo: false },
  });
  const webrtcNativo = enlace({ id: "local:nativo-abc123", tipo: "local", rttMs: 9, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: true } });

  it("es rango 0 (como el local) y va antes que cualquier P2P de la cuenta, el relé o LoRa", () => {
    const r = elegirEnlaces([lora, rele, cuentaLan, nativo], { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 }, "mensaje", 50);
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["nativo:192.168.1.20", "cuenta:B", "rele", "lora"]);
    expect(rangoEnlace(nativo)).toBe(0);
    expect(r.elegidos[0].motivo).toMatch(/red local de la app nativa/);
  });

  it("dentro del rango 0 el WebRTC va antes que el TCP aunque el TCP mida menos latencia", () => {
    const r = elegirEnlaces([nativo, webrtcNativo], { syncDeviceId: "B" }, "mensaje");
    expect(r.elegidos.map((e) => e.enlace.id)).toEqual(["local:nativo-abc123", "nativo:192.168.1.20"]);
    expect(r.elegidos[0].motivo).toMatch(/abrieron solas las dos apps nativas/);
  });

  it("llega por el id de neurona y nunca lleva flujos (lo dice con su motivo)", () => {
    expect(elegirEnlaces([nativo], { neuronDeviceId: "N-B" }, "mensaje").elegidos).toHaveLength(1);
    const flujo = elegirEnlaces([nativo], { neuronDeviceId: "N-B" }, "flujo");
    expect(flujo.elegidos).toHaveLength(0);
    expect(flujo.descartados[0].motivo).toMatch(/canal TCP de la app nativa no lleva audio, vídeo ni flujos/);
  });

  it("un archivo va por el TCP solo si es el único P2P; con un WebRTC al mismo aparato, por el WebRTC", () => {
    const soloTcp = elegirEnlaces([nativo, rele], { syncDeviceId: "B", identidadRele: "fp" }, "archivo");
    expect(enlacesParaReparto(soloTcp).map((e) => e.id)).toEqual(["nativo:192.168.1.20"]);
    const conCuenta = elegirEnlaces([cuentaLan, nativo], { syncDeviceId: "B" }, "archivo");
    expect(conCuenta.elegidos[0].enlace.id).toBe("nativo:192.168.1.20");
    expect(enlacesParaReparto(conCuenta).map((e) => e.id)).toEqual(["cuenta:B"]);
    const conLocal = elegirEnlaces([nativo, cuentaLan, webrtcNativo], { syncDeviceId: "B" }, "archivo");
    expect(enlacesParaReparto(conLocal).map((e) => e.id)).toEqual(["local:nativo-abc123", "cuenta:B"]);
  });

  it("si el TCP es el mejor y el WebRTC va a OTRO aparato de la misma persona, el archivo sigue por el TCP", () => {
    const n = enlace({ ...nativo, alcanza: { neuronDeviceId: "N-B", syncDeviceId: "B", uid: "u" } });
    const otroAparato = enlace({ id: "cuenta:P", tipo: "cuenta", ruta: "misma-red-local", alcanza: { syncDeviceId: "P", uid: "u" } });
    expect(enlacesParaReparto(elegirEnlaces([otroAparato, n], { uid: "u" }, "archivo")).map((e) => e.id)).toEqual(["nativo:192.168.1.20"]);
  });

  it("director: escalada agotada — cuando todos los enlaces son descartados, se devuelve empty elegidos con motivos", () => {
    const todosDescartados = [
      enlace({ id: "lora1", tipo: "lora", sinInternet: true, alcance: { difusion: true }, maxBytes: 200, admite: { mensaje: true, archivo: false, flujo: false } }),
      enlace({ id: "rele1", tipo: "rele", alcanza: { difusion: true }, admite: { mensaje: true, archivo: false, flujo: false } }),
      enlace({ id: "cuenta:X", tipo: "cuenta", ruta: "internet-directo", rttMs: 40, sinInternet: false, alcance: { syncDeviceId: "Z" }, admite: { mensaje: true, archivo: true, flujo: false } }),
    ];
    const r = elegirEnlaces(todosDescartados, { uid: "u1" }, "archivo", 500);
    expect(r.elegidos).toHaveLength(0);
    expect(r.descartados).toHaveLength(3);
    expect(r.descartados.every((d) => d.motivo === "no llega a ese destino")).toBe(true);
    expect(r.descartados.some((d) => d.motivo === "no está abierto ahora")).toBe(false);
  });
});
