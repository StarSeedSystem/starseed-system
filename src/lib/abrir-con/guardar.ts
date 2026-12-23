// «Abrir con StarSeed OS» · guardar en la Biblioteca y vincular a un cerebro (ABR1223).
// Usa los mismos caminos que el resto del OS: `uploadFile` (bytes), `saveItem` (referencia) y `media-brains` (cerebro).

import type { EntityRef } from "@/lib/sync/entity-state";

export interface PedidoGuardar {
    archivo: File;
    destino: EntityRef;
    folderId: string | null;
    /** Cerebros que usarán este archivo como contexto; vacío = los de siempre. */
    cerebros: string[];
    nota?: string;
}

export type ResultadoGuardar = { ok: true; itemId: string; aviso?: string } | { ok: false; motivo: string };

export async function guardarEnBiblioteca(p: PedidoGuardar): Promise<ResultadoGuardar> {
    const [{ uploadFile }, { saveItem }, { getMediaBrainsConfig, setMediaBrainsConfig }] = await Promise.all([
        import("@/lib/files/os-files"),
        import("@/lib/library/entity-library"),
        import("@/lib/library/media-brains"),
    ]);
    const s = await uploadFile(p.archivo, { folder: "biblioteca", isPublic: false, meta: { origen: "abrir-con" } });
    if (!s.ok || !s.file?.url) return { ok: false, motivo: s.error || "No se pudo guardar el archivo." };
    const g = await saveItem(
        p.destino,
        { type: "file", url: s.file.url, title: p.archivo.name, mime: s.file.mime ?? undefined, note: p.nota?.trim() || undefined },
        p.folderId,
    );
    if (!g.ok || !g.id) return { ok: false, motivo: "El archivo se subió, pero no se pudo añadir a la Biblioteca. Inténtalo otra vez: no se duplicará." };
    let aviso = s.warning;
    if (p.cerebros.length) {
        await setMediaBrainsConfig(p.destino, g.id, { mode: "selected", brains: p.cerebros });
        // `setMediaBrainsConfig` nunca lanza: se vuelve a leer para no decir que quedó vinculado si no fue así.
        const c = await getMediaBrainsConfig(p.destino, g.id);
        if (!p.cerebros.every((id) => c.brains.includes(id))) aviso = "Se guardó en la Biblioteca, pero no se pudo vincular al cerebro.";
    }
    return { ok: true, itemId: g.id, aviso };
}
