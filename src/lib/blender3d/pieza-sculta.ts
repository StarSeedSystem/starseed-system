/**
 * Piezas 3D con Sculta (REP-wrong-nebula-sculta). La persona pide una pieza con sus palabras; un modelo la escribe en el lenguaje de
 * Sculta y el motor (MIT, WebAssembly, sin tarjeta gráfica) la construye, comprueba que esté cerrada y la exporta.
 * Nada se descarga hasta el primer uso. La versión va fijada y el navegador rechaza lo que no coincida con su huella.
 * Corre en un Worker propio, nunca en el hilo del OS. Sin Worker o WebAssembly se explica qué hacer desde otro aparato.
 */
import type { AuroraActionContext, AuroraActionResult } from "@/lib/aurora/actions";

export const VERSION_SCULTA = "0.6.0";
export const PESO_MOTOR = "3,1 MB";
const ORIGENES = ["https://cdn.jsdelivr.net/npm", "https://unpkg.com"];
const PIEZAS_MOTOR = {
  js: { ruta: "lib/edge.mjs", huella: "sha384-v+MQwQAe/4wfKX01/z/Ikq8UyojAn6EXxCSxSCGZAd63F9AD9vsD9gDMHdXu5mDI" },
  wasm: { ruta: "wasm/sculta.wasm", huella: "sha384-u+iLilRCxkZLQkWECf6xqfgmG729EdB7FsdX4+SMtRK/yKN5fR9fiillLkblCahd" },
} as const;
/** Formatos que el motor escribe solo en el navegador (FBX y .blend necesitan Blender; leer STEP, otra herramienta). */
export const FORMATOS_PIEZA: Readonly<Record<string, string>> = {
  glb: "model/gltf-binary", "3mf": "model/3mf", stl: "model/stl", step: "model/step", obj: "model/obj", svg: "image/svg+xml", png: "image/png",
};
const MAX_CODIGO = 20_000, INTENTOS = 3, TIEMPO_MS = 60_000;

export interface MedidasParte { watertight: boolean; volume: number; size: number[] }
export interface PiezaHecha { partes: Record<string, MedidasParte>; avisos: string[]; archivos: Record<string, Uint8Array<ArrayBuffer>> }
export interface MotorSculta { guia: string; construir(codigo: string, formatos: string[]): Promise<PiezaHecha>; cerrar(): void }
export interface DepsPieza {
  abrirMotor: () => Promise<MotorSculta>;
  pedirCodigo: (sistema: string, pedido: string) => Promise<string | null>;
  entregar: (archivos: File[]) => Promise<void>;
}

/** Lo que se añade al módulo del motor dentro del Worker. Cada pieza usa una sesión nueva: un fallo no deja restos. */
const PUENTE_WORKER = `
;{ let motor; self.onmessage = async ({ data }) => { try {
  if (data.wasm) { motor = await loadSculta(data.wasm); self.postMessage({ ok: true, dato: motor.spec() }); return; }
  const s = motor.createSession();
  try {
    const o = s.eval(data.codigo, { strict: true });
    if (!o.ok) throw new Error(o.text);
    const archivos = {}; for (const f of data.formatos) archivos[f] = s.exportSceneBytes(f).slice();
    self.postMessage({ ok: true, dato: { partes: o.parts, avisos: o.warnings || [], archivos } });
  } finally { s.free(); }
} catch (e) { self.postMessage({ ok: false, motivo: String((e && e.message) || e) }); } }; }`;

async function bajar(p: { ruta: string; huella: string }): Promise<ArrayBuffer> {
  for (const origen of ORIGENES) {
    const r = await fetch(`${origen}/sculta-3d@${VERSION_SCULTA}/${p.ruta}`, { integrity: p.huella, credentials: "omit", referrerPolicy: "no-referrer" }).catch(() => null);
    const datos = r?.ok ? await r.arrayBuffer().catch(() => null) : null;
    if (datos) return datos;
  }
  throw new Error(`No pude descargar el motor de piezas 3D (${PESO_MOTOR}). Revisa la conexión y vuelve a pedírmelo, o pídelo desde otro de tus aparatos.`);
}

