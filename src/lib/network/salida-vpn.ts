/**
 * VPN1223F · Salir a internet por un nodo StarSeed que ofrece VPN: pedirlo con una invitación, aprobarlo y quitarlo.
 * Habla con `servicios/salida-vpn`, que vive junto a la puerta de datos (mismo nombre, ruta `/vpn/*`). La clave privada nace
 * aquí, va al motor de este aparato y no sale de él; al nodo solo viaja la pública. La sesión se manda únicamente a la
 * dirección oficial de la puerta: una invitación nunca trae una dirección. Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { puertaA1 } from "@/lib/datos/puerta-a1";
import { leerUrlGuardada, urlPuertaValida } from "@/lib/datos/puerta-a1-tipos";

export interface AccesoVpn { id: string; nombre: string; aparato: string; estado: "pendiente" | "aprobado" | "activo"; hasta: number | null; ip: string | null; publica?: string | null }
export interface PersonaVpn extends AccesoVpn { correo: string; uso: { visto: number | null; bytes: number } | null }
export interface InvitacionVpn { id: string; nombre: string; dias: number; caduca: number }
export interface SalidaVpn { nodo: string; dueno: boolean; accesos: AccesoVpn[]; personas?: PersonaVpn[]; invitaciones?: InvitacionVpn[] }
interface Activado { ip: string; compartida: string; servidor: string; punto: string; nombre: string }

export interface ClienteSalida {
  /** null: este nodo no lo ofrece, no hay sesión o no contesta. */
  ver(): Promise<SalidaVpn | null>;
  /** Lanza un Error con el motivo, ya escrito para la persona. */
  orden<T = Record<string, never>>(orden: "invitar" | "pedir" | "aprobar" | "quitar" | "activar", datos: Record<string, unknown>): Promise<T>;
}

async function llamar(ruta: string, datos?: unknown): Promise<Response | null> {
  const fija = urlPuertaValida(process.env.NEXT_PUBLIC_PUERTA_DATOS_URL);
  const base = fija ?? ((await puertaA1().configurada()) ? leerUrlGuardada(window.localStorage, Date.now())?.url : null);
  if (!base) return null;
  const { createClient } = await import("@/utils/supabase/client");
  const jwt = (await createClient().auth.getSession()).data.session?.access_token;
  if (!jwt) return null;
  return fetch(`${base}/vpn/${ruta}`, {
    method: datos ? "POST" : "GET", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${jwt}`, ...(datos ? { "content-type": "application/json" } : {}) },
    body: datos ? JSON.stringify(datos) : undefined,
  });
}

export const salidaVpn: ClienteSalida = {
  async ver() {
    const r = await llamar("ver").catch(() => null);
    return r?.ok ? ((await r.json().catch(() => null)) as SalidaVpn | null) : null;
  },
  async orden<T>(orden: string, datos: Record<string, unknown>) {
    const r = await llamar(orden, datos).catch(() => null);
    if (!r) throw new Error("El nodo no contesta. Prueba en un momento.");
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(x.error || "El nodo no pudo hacerlo.");
    return x as T;
  },
};

/* ── Claves de WireGuard (X25519, RFC 7748). WebCrypto no la trae en todas las apps, así que va escrita aquí. ── */

// Sin literales `1n` ni `**`: el proyecto compila para navegadores en los que TypeScript no los admite.
const [CERO, UNO, OCHO, NUEVE, A24, BYTE] = [0, 1, 8, 9, 121665, 255].map(BigInt);
const P = (UNO << BigInt(255)) - BigInt(19);
const mod = (x: bigint) => ((x % P) + P) % P;
const cuadrado = (x: bigint) => mod(x * x);
const deBytes = (b: Uint8Array) => b.reduceRight((n, x) => (n << OCHO) | BigInt(x), CERO);
const base64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export function publicaDe(privada: Uint8Array): Uint8Array {
  const k = Uint8Array.from(privada);
  k[0] &= 248;
  k[31] = (k[31] & 127) | 64;
  const n = deBytes(k);
  let [x2, z2, x3, z3] = [UNO, CERO, NUEVE, UNO];
  for (let i = 254; i >= 0; i--) {
    const uno = (n >> BigInt(i)) & UNO;
    if (uno) [x2, z2, x3, z3] = [x3, z3, x2, z2];
    const [aa, bb] = [cuadrado(x2 + z2), cuadrado(x2 - z2)];
    const [da, cb] = [mod((x3 - z3) * (x2 + z2)), mod((x3 + z3) * (x2 - z2))];
    const e = aa - bb;
    x3 = cuadrado(da + cb);
    z3 = mod(NUEVE * cuadrado(da - cb));
    x2 = mod(aa * bb);
    z2 = mod(e * (aa + A24 * e));
    if (uno) [x2, z2, x3, z3] = [x3, z3, x2, z2];
  }
  let inverso = UNO;
  for (let base = z2, exp = P - BigInt(2); exp; exp >>= UNO, base = cuadrado(base)) if (exp & UNO) inverso = mod(inverso * base);
  let u = mod(x2 * inverso);
  return Uint8Array.from({ length: 32 }, () => { const x = Number(u & BYTE); u >>= OCHO; return x; });
}

/** Da de alta un acceso aprobado con una clave recién creada y devuelve su archivo de WireGuard. La privada solo va en él. */
export async function crearPerfil(cliente: ClienteSalida, id: string): Promise<{ texto: string; nombre: string }> {
  const privada = crypto.getRandomValues(new Uint8Array(32));
  const c = await cliente.orden<Activado>("activar", { id, publica: base64(publicaDe(privada)) });
  const texto = [
    "[Interface]", `PrivateKey = ${base64(privada)}`, `Address = ${c.ip}/32`, "DNS = 1.1.1.1, 9.9.9.9", "MTU = 1420", "",
    "[Peer]", `PublicKey = ${c.servidor}`, `PresharedKey = ${c.compartida}`, `Endpoint = ${c.punto}`, "AllowedIPs = 0.0.0.0/0", "PersistentKeepalive = 25", "",
  ].join("\n");
  return { texto, nombre: c.nombre };
}

/** Activa un acceso aprobado en ESTE aparato: lo entrega al motor. No enciende nada. */
export async function activarAqui(cliente: ClienteSalida, id: string, importar: (texto: string, nombre: string) => Promise<unknown>): Promise<boolean> {
  const { texto, nombre } = await crearPerfil(cliente, id);
  return Boolean(await importar(texto, nombre));
}
