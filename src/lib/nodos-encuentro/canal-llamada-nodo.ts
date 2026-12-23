/**
 * canal-llamada-nodo — señales de una llamada por un nodo propio, para dos o más personas (NEN1222E).
 * Contrato: `architecture/nodo-encuentro-1222.md` §2 y §3. Mismos mensajes `llc.*` y mismo saneado que `canal-enlace-local.ts`,
 * pero cada texto va sellado (el nodo no lo puede leer) y la presencia es un mapa por participante. Nunca lanza.
 * «dentro» solo cuando el nodo contestó «listo». «denegado» es el error final: no se reintenta.
 */
import { sanearSenal } from "@/lib/llamadas/negociacion";
import { sanearMeta } from "@/lib/llamadas/presencia";
import type { ConexionCanal, EstadoCanal } from "@/lib/llamadas/senalizacion";
import type { MetaPresencia, SenalLlamada } from "@/lib/llamadas/tipos";
import { leerInvitacionNodo, motivoNoUsable, urlWs, type InvitacionNodo } from "@/lib/nodos-encuentro/nodos";
import { abrirSobre, sellarSobre } from "@/lib/nodos-encuentro/sobre";

const REPETICION_MS = 10_000;
const CADUCIDAD_MS = 30_000;
const ESPERA_LISTO_MS = 10_000;
const REINTENTO_MAX_MS = 30_000;
/** Una conexión que duró esto fue buena: la próxima caída vuelve a empezar en 1 s. */
const ESTABLE_MS = 10_000;
const MAX_COLA = 64;
const MAX_TRAMA = 64_000;

type MensajeCanal =
  | { t: "llc.pres"; s: string; meta: MetaPresencia }
  | { t: "llc.senal"; s: string; senal: SenalLlamada }
  | { t: "llc.fuera"; s: string; id: string };

export interface OpcionesCanalNodo {
  invitacion: InvitacionNodo;
  sesionId: string;
  /** Mi id de participante (`<uid>:<pestaña>`). */
  clave: string;
  /** Sin indicar, el del entorno; `null` = este medio no tiene. */
  WebSocketImpl?: typeof WebSocket | null;
  poner?: (fn: () => void, ms: number) => unknown;
  quitar?: (h: unknown) => void;
  ahora?: () => number;
}