/** Abre el motor en este aparato. Lanza con un texto claro si no cabe o no se pudo bajar. */
export async function abrirMotorSculta(): Promise<MotorSculta> {
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
    throw new Error("Este aparato no puede construir piezas 3D. Abre StarSeed OS en otro de tus aparatos con un navegador actual y pídemela ahí.");
  }
  const [js, wasm] = await Promise.all([bajar(PIEZAS_MOTOR.js), bajar(PIEZAS_MOTOR.wasm)]);
  const url = URL.createObjectURL(new Blob([js, PUENTE_WORKER], { type: "text/javascript" }));
  const w = new Worker(url, { type: "module" });
  const cerrar = () => { w.terminate(); URL.revokeObjectURL(url); };
  const pedir = <T,>(mensaje: unknown): Promise<T> => new Promise<T>((bien, mal) => {
    const plazo = setTimeout(() => { cerrar(); mal(new MotorParado("La pieza tardó más de un minuto y la detuve. Pídemela más sencilla.")); }, TIEMPO_MS);
    w.onmessage = ({ data }) => { clearTimeout(plazo); if (data.ok) bien(data.dato as T); else mal(new Error(data.motivo)); };
    w.onerror = () => { clearTimeout(plazo); cerrar(); mal(new MotorParado("El motor de piezas 3D no pudo arrancar en este aparato. Prueba desde otro.")); };
    w.postMessage(mensaje);
  });
  const guia = await pedir<string>({ wasm }).catch((e: unknown) => { cerrar(); throw e; });
  return { guia, cerrar, construir: (codigo, formatos) => pedir<PiezaHecha>({ codigo, formatos }) };
}
/** El fallo no es del código de la pieza (motor parado, entrega): no hay que pedirle otro al modelo. */
export class MotorParado extends Error {}
export function extraerCodigo(texto: string): string {
  return (/```[\w-]*\s*\n([\s\S]*?)```/.exec(texto)?.[1] ?? texto).trim();
}
export function resumenPieza(p: PiezaHecha): string {
  const num = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
  return Object.entries(p.partes).map(([nombre, m]) => `${nombre}: ${m.size.map(num).join(" × ")} mm, ${num(m.volume / 1000)} cm³`).join("; ");
}
const instrucciones = (guia: string): string => [
  "Escribe UNA pieza 3D en el lenguaje de Sculta. Devuelve SOLO el código en un bloque, sin explicaciones.",
  'La primera línea es siempre units("mm") y todas las medidas van en milímetros. No uses load ni import.',
  "Los agujeros pasantes se cortan con un cilindro más alto que la pieza. Referencia del lenguaje:", guia].join("\n");

export async function crearPieza(args: Record<string, unknown>, ctx: Pick<AuroraActionContext, "onStatus">, deps: DepsPieza): Promise<AuroraActionResult> {
  const pedido = String(args.descripcion ?? "").trim().slice(0, 2000);
  if (!pedido) return { ok: false, message: "Dime qué pieza quieres y sus medidas, por ejemplo «una placa de 80 × 40 × 8 mm con un agujero de 20 mm en el centro»." };
  const formato = String(args.formato ?? "3mf").trim().toLowerCase().replace(/^\./, "").replace(/^stp$/, "step");
  if (!Object.prototype.hasOwnProperty.call(FORMATOS_PIEZA, formato)) return { ok: false, message: `No puedo guardar la pieza en «${formato}». Elige uno de estos: ${Object.keys(FORMATOS_PIEZA).join(", ")}.` };
  let motor: MotorSculta | null = null;
  try {
    ctx.onStatus?.(`Preparando el motor de piezas 3D (${PESO_MOTOR} la primera vez)…`);
    motor = await deps.abrirMotor();
    let fallo = "";
    for (let i = 0; i < INTENTOS; i++) {
      ctx.onStatus?.(i ? "Corrigiendo la pieza…" : "Diseñando la pieza…");
      const texto = await deps.pedirCodigo(instrucciones(motor.guia), fallo ? `${pedido}\n\n${fallo}` : pedido);
      if (!texto) return { ok: false, message: "Ningún modelo contestó ahora mismo, así que no pude diseñar la pieza. Inténtalo en un momento." };
      const codigo = extraerCodigo(texto);
      try {
        if (codigo.length > MAX_CODIGO) throw new Error("código demasiado largo");
        if (!/^\s*units\("mm"\)/.test(codigo)) throw new Error('falta units("mm") en la primera línea');
        const pieza = await motor.construir(codigo, [...new Set(["glb", formato])]);
        const partes = Object.values(pieza.partes);
        if (!partes.length || partes.some((m) => !m.watertight)) throw new Error("no salió ninguna pieza cerrada");
        const nombre = pedido.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "") || "pieza";
        await deps.entregar(Object.entries(pieza.archivos).map(([f, b]) => new File([b], `${nombre}.${f}`, { type: FORMATOS_PIEZA[f] })))
          .catch(() => { throw new MotorParado("La pieza salió bien, pero no pude abrirla en este aparato. Vuelve a pedírmela."); });
        const avisos = pieza.avisos.length ? ` El motor avisa: ${pieza.avisos.join(" · ").slice(0, 300)}` : "";
        return { ok: true, status: "Pieza 3D lista", message: `La pieza está lista y comprobada, sin huecos (${resumenPieza(pieza)}). La abrí para que la veas; ahí mismo puedes guardarla o compartirla en ${formato.toUpperCase()}.${avisos}` };
      } catch (e) {
        if (e instanceof MotorParado) throw e;
        fallo = `Este código falló:\n${codigo.slice(0, 4000)}\nError: ${(e as Error).message.slice(0, 600)}\nCorrígelo y devuélvelo entero.`;
      }
    }
    return { ok: false, message: "Lo intenté tres veces y la pieza no quedó bien cerrada, así que no te la doy. Descríbemela más sencilla o con las medidas exactas." };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  } finally { motor?.cerrar(); }
}
