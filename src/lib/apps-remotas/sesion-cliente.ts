// (UNI1223A) Lado que USA la ventana de otra neurona: pide, espera el «Prestar» de la persona en el otro
// aparato, recibe los fotogramas y corta. Puro salvo el temporizador de espera; el canal llega inyectado.
import type { MeshHandle } from "@/lib/network/webrtc-mesh";
import type { MensajeVentana } from "./cliente";
import { crearRearmador, esTrozo } from "./trozos";

export type FotogramaRemoto = { ancho: number; alto: number; src: string };
export type EstadoSesionRemota = {
  fase: "pidiendo" | "abierta" | "terminada";
  /** Por qué terminó (o por qué no empezó). */
  motivo: string | null;
  /** Último aviso del otro aparato: una entrada que no se pudo hacer. */
  aviso: string | null;
  fotograma: FotogramaRemoto | null;
};
export type SesionRemota = {
  readonly id: string;
  estado(): EstadoSesionRemota;
  alCambiar(cb: () => void): () => void;
  enviar(m: MensajeVentana): boolean;
  cortar(motivo?: string): void;
};

/** Lo que se espera a que alguien pulse «Prestar» en el otro aparato. */
export const ESPERA_PRESTAR_MS = 120_000;

/** Solo imágenes en base64: nada de URL que llegue de fuera. */
export function fuenteDeFotograma(datos: unknown): string | null {
  if (typeof datos !== "string" || !datos) return null;
  const src = datos.startsWith("data:") ? datos : `data:image/png;base64,${datos}`;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(src) ? src : null;
}

const medida = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const texto = (x: unknown, porDefecto: string): string => (typeof x === "string" && x ? x.slice(0, 300) : porDefecto);

export function abrirSesionRemota(
  mesh: Pick<MeshHandle, "onPeer" | "sendToPeer">,
  { destino, app, id, esperaMs = ESPERA_PRESTAR_MS }: { destino: string; app: string; id: string; esperaMs?: number },
): SesionRemota {
  let estado: EstadoSesionRemota = { fase: "pidiendo", motivo: null, aviso: null, fotograma: null };
  const oyentes = new Set<() => void>();
  const rearmar = crearRearmador();
  let baja: (() => void) | null = null;
  let espera: ReturnType<typeof setTimeout> | null = null;

  const poner = (p: Partial<EstadoSesionRemota>) => {
    estado = { ...estado, ...p };
    for (const f of [...oyentes]) f();
  };
  const terminar = (motivo: string) => {
    if (estado.fase === "terminada") return;
    if (espera) clearTimeout(espera);
    espera = null;
    baja?.();
    baja = null;
    poner({ fase: "terminada", motivo, fotograma: null, aviso: null });
  };
  const cortar = (motivo = "Dejaste de usar esta ventana.") => {
    if (estado.fase === "terminada") return;
    mesh.sendToPeer(destino, JSON.stringify({ t: "ventana.cortar", sesion: id }));
    terminar(motivo);
  };
  const recibir = (m: Record<string, unknown>) => {
    if (m.sesion !== id) return;
    if (esTrozo(m)) {
      const json = rearmar(m);
      if (json) leer(json);
      return;
    }
    switch (m.t) {
      case "ventana.aceptada":
        if (espera) clearTimeout(espera);
        espera = null;
        poner({ fase: "abierta" });
        break;
      case "ventana.cuadro": {
        const f = m.fotograma as { ancho?: unknown; alto?: unknown; datos?: unknown } | undefined;
        const src = fuenteDeFotograma(f?.datos);
        if (estado.fase === "abierta" && f && src && medida(f.ancho) && medida(f.alto)) poner({ fotograma: { ancho: f.ancho, alto: f.alto, src } });
        break;
      }
      case "ventana.aviso":
        poner({ aviso: texto(m.motivo, "El otro aparato no pudo hacer eso.") });
        break;
      case "ventana.denegado":
        terminar(texto(m.motivo, "El otro aparato no prestó la ventana."));
        break;
      case "ventana.cerrada":
        terminar(texto(m.motivo, "El otro aparato cerró la ventana."));
        break;
    }
  };
  const leer = (data: string) => {
    if (!data.includes('"ventana.')) return;
    try {
      const m = JSON.parse(data) as unknown;
      if (typeof m === "object" && m !== null) recibir(m as Record<string, unknown>);
    } catch { /* no era para esta ventana */ }
  };

  baja = mesh.onPeer({
    onMessage: (de, data) => { if (de === destino) leer(data); },
    onState: (p) => { if (p.deviceId === destino && p.state !== "connected") terminar("Se perdió la conexión con ese aparato."); },
  });
  // `onPeer` entrega el estado actual al momento: si ya estaba caído, la sesión terminó antes de tener la baja.
  if ((estado as EstadoSesionRemota).fase === "terminada") {
    baja();
    baja = null;
  } else if (!mesh.sendToPeer(destino, JSON.stringify({ t: "ventana.pedir", sesion: id, app }))) {
    terminar("Ese aparato no está conectado ahora mismo.");
  } else {
    espera = setTimeout(() => cortar("Nadie aceptó en el otro aparato. Pulsa «Prestar» allí cuando salga el aviso."), esperaMs);
  }

  return {
    id,
    estado: () => estado,
    alCambiar: (cb) => { oyentes.add(cb); return () => { oyentes.delete(cb); }; },
    enviar: (m) => {
      if (estado.fase !== "abierta") return false;
      if (estado.aviso) poner({ aviso: null });
      return mesh.sendToPeer(destino, JSON.stringify(m));
    },
    cortar,
  };
}
