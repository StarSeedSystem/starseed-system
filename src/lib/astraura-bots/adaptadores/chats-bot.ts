"use client";

/** Chats de la persona con un nombre que reconoce: antes de confirmar un envío tiene que ver A QUIÉN va. */
export interface ChatConNombre { id: string; nombre: string }

export async function misChats(): Promise<ChatConNombre[]> {
  const [{ listThreads }, { fetchProfilesByIds }, { uidActual }] = await Promise.all([
    import("@/lib/messages/dm"), import("@/lib/social/os-profiles"), import("@/lib/consumo/usuario"),
  ]);
  const hilos = await listThreads();
  const yo = await uidActual();
  const otros = (ids: string[]) => ids.filter((i) => i !== yo);
  const perfiles = await fetchProfilesByIds(hilos.filter((h) => !h.title).flatMap((h) => otros(h.memberIds)));
  return hilos.map((h) => {
    const nombres = otros(h.memberIds).map((i) => perfiles[i]?.displayName || perfiles[i]?.username).filter(Boolean);
    return { id: h.id, nombre: h.title || nombres.join(", ") || `chat ${h.id.slice(0, 6)} (sin nombre)` };
  });
}
