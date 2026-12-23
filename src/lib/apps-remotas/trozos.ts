// (UNI1223A) Mensajes grandes por el canal de datos. Un fotograma pasa con facilidad de lo que un
// `RTCDataChannel` admite en un solo mensaje (64 KB en algunos motores, 256 KB en otros) y entonces no
// llega. Aquí se parte en trozos y se rearma. Puro: sin red ni reloj.

/** Caracteres por trozo: con la envoltura JSON queda por debajo de 64 KB. */
export const TROZO_MAX = 48_000;
/** Tope de trozos de un mensaje: por encima (unos 4 MB) se descarta en vez de llenar la memoria. */
export const TROZOS_MAX = 90;

export type TrozoVentana = { t: "ventana.trozo"; sesion: string; id: number; i: number; n: number; d: string };

/** Los textos que hay que mandar por el canal: el mensaje entero si cabe, o sus trozos en orden. */
export function partirMensaje(json: string, sesion: string, id: number): string[] {
  if (json.length <= TROZO_MAX) return [json];
  const n = Math.ceil(json.length / TROZO_MAX);
  if (n > TROZOS_MAX) return [];
  return Array.from({ length: n }, (_, i) =>
    JSON.stringify({ t: "ventana.trozo", sesion, id, i, n, d: json.slice(i * TROZO_MAX, (i + 1) * TROZO_MAX) } satisfies TrozoVentana),
  );
}

export function esTrozo(m: unknown): m is TrozoVentana {
  if (typeof m !== "object" || m === null) return false;
  const o = m as Record<string, unknown>;
  return o.t === "ventana.trozo" && typeof o.sesion === "string" && typeof o.d === "string" && o.d.length <= TROZO_MAX
    && Number.isInteger(o.id) && Number.isInteger(o.i) && Number.isInteger(o.n)
    && (o.n as number) > 0 && (o.n as number) <= TROZOS_MAX && (o.i as number) >= 0 && (o.i as number) < (o.n as number);
}

/** Rearma un mensaje cada vez (el canal va en orden): un trozo que no encaja descarta lo que hubiera. */
export function crearRearmador(): (trozo: TrozoVentana) => string | null {
  let id = -1;
  let partes: string[] = [];
  return (t) => {
    if (t.i === 0) { id = t.id; partes = []; }
    if (t.id !== id || t.i !== partes.length) { id = -1; partes = []; return null; }
    partes.push(t.d);
    if (partes.length < t.n) return null;
    const json = partes.join("");
    id = -1;
    partes = [];
    return json;
  };
}
