import { NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import {
  backfillAllHermesNeurons,
  backfillHermesChatsToNeuron,
  registerHermioneChatEverywhere,
  listHermioneConversations,
} from "@/lib/aurora/hermione-server";
import { firmaDePeticion } from "@/lib/neurons/firma-puente";

interface CuerpoSync {
  index?: boolean;
  convId?: string;
  name?: string;
  neuronId?: string;
}

/** Cuerpo de la petición; sin cuerpo o sin JSON equivale a `{}`. */
function leerCuerpo(texto: string): CuerpoSync {
  try {
    return (JSON.parse(texto) as CuerpoSync | null) ?? {};
  } catch {
    return {};
  }
}

/** Puerta de sesión: exige un usuario autenticado. Devuelve el `userId` o, si
 * no hay sesión, la `Response` 401 lista para devolverse. También acepta
 * `Authorization: Bearer <access_token>` verificado con `supabase.auth.getUser(token)`. */
async function requireUser(req: Request) {
  try {
    const supabase = await createClient();
    // Primero intenta con la sesión de cookie
    const { data: cookieData, error: cookieError } = await supabase.auth.getUser();
    // Si no hay usuario en cookie, intenta con Bearer token (para puentes)
    let user = cookieData.user;
    if (!user) {
      const authHeader = req.headers.get("authorization") || "";
      if (authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7);
        const { data: tokenData, error: tokenError } = await supabase.auth.getUser(token);
        user = tokenData.user;
      }
    }
    if (!user) {
      return Response.json(
        { ok: false, error: "Necesitas iniciar sesión." },
        { status: 401 },
      );
    }
    return { userId: user.id, supabase };
  } catch {
    return Response.json({ ok: false, error: "No se pudo verificar la sesión." }, { status: 401 });
  }
}

/**
 * BACKFILL pedido por el puente local con la firma de su neurona. La cuenta es la dueña de esa
 * neurona, leída aquí: nunca la que diga el cuerpo.
 */
async function backfillFirmado(neuronId: string): Promise<Response> {
  const averia = () =>
    NextResponse.json({ ok: false, error: "No se pudo leer la neurona. Inténtalo de nuevo." }, { status: 503 });
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !clave) return averia();
    const { data, error } = await createServiceClient(url, clave, { auth: { persistSession: false } })
      .from("neuron_devices")
      .select("owner")
      .eq("id", neuronId)
      .maybeSingle();
    if (error) return averia();
    const duena = (data as { owner: string } | null)?.owner;
    const result = duena ? await backfillHermesChatsToNeuron(duena, neuronId) : null;
    if (!result?.authorized) {
      return NextResponse.json({ ok: false, error: "La neurona no está registrada." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, added: result.added });
  } catch {
    return averia();
  }
}

/**
 * GET /api/neurons/hermione/sync-chats
 * Índice de conversaciones de Hermione de la cuenta (para reflejarlo en los
 * cerebros: `syncHermioneToBrainMemories` lo consume). Devuelve {convId, name}[].
 */
export async function GET(req: Request) {
  const autenticado = await requireUser(req);
  if (autenticado instanceof Response) return autenticado;
  const { userId, supabase } = autenticado;
  try {
    const conversations = await listHermioneConversations(userId);
    return NextResponse.json({ ok: true, conversations });
  } catch (e) {
    return NextResponse.json(
      { ok: false, conversations: [], error: e instanceof Error ? e.message : "Error al listar chats." },
      { status: 200 },
    );
  }
}

/**
 * POST /api/neurons/hermione/sync-chats
 * Sincronización por chat de Hermione (Adenda 70 · ampliada 74):
 *   · { index: true } → devuelve el ÍNDICE de chats de Hermione (para el cerebro).
 *   · { convId, name } → registra ese chat en TODAS las neuronas (en tiempo real).
 *   · { neuronId } → BACKFILL de todos los chats a esa neurona (cuando recupera
 *     señal o se instala Hermes). Es la única acción que también acepta, en vez de sesión,
 *     la firma del puente local (`firma-puente.ts`), y solo para la neurona que firma.
 *   · sin body → BACKFILL de TODOS los chats de Hermione a TODAS las neuronas.
 */
export async function POST(req: Request) {
  // Se lee como texto: la firma cubre el cuerpo tal como llegó.
  const texto = await req.text().catch(() => "");
  const body = leerCuerpo(texto);
  const otraAccion = body.index === true || (body.convId && body.name);
  if (!otraAccion && body.neuronId && firmaDePeticion(req, texto) === body.neuronId) {
    return backfillFirmado(body.neuronId);
  }

  const autenticado = await requireUser(req);
  if (autenticado instanceof Response) return autenticado;
  const { userId } = autenticado;
  try {
    if (body.index === true) {
      const conversations = await listHermioneConversations(userId);
      return NextResponse.json({ ok: true, conversations });
    }
    if (body.convId && body.name) {
      const updated = await registerHermioneChatEverywhere(userId, body.convId, body.name);
      return NextResponse.json({ ok: true, updated });
    }
    if (body.neuronId) {
      const result = await backfillHermesChatsToNeuron(userId, body.neuronId);
      if (!result.authorized) {
        return NextResponse.json(
          { ok: false, error: "La neurona no pertenece a esta cuenta." },
          { status: 403 },
        );
      }
      return NextResponse.json({ ok: true, added: result.added });
    }
    const total = await backfillAllHermesNeurons(userId);
    return NextResponse.json({ ok: true, synced: total });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Error al sincronizar chats." },
      { status: 200 },
    );
  }
}
