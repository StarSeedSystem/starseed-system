/**
 * /api/avatares/taller/* — puerta del OS al taller 3D de ESTA máquina (`servicios/taller-3d/taller.py`).
 *
 * El taller escucha solo en 127.0.0.1 y pide un token que vive en `~/.starseed/taller-3d/env`. El navegador no
 * debe tenerlo: lo lee este servidor en cada petición y nunca sale en la respuesta. Solo pasan las rutas que usa
 * `taller-cliente.ts`, tras la puerta única de Genesis (`guardianMando`). Reglas puras: `lib/avatares/rig-automatico.ts`.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerConTope, MAX_CUERPO, motivoDelVeto, rutaDelTaller, sinCarpeta, tokenDelTaller, vetoDelEncargo } from "@/lib/avatares/rig-automatico";
import { guardianMando } from "@/lib/mando/guardian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (motivo: string, status: number) => Response.json({ motivo }, { status, headers: { "Cache-Control": "no-store" } });

async function leerToken(): Promise<string | null> {
  const raiz = process.env.TALLER3D_RAIZ?.trim() || path.join(os.homedir(), ".starseed", "taller-3d");
  return tokenDelTaller(await fs.readFile(process.env.TALLER3D_ENV?.trim() || path.join(raiz, "env"), "utf8").catch(() => ""));
}

async function pasar(req: Request, ruta: string, cuerpo?: string): Promise<Response> {
  const token = await leerToken();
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
  return new Response(sinCarpeta(await r.text(), os.homedir()), { status: r.status, headers });
}

type Ctx = { params: Promise<{ ruta: string[] }> };

export async function GET(req: Request, { params }: Ctx): Promise<Response> {
  const veto = await guardianMando(req);
  if (veto) return no(motivoDelVeto(veto.status), veto.status);
  const ruta = rutaDelTaller("GET", (await params).ruta);
  return ruta ? pasar(req, ruta) : no("Ruta desconocida.", 404);
}

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
  const veto = await guardianMando(req);
  if (veto) return no(motivoDelVeto(veto.status), veto.status);
  const ruta = rutaDelTaller("POST", (await params).ruta);
  if (!ruta) return no("Ruta desconocida.", 404);
  const mal = vetoDelEncargo(req.headers.get("content-type"), req.headers.get("content-length"));
  if (mal) return no(mal.motivo, mal.status);
  const cuerpo = await leerConTope(req.body, MAX_CUERPO);
  return cuerpo === null ? no("El modelo pasa de 64 MB.", 413) : pasar(req, ruta, cuerpo);
}
