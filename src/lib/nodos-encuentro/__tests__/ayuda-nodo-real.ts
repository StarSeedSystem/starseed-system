/**
 * Ayuda del ensayo (POT1223J): el nodo de encuentro de verdad en un puerto libre de 127.0.0.1 y participantes que entran con
 * `canal-llamada-nodo.ts`. Apunta todo lo que abre —puertos, sockets y temporizadores— para comprobar al final que se cerró.
 */
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { vi } from "vitest";
import * as ws from "ws";
import type { MetaPresencia, SenalLlamada } from "@/lib/llamadas/tipos";
import { crearNodo } from "../../../../servicios/nodo-encuentro/servidor.mjs";
import { abrirCanalLlamadaPorNodo } from "../canal-llamada-nodo";
import type { InvitacionNodo, ModoNodo, NodoEncuentro } from "../nodos";

/** El lector de tramas de `ws`, que sus tipos no declaran: quita la máscara con la que viaja lo que manda un cliente. */
const { Receiver } = ws as unknown as {
  Receiver: new (o: { isServer: boolean }) => { write(trozo: Buffer): void; on(e: "message", cb: (datos: Buffer) => void): void };
};

const citas = new Set<unknown>();
const sockets: ws.WebSocket[] = [];
const canales: Array<{ soltar(): void }> = [];
const nodos: Array<{ url: string; cerrar(): Promise<void> }> = [];

export const hasta = (fn: () => void) => vi.waitFor(fn, { interval: 10, timeout: 10_000 });
/** Conexiones que los participantes han intentado en esta prueba. */
export const intentos = () => sockets.length;

/** En un navegador un fallo de red solo cierra el socket; en `ws` un «error» sin oyente tumbaría el proceso. */
class SocketCliente extends ws.WebSocket {
  constructor(url: string) {
    super(url);
    this.on("error", () => {});
    sockets.push(this);
  }
}

/** Arranca el servidor real. `caer()` corta los cables sin despedirse; `volver()` lo levanta en el mismo puerto y con el mismo token. */
export async function montarNodoReal(modo: ModoNodo = "privado") {
  const token = modo === "privado" ? `${crypto.randomUUID()}${crypto.randomUUID()}` : "";
  /** Cada texto que llegó al servidor por un WebSocket, ya sin máscara. */
  const llegado: string[] = [];
  const cables = new Set<Duplex>();
  let desfase = 0;

  async function arrancar(puerto: number) {
    const nodo = crearNodo({
      entorno: { NODO_HOST: "127.0.0.1", NODO_PUERTO: `${puerto}`, NODO_MODO: modo, NODO_TOKEN: token } as unknown as NodeJS.ProcessEnv,
      ahora: () => Date.now() + desfase,
      registrar: () => {},
    });
    nodo.http.prependListener("upgrade", (_req: IncomingMessage, cable: Duplex) => {
      cables.add(cable);
      const lector = new Receiver({ isServer: true });
      lector.on("message", (datos) => void llegado.push(datos.toString()));
      cable.on("data", (trozo: Buffer) => lector.write(Buffer.from(trozo))); // copia: el lector quita la máscara ahí mismo
    });
    return { nodo, puerto: await nodo.escuchar() };
  }

  let vivo = await arrancar(0);
  const { puerto } = vivo;
  const url = `http://127.0.0.1:${puerto}`;
  nodos.push({ url, cerrar: () => vivo.nodo.cerrar() });
  const ficha: NodoEncuentro = { id: "n1", nombre: "Nodo de ensayo", url, modo, ...(token ? { token } : {}) };
  const caer = async () => {
    cables.forEach((c) => c.destroy());
    cables.clear();
    await vivo.nodo.cerrar();
  };
  const volver = async () => void (vivo = await arrancar(puerto));
  return { ficha, token, llegado, adelantar: (ms: number) => void (desfase += ms), caer, volver };
}

/** Una persona entra con su invitación y publica su presencia. */
export function entrar(invitacion: InvitacionNodo, id: string, unido: number) {
  const meta: MetaPresencia = { id, uid: null, nombre: `Persona ${id}`, avatar: null, invitado: true, micro: true, camara: false, pantalla: false, unido };
  const poner = (fn: () => void, ms: number) => {
    const cita: NodeJS.Timeout = setTimeout(() => { citas.delete(cita); fn(); }, ms);
    citas.add(cita);
    return cita;
  };
  const quitar = (cita: unknown) => (citas.delete(cita), clearTimeout(cita as NodeJS.Timeout));
  const canal = abrirCanalLlamadaPorNodo({ invitacion, sesionId: "ensayo", clave: id, WebSocketImpl: SocketCliente as unknown as typeof WebSocket, poner, quitar });
  canales.push(canal);
  const senales: SenalLlamada[] = [];
  canal.onSenal((s) => senales.push(s));
  canal.publicar(meta);
  return { id, meta, canal, senales, ids: () => canal.presencia().map((p) => p.id) };
}
export type Participante = ReturnType<typeof entrar>;

/** Cuelga a todos, para los nodos y cuenta lo que haya quedado abierto. */
export async function cerrarTodo() {
  canales.splice(0).forEach((c) => c.soltar());
  const abiertos = () => sockets.filter((s) => s.readyState !== s.CLOSED).length;
  for (let i = 0; abiertos() && i < 200; i++) await new Promise((ok) => setTimeout(ok, 10));
  const cuenta = { temporizadores: citas.size, socketsAbiertos: abiertos(), puertosAbiertos: 0 };
  for (const { url, cerrar } of nodos.splice(0)) {
    await cerrar();
    if (await fetch(`${url}/salud`).then(() => true, () => false)) cuenta.puertosAbiertos++;
  }
  sockets.splice(0).forEach((s) => s.terminate());
  citas.forEach((c) => clearTimeout(c as NodeJS.Timeout));
  citas.clear();
  return cuenta;
}
