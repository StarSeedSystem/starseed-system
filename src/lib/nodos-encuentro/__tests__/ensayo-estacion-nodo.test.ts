/** Ensayo completo de una estación por un nodo propio (POT1223K): anfitrión y dos oyentes, privada y pública. */
import { afterEach, describe, expect, it } from "vitest";
import type { ParametrosSesion, TipoAccion } from "@/lib/estaciones/transmision-parametrica";
import { crearLlaves, firmar, temaPrivado, temaPublico, type FichaSesion } from "@/lib/estaciones/cripto-estacion";
import { EstadoSesion, sanearFicha, type AccionLinea } from "@/lib/estaciones/transmision-parametrica";
import { SesionEnVivo } from "@/lib/estaciones/sesion-en-vivo";
import { cerrarTodo, hasta, montarNodoReal, type Participante } from "./ayuda-nodo-real";
import { crearCanalRele } from "@/lib/estaciones/canal-rele";

afterEach(async () => {
  expect(await cerrarTodo()).toEqual({ temporizadores: 0, socketsAbiertos: 0, puertosAbiertos: 0 });
});

/** Crea una ficha de estación mínima para pruebas. */
async function fichaEstacion(op: { privada: boolean; fuente?: "omnifrecuencias" | "audiomorphic" }): Promise<{
  ficha: FichaSesion;
  llaves: { publica: string; privada: CryptoKey };
  token: string | null;
}> {
  const llaves = await crearLlaves();
  const id = await import("@/lib/estaciones/cripto-estacion").then((m) => m.idDeLlave(llaves.publica));
  const params: ParametrosSesion = {
    tipo: op.fuente ?? "omnifrecuencias",
    entonacion: { osciladores: [{ id: "o1", f: 432, onda: "sine", vol: 0.5, x: 0, y: 0, z: 0 }], volumen: 0.7 },
  };
  const ficha = sanearFicha({
    v: 1,
    id,
    fuente: op.fuente ?? "omnifrecuencias",
    titulo: "Estación de prueba",
    enlace: "/estaciones/prueba",
    pk: llaves.publica,
    privada: op.privada,
    params,
    creada: Date.now(),
  })!;
  const token = op.privada ? (await import("@/lib/estaciones/cripto-estacion")).crearToken() : null;
  return { ficha, llaves, token };
}

/** Conecta un participante a la estación por el nodo real. */
async function entrarEstacion(
  nodo: ReturnType<typeof montarNodoReal>,
  ficha: FichaSesion,
  token: string | null,
  llave?: CryptoKey | null,
  id = "p",
): Promise<{ sesion: SesionEnVivo; fotos: ReturnType<SesionEnVivo["foto"]>[] }> {
  const { pedirPase } = await import("@/lib/nodos-encuentro/nodos");
  const { temaPrivado, temaPublico } = await import("@/lib/estaciones/cripto-estacion");
  const tema = ficha.privada ? await temaPrivado(ficha.id, token!) : temaPublico(ficha.id);
  const pase = await pedirPase(nodo.ficha, tema, 3600);
  if (!pase.ok) throw new Error(pase.motivo);

  const { SocketCliente } = await import("./ayuda-nodo-real");
  const canal = crearCanalRele(tema, {
    nodo: { url: nodo.ficha.url, pase: pase.pase, modo: "nodo" },
    WebSocketImpl: SocketCliente as unknown as typeof WebSocket,
  });

  const sesion = new SesionEnVivo({
    ficha,
    token,
    llave: llave ?? null,
    referencia: !!llave,
    canales: [canal],
    margenMs: 100,
    latidoMs: 5000,
  });
  sesion.arrancar();

  const fotos: ReturnType<SesionEnVivo["foto"]>[] = [];
  const baja = sesion.suscribir((f) => fotos.push(f));
  await hasta(() => expect(canal.estado().fase).toBe("abierto"));

  return { sesion, fotos };
}

