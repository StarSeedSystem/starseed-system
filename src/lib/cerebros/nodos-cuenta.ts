/**
 * Fuente real de los «nodos» para Cerebros › Neuronas (CER1128C): los cerebros de la cuenta y los
 * compartidos contigo (`listBrains`), junto con tu id para saber cuáles son tuyos. Nunca lanza:
 * si no hay sesión o falla la lectura devuelve `nodos: null` (la interfaz lo dice, no inventa).
 */

import { listBrains } from "@/lib/brains/brains";
import { createClient } from "@/utils/supabase/client";
import type { NodoFuente } from "@/lib/cerebros/ambitos-neuronas";

export async function cargarNodosDeCuenta(): Promise<{ nodos: NodoFuente[] | null; yo: string | null }> {
  try {
    const { data } = await createClient().auth.getUser();
    const yo = data?.user?.id ?? null;
    if (!yo) return { nodos: null, yo: null };
    const brains = await listBrains();
    return {
      yo,
      nodos: brains.map((b) => ({ id: b.id, name: b.name, scope: b.scope, owner: b.owner ?? null, servers: b.servers })),
    };
  } catch {
    return { nodos: null, yo: null };
  }
}
