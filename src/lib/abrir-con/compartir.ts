// «Abrir con StarSeed OS» · enviar a una neurona, a un chat o llevarlo a una publicación (ABR1223).

import type { ConversacionNeurona } from "@/lib/mensajeria/neuronas/agrupar";

export interface ChatParaCompartir { id: string; nombre: string }

/** Neuronas a las que se puede enviar (las mismas que enseña Mensajes, sin repetir). */
export async function neuronasParaCompartir(): Promise<ConversacionNeurona[]> {
    const [neu, br, comp, usu, agr] = await Promise.all([
        import("@/lib/neurons/neurons"),
        import("@/lib/brains/brains"),
        import("@/lib/cerebros/compartidos"),
        import("@/lib/consumo/usuario"),
        import("@/lib/mensajeria/neuronas/agrupar"),
    ]);
    const [neuronas, propios, compartidos, miUid] = await Promise.all([
        neu.listNeurons({ fresco: false }).catch(() => []),
        br.listarCerebros().catch(() => ({ ok: false, brains: [] })),
        comp.listarCerebrosCompartidos().catch(() => ({ ok: false, brains: [] })),
        usu.uidActual().catch(() => null),
    ]);
    const r = agr.agruparNeuronasPorCerebro({
        miUid,
        neuronas: neuronas.map((n) => ({ id: n.id, name: n.name, kind: n.kind, online: n.online, isThisDevice: n.isThisDevice, last_seen_at: n.last_seen_at })),
        cerebros: [
            ...propios.brains.map((b) => ({ id: b.id, name: b.name, scope: b.scope, scope_ref: b.scope_ref, owner: b.owner, servers: b.servers as Array<Record<string, unknown>> })),
            ...compartidos.brains.map((b) => ({ id: b.id, name: b.name, scope: b.scope, scope_ref: b.scope_ref, owner: b.owner, compartido: true })),
        ],
    });
    const porClave = new Map(r.secciones.flatMap((s) => s.conversaciones).map((c) => [c.clave, c]));
    return [...porClave.values()].sort((a, b) => Number(!!b.enLinea) - Number(!!a.enLinea) || a.nombre.localeCompare(b.nombre));
}

export async function chatsParaCompartir(): Promise<ChatParaCompartir[]> {
    const [{ listThreads }, { fetchProfilesByIds }, { uidActual }] = await Promise.all([
        import("@/lib/messages/dm"), import("@/lib/social/os-profiles"), import("@/lib/consumo/usuario"),
    ]);
    const [hilos, yo] = await Promise.all([listThreads(), uidActual().catch(() => null)]);
    const perfiles = await fetchProfilesByIds([...new Set(hilos.flatMap((h) => h.memberIds))]).catch(() => ({}) as Awaited<ReturnType<typeof fetchProfilesByIds>>);
    return hilos.map((h) => {
        const otro = perfiles[h.memberIds.find((m) => m !== yo) ?? ""];
        return { id: h.id, nombre: h.title || (h.kind === "group" ? "Grupo sin nombre" : otro?.displayName || otro?.username || "Conversación") };
    });
}

export type ResultadoEnvio = { ok: boolean; motivo?: string; consejo?: string | null };

export async function enviarANeurona(c: ConversacionNeurona, archivo: File): Promise<ResultadoEnvio> {
    const { enviarArchivosANeurona } = await import("@/lib/mensajeria/neuronas/archivos-neurona");
    const [r] = await enviarArchivosANeurona({ clave: c.clave, destino: c.destino, archivos: [archivo] });
    return r ? { ok: r.ok, motivo: r.aviso, consejo: r.sugerenciaCable } : { ok: false, motivo: "No se pudo preparar el envío." };
}

export async function enviarAChat(hiloId: string, archivo: File): Promise<ResultadoEnvio> {
    const [{ uploadFile, fileToAttachment }, { sendMessage }] = await Promise.all([import("@/lib/files/os-files"), import("@/lib/messages/dm")]);
    const s = await uploadFile(archivo, { folder: "mensajes", meta: { context: "mensaje", threadId: hiloId, origen: "abrir-con" } });
    if (!s.ok || !s.file) return { ok: false, motivo: s.error || "No se pudo subir el archivo." };
    const m = await sendMessage(hiloId, { body: "", attachments: [fileToAttachment(s.file)] });
    return m ? { ok: true } : { ok: false, motivo: "El archivo se subió, pero el mensaje no salió. Inténtalo otra vez." };
}

/** Sube el archivo y devuelve la dirección de «Publicar» con él puesto: la publicación la firma la persona allí. */
export async function prepararPublicacion(archivo: File): Promise<{ ok: true; ruta: string } | { ok: false; motivo: string }> {
    const { uploadFile } = await import("@/lib/files/os-files");
    const s = await uploadFile(archivo, { folder: "publicaciones", isPublic: false, meta: { origen: "abrir-con" } });
    if (!s.ok || !s.file?.url) return { ok: false, motivo: s.error || "No se pudo subir el archivo." };
    // /publish decodifica dos veces (searchParams y decodeURIComponent): un «%» en el nombre rompería una sola.
    const adjunto = encodeURIComponent(encodeURIComponent(JSON.stringify({ title: archivo.name, url: s.file.url })));
    return { ok: true, ruta: `/publish?attach=${adjunto}` };
}