describe("estación por nodo privado", () => {
  it("el anfitrión controla y los oyentes reciben acciones firmadas; oyente que manda control es ignorado", async () => {
    const nodo = await montarNodoReal("privado");
    const { ficha, llaves, token } = await fichaEstacion({ privada: true });

    const anfitrion = await entrarEstacion(nodo, ficha, token, llaves.privada, "anfitrion");
    const oyente1 = await entrarEstacion(nodo, ficha, token, null, "oyente1");
    const oyente2 = await entrarEstacion(nodo, ficha, token, null, "oyente2");

    // El anfitrión inicia la reproducción
    const r = await anfitrion.sesion.accion("iniciar", { enMs: 200 });
    expect(r.ok).toBe(true);

    // Los dos oyentes reciben la acción firmada
    await hasta(() => {
      const pos1 = oyente1.sesion.foto().posicion;
      const pos2 = oyente2.sesion.foto().posicion;
      expect(pos1.fase).toBe("sonando");
      expect(pos2.fase).toBe("sonando");
    });

    // Un oyente intenta mandar una acción de control (debería ser ignorada)
    await expect(
      oyente1.sesion.accion("pausar", { enMs: 200 }),
    ).resolves.toEqual(expect.objectContaining({ ok: false, motivo: "Solo quien emite la estación puede cambiarla para todos." }));
  });

  it("estación privada con token incorrecto no recibe mensajes del anfitrión (sala distinta)", async () => {
    const nodo = await montarNodoReal("privado");
    const { ficha, llaves, token } = await fichaEstacion({ privada: true });

    // Anfitrión con token correcto
    const anfitrion = await entrarEstacion(nodo, ficha, token, llaves.privada, "anfitrion");

    // Oyente con token incorrecto: entra en sala distinta (tema distinto)
    const tokenMal = token + "x";
    const { pedirPase } = await import("@/lib/nodos-encuentro/nodos");
    const { temaPrivado } = await import("@/lib/estaciones/cripto-estacion");
    const { SocketCliente } = await import("./ayuda-nodo-real");
    const temaMal = await temaPrivado(ficha.id, tokenMal);
    const paseMal = await pedirPase(nodo.ficha, temaMal, 3600);
    if (!paseMal.ok) return; // El pase ya falla, que es lo esperado
    const canalMal = crearCanalRele(temaMal, {
      nodo: { url: nodo.ficha.url, pase: paseMal.pase, modo: "nodo" },
      WebSocketImpl: SocketCliente as unknown as typeof WebSocket,
    });
    await hasta(() => expect(canalMal.estado().fase).toBe("abierto"));

    const sesionMal = new SesionEnVivo({
      ficha,
      token: tokenMal,
      llave: null,
      referencia: false,
      canales: [canalMal],
      margenMs: 100,
    });
    sesionMal.arrancar();

    // El anfitrión envía una acción
    await anfitrion.sesion.accion("iniciar", { enMs: 100 });
    await hasta(() => expect(anfitrion.sesion.foto().posicion.fase).toBe("sonando"));

    // La sesión con token malo NO recibe el mensaje (está en sala distinta)
    await new Promise((r) => setTimeout(r, 500));
    expect(sesionMal.foto().posicion.fase).toBe("esperando");
  });
});

describe("estación por nodo público", () => {
  it("sin token se accede; oyente que llega tarde queda en el mismo punto", async () => {
    const nodo = await montarNodoReal("publico");
    const { ficha, llaves, token } = await fichaEstacion({ privada: false });
    expect(token).toBeNull();

    const anfitrion = await entrarEstacion(nodo, ficha, null, llaves.privada, "anfitrion");
    const oyente1 = await entrarEstacion(nodo, ficha, null, null, "oyente1");

    // Anfitrión inicia, pausa, cambia volumen
    await anfitrion.sesion.accion("iniciar", { enMs: 100 });
    await hasta(() => expect(oyente1.sesion.foto().posicion.fase).toBe("sonando"));

    await anfitrion.sesion.accion("pausar", { enMs: 100 });
    await hasta(() => expect(oyente1.sesion.foto().posicion.fase).toBe("pausada"));

    await anfitrion.sesion.accion("volumen", { volumen: 0.3, enMs: 100 });
    await hasta(() => expect(oyente1.sesion.foto().posicion.volumen).toBe(0.3));

    // Un segundo oyente llega tarde
    const oyente2 = await entrarEstacion(nodo, ficha, null, null, "oyente2");
    await hasta(() => {
      const pos1 = oyente1.sesion.foto().posicion;
      const pos2 = oyente2.sesion.foto().posicion;
      expect(pos2.fase).toBe(pos1.fase);
      expect(pos2.posicionMs).toBe(pos1.posicionMs);
      expect(pos2.volumen).toBe(pos1.volumen);
    });
  });

  it("un mensaje alterado por el nodo se descarta (firma inválida en estación pública)", async () => {
    const nodo = await montarNodoReal("publico");
    const { ficha, llaves, token } = await fichaEstacion({ privada: false });
    expect(token).toBeNull();

    const anfitrion = await entrarEstacion(nodo, ficha, null, llaves.privada, "anfitrion");
    const oyente = await entrarEstacion(nodo, ficha, null, null, "oyente");

    // El anfitrión envía una acción
    await anfitrion.sesion.accion("iniciar", { enMs: 100 });
    await hasta(() => expect(oyente.sesion.foto().posicion.fase).toBe("sonando"));

    // Simulamos un mensaje alterado por el nodo: firma inválida en estación pública (sin cifrado)
    const accionFalsa: AccionLinea = { n: 888, t: Date.now() + 500, tipo: "terminar" };
    const sobreFalso = JSON.stringify({
      t: "est",
      s: ficha.id,
      e: "accion",
      d: JSON.stringify(accionFalsa),
      f: "firma-invalida",
    });
    // El canal del anfitrión envía al nodo, que lo reenvía al oyente
    anfitrion.sesion["canales"][0].enviar(sobreFalso);
    await hasta(() => expect(oyente.sesion.foto().descartados).toBeGreaterThan(0));
    // La estación no terminó
    expect(oyente.sesion.foto().posicion.fase).toBe("sonando");
  });
});