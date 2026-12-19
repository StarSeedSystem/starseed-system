/**
 * /api/creacion/orden — Astraura, la Protomolécula y los bots controlan el Centro de Creación por detrás
 * (contrato `architecture/centro-creacion-biblioteca-calendarios-1218.md` §4.2).
 *
 *   POST { orden: "listar" | "abrir" | "cerrar" | "accion", id?, ventana?, nombre?, datos?, nivel?, confirmada? }
 *   GET  → el host (pantalla abierta) recoge y vacía la cola de órdenes pendientes.
 *
 * Acceso: la puerta única de Genesis (`guardianMando`: sesión propia o token ya existente; no se inventa
 * autenticación). Quien pasa tiene techo «administrar»; la petición solo puede bajarlo con `nivel`.
 * Lo destructivo exige `confirmada: true` (la compuerta del control directo).
 */

import { guardianMando } from "@/lib/mando/guardian";
import { herramientas } from "@/lib/creacion/registro";
import { decidir, encolar, nivelEfectivo, validarOrden, type OrdenCreacion } from "@/lib/creacion/ordenes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };
let cola: OrdenCreacion[] = [];

export async function POST(req: Request): Promise<Response> {
  const veto = await guardianMando(req);
  if (veto) return veto;
  const texto = await req.text().catch(() => "");
  if (texto.length > 8192) return Response.json({ ok: false, error: "Orden demasiado grande." }, { status: 413 });
  let cuerpo: unknown = null;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return Response.json({ ok: false, error: "La orden no es JSON." }, { status: 400 });
  }
  const v = validarOrden(cuerpo);
  if (!v.ok) return Response.json({ ok: false, error: v.error }, { status: 400, headers: SIN_CACHE });
  const nivel = nivelEfectivo("administrar", v.nivelPedido);
  const confirmada = (cuerpo as Record<string, unknown>).confirmada === true;
  const d = decidir(v.orden, nivel, confirmada);
  if (d.estado === "nivel-insuficiente") return Response.json({ ok: false, error: `Exige el nivel «${d.exigido}».` }, { status: 403, headers: SIN_CACHE });
  if (d.estado === "pide-confirmacion") return Response.json({ ok: false, requiereConfirmacion: true, error: d.motivo }, { status: 409, headers: SIN_CACHE });
  if (v.orden.tipo === "listar") {
    const lista = herramientas().map((h) => ({ id: h.id, nombre: h.nombre, area: h.area, ventana: h.ventana }));
    return Response.json({ ok: true, herramientas: lista }, { headers: SIN_CACHE });
  }
  const id = v.orden.id;
  if (v.orden.tipo !== "accion" && !herramientas().some((h) => h.id === id))
    return Response.json({ ok: false, error: `No existe la herramienta «${id}».` }, { status: 404, headers: SIN_CACHE });
  cola = encolar(cola, v.orden);
  return Response.json({ ok: true, encolada: true, pendientes: cola.length }, { status: 202, headers: SIN_CACHE });
}

export async function GET(req: Request): Promise<Response> {
  const veto = await guardianMando(req);
  if (veto) return veto;
  const ordenes = cola;
  cola = [];
  return Response.json({ ok: true, ordenes }, { headers: SIN_CACHE });
}