/** Objeto de un JSON ajeno, o vacío si no lo es. */
function leerObjeto(texto: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(texto);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function emitir<T>(oyentes: Set<(v: T) => void>, v: T): void {
  for (const cb of Array.from(oyentes)) {
    try { cb(v); } catch { /* un oyente roto no tumba a los demás */ }
  }
}

function apuntar<T>(oyentes: Set<(v: T) => void>, cb: (v: T) => void): () => void {
  oyentes.add(cb);
  return () => { oyentes.delete(cb); };
}

export function abrirCanalLlamadaPorNodo(op: OpcionesCanalNodo): ConexionCanal {
  const { sesionId, clave } = op;
  const inv = leerInvitacionNodo(op.invitacion);
  const direccion = inv && !motivoNoUsable(inv.u) ? urlWs(inv.u, "llamada") : null;
  const Impl = op.WebSocketImpl === undefined ? globalThis.WebSocket : op.WebSocketImpl;
  const poner = op.poner ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const quitar = op.quitar ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const ahora = op.ahora ?? Date.now;

  const oyentesPresencia = new Set<(p: MetaPresencia[]) => void>();
  const oyentesSenal = new Set<(s: SenalLlamada) => void>();
  const oyentesSuscrito = new Set<(ok: boolean) => void>();
  const oyentesEstado = new Set<(e: EstadoCanal) => void>();
  const otros = new Map<string, { meta: MetaPresencia; vista: number }>();
  const citas: Record<"latido" | "espera" | "reintento", unknown> = { latido: null, espera: null, reintento: null };
  let miMeta: MetaPresencia | null = null;
  let cola: SenalLlamada[] = [];
  let socket: WebSocket | null = null;
  let estado: EstadoCanal = "conectando";
  let listoDesde = 0;
  let intentos = 0;
  let cerrado = false;
  // El cifrado es asíncrono: una fila por sentido conserva el orden (la oferta antes que sus candidatos).
  let salida: Promise<void> = Promise.resolve();
  let entrada: Promise<void> = Promise.resolve();

  const citar = (cual: keyof typeof citas, fn?: () => void, ms = 0) => {
    if (citas[cual] !== null) quitar(citas[cual]);
    citas[cual] = fn ? poner(() => { citas[cual] = null; fn(); }, ms) : null;
  };
  const abierto = () => estado === "dentro" && socket?.readyState === 1;
  const lista = () =>
    [...(miMeta ? [miMeta] : []), ...Array.from(otros.values(), (o) => o.meta)].sort((a, b) => a.unido - b.unido || (a.id < b.id ? -1 : 1));
  const avisarPresencia = () => emitir(oyentesPresencia, lista());
  const pasarA = (e: EstadoCanal) => {
    if (estado !== e) emitir(oyentesEstado, (estado = e));
    emitir(oyentesSuscrito, false);
  };

  const encolar = (s: SenalLlamada) => { cola = [...cola, s].slice(-MAX_COLA); };
  const mandar = (msg: MensajeCanal) => {
    salida = salida.then(async () => {
      if (!inv) return;
      let c = await sellarSobre(inv.k, inv.s, JSON.stringify(msg));
      // Una foto incrustada puede no caber en el sobre: mejor verse sin foto que no verse.
      if (!c && msg.t === "llc.pres") c = await sellarSobre(inv.k, inv.s, JSON.stringify({ ...msg, meta: { ...msg.meta, avatar: null } }));
      if (!c) return;
      if (abierto()) socket?.send(JSON.stringify({ t: "sob", c }));
      else if (msg.t === "llc.senal") encolar(msg.senal);
    }).catch(() => undefined);
  };
  const presentarme = () => { if (miMeta && abierto()) mandar({ t: "llc.pres", s: sesionId, meta: miMeta }); };

  const recibir = (msg: Record<string, unknown>) => {
    if (msg.s !== sesionId) return;
    if (msg.t === "llc.pres") {
      // Nadie puede presentarse con un id inválido ni con el mío.
      const id = (msg.meta as { id?: unknown } | null | undefined)?.id;
      if (typeof id !== "string" || !id || id.length > 120 || id === clave || id === miMeta?.id) return;
      const meta = sanearMeta(msg.meta, id);
      if (!meta) return;
      const nuevo = !otros.has(id);
      otros.set(id, { meta, vista: ahora() });
      avisarPresencia();
      if (nuevo) presentarme();
    } else if (msg.t === "llc.senal") {
      const senal = sanearSenal(msg.senal);
      if (senal && !(senal.tipo === "senal" && senal.para !== clave)) emitir(oyentesSenal, senal);
    } else if (msg.t === "llc.fuera" && typeof msg.id === "string" && otros.delete(msg.id)) avisarPresencia();
  };

  /** Suelta el socket sin que sus eventos vuelvan a tocar el canal. */
  const abandonar = () => {
    const s = socket;
    socket = null;
    if (!s) return;
    s.onopen = s.onmessage = s.onclose = null;
    try { s.close(); } catch { /* ya estaba cerrado */ }
  };
  const denegar = () => {
    cerrado = true;
    citar("latido");
    cola = [];
    otros.clear();
    pasarA("denegado");
    avisarPresencia();
  };
  const caida = (codigo?: number) => {
    abandonar();
    citar("espera");
    if (cerrado) return;
    if (codigo === 1008) return denegar();
    if (estado === "dentro" && ahora() - listoDesde >= ESTABLE_MS) intentos = 0;
    citar("reintento", conectar, Math.min(REINTENTO_MAX_MS, 1000 * 2 ** intentos++));
    pasarA("reconectando");
  };
  const alListo = () => {
    citar("espera");
    listoDesde = ahora();
    estado = "dentro";
    presentarme();
    for (const senal of cola.splice(0)) mandar({ t: "llc.senal", s: sesionId, senal });
    emitir(oyentesEstado, estado);
    emitir(oyentesSuscrito, true);
  };

  function conectar(): void {
    if (!inv || !direccion || typeof Impl !== "function" || !globalThis.crypto?.subtle) return denegar();
    let s: WebSocket;
    try {
      s = new Impl(direccion);
    } catch {
      return denegar(); // el navegador no deja usar esa dirección: repetir no lo cambia
    }
    socket = s;
    citar("espera", () => caida(), ESPERA_LISTO_MS);
    s.onopen = () => {
      if (cerrado) return;
      try { s.send(JSON.stringify({ t: "hola", v: 1, sala: inv.s, pase: inv.p })); } catch { /* lo dirá el cierre */ }
    };
    s.onmessage = (ev: MessageEvent<unknown>) => {
      if (cerrado || typeof ev.data !== "string" || ev.data.length > MAX_TRAMA) return;
      const o = leerObjeto(ev.data);
      if (o.t === "listo" && estado !== "dentro") return alListo();
      if (o.t !== "sob" || estado !== "dentro") return;
      entrada = entrada.then(async () => {
        const texto = await abrirSobre(inv.k, inv.s, o.c);
        if (texto && !cerrado) recibir(leerObjeto(texto));
      }).catch(() => undefined);
    };
    s.onclose = (ev?: CloseEvent) => caida(ev?.code);
  }

  const latido = () => {
    citar("latido", latido, REPETICION_MS);
    presentarme();
    const antes = otros.size;
    for (const [id, o] of Array.from(otros)) if (ahora() - o.vista >= CADUCIDAD_MS) otros.delete(id);
    if (otros.size < antes) avisarPresencia();
  };

  citar("latido", latido, REPETICION_MS);
  conectar();

  return {
    sesionId,
    tema: `nodo:${sesionId}`,
    clave: () => clave,
    suscrito: () => !cerrado && abierto(),
    estado: () => (cerrado && estado === "dentro" ? "reconectando" : estado),
    presencia: lista,
    onPresencia: (cb) => apuntar(oyentesPresencia, cb),
    onSenal: (cb) => apuntar(oyentesSenal, cb),
    onSuscrito: (cb) => apuntar(oyentesSuscrito, cb),
    onEstado: (cb) => apuntar(oyentesEstado, cb),
    enviar(senal) {
      if (cerrado) return;
      if (abierto()) mandar({ t: "llc.senal", s: sesionId, senal });
      else encolar(senal);
    },
    publicar(meta) {
      if (cerrado) return;
      miMeta = meta;
      presentarme();
      avisarPresencia();
    },
    retirar() {
      if (cerrado || !miMeta) return;
      miMeta = null;
      mandar({ t: "llc.fuera", s: sesionId, id: clave });
      avisarPresencia();
    },
    soltar() {
      if (cerrado) return;
      cerrado = true;
      citar("latido");
      citar("espera");
      citar("reintento");
      for (const o of [oyentesPresencia, oyentesSenal, oyentesSuscrito, oyentesEstado]) o.clear();
      miMeta = null;
      otros.clear();
      mandar({ t: "llc.fuera", s: sesionId, id: clave });
      void salida.then(abandonar); // la despedida se sella y sale antes de cerrar
    },
  };
}
