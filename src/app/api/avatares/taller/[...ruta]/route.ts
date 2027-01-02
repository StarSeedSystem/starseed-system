/**
 * /api/avatares/taller/* — puerta del OS al taller 3D de ESTA máquina (`servicios/taller-3d/taller.py`).
 *
 * El taller escucha solo en 127.0.0.1 y pide un token que vive en `~/.starseed/taller-3d/env`. El navegador no
 * debe tenerlo: lo lee este servidor en cada petición y nunca sale en la respuesta. Solo pasan las cuatro rutas
 * que usa `taller-cliente.ts`, tras la puerta única de Genesis (`guardianMando`).
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { guardianMando } from "@/lib/mando/guardian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CUERPO = Math.ceil((64 * 1024 * 1024 * 4) / 3) + 65536; // el mismo tope que pone el taller
const LEER = /^(capacidades|trabajos\/[0-9a-f]{32}(\/resultado)?)$/;
const no = (motivo: string, status: number) => Response.json({ motivo }, { status, headers: { "Cache-Control": "no-store" } });

async function tokenDelTaller(): Promise<string | null> {
  const raiz = process.env.TALLER3D_RAIZ?.trim() || path.join(os.homedir(), ".starseed", "taller-3d");
  const texto = await fs.readFile(process.env.TALLER3D_ENV?.trim() || path.join(raiz, "env"), "utf8").catch(() => "");
  const valor = /^\s*TALLER3D_TOKEN\s*=\s*(.+)$/m.exec(texto)?.[1].trim().replace(/^['"]|['"]$/g, "");
  return valor && valor.length >= 32 ? valor : null;
}

async function pasar(req: Request, ruta: string, cuerpo?: string): Promise<Response> {
  const token = await tokenDelTaller();
  if (!token) return no("El taller 3D no está instalado en este equipo (falta su token; ver servicios/taller-3d/README.md).", 503);
  const puerto = Number(process.env.TALLER3D_PUERTO) || 8797;
  let r: Response;
  try {
    r = await fetch(`http://127.0.0.1:${puerto}/${ruta}`, {
      method: req.method, body: cuerpo, cache: "no-store", redirect: "error",
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
    });
  } catch {
    return no("El taller 3D de este equipo está parado. Se arranca con «python3 servicios/taller-3d/taller.py servir».", 503);
  }
  const headers = { "Cache-Control": "no-store", "Content-Type": r.headers.get("content-type") ?? "application/octet-stream" };
  if (r.ok && ruta.endsWith("/resultado")) return new Response(r.body, { headers });
  // Los motivos del taller pueden nombrar carpetas: la del usuario no sale de aquí.
  return new Response((await r.text()).split(os.homedir()).join("~"), { status: r.status, headers });
}

async function vetado(req: Request): Promise<Response | null> {
  const veto = await guardianMando(req);
  if (!veto) return null;
  return no(veto.status === 401 ? "Inicia sesión para usar el taller 3D de este equipo."
    : "Desde aquí no se llega a ningún taller 3D: funciona al abrir StarSeed OS en tu propio equipo o servidor.", veto.status);
}

type Ctx = { params: Promise<{ ruta: string[] }> };

export async function GET(req: Request, { params }: Ctx): Promise<Response> {
  const veto = await vetado(req);
  if (veto) return veto;
  const ruta = (await params).ruta.join("/");
  return LEER.test(ruta) ? pasar(req, ruta) : no("Ruta desconocida.", 404);
}

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
  const veto = await vetado(req);
  if (veto) return veto;
  if ((await params).ruta.join("/") !== "trabajos") return no("Ruta desconocida.", 404);
  // Exigir JSON obliga al navegador a pedir permiso (CORS) si lo intenta otra web: así no puede encargar trabajos.
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return no("El cuerpo tiene que ser JSON.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_CUERPO) return no("El modelo pasa de 64 MB.", 413);
  return pasar(req, "trabajos", await req.text());
}
