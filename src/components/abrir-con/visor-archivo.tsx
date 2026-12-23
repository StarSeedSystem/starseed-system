"use client";

// Enseña el archivo con el visor que toca, sin fiarse de él: una página web se dibuja aislada y sin ejecutar nada.

import { useEffect, useState } from "react";
import { FileQuestion, Loader2, Shapes } from "lucide-react";
import { ContentViewer } from "@/components/dashboard/apps/content/viewer-registry";
import type { ContentResource } from "@/components/dashboard/apps/content/content-types";
import type { ArchivoEntrante } from "@/lib/abrir-con/entrada";
import { decidirVista, MAX_TEXTO_BYTES, type Vista } from "@/lib/abrir-con/logica";
import { BOTON } from "./estilo";

type Estado =
    | { fase: "leyendo" }
    | { fase: "error"; motivo: string }
    | { fase: "listo"; vista: Vista; recurso?: ContentResource; html?: string; recortado?: boolean };

const TEXTUALES = new Set(["text", "code", "markdown"]);

export function VisorArchivo({ archivo, alPedirOtrasFormas }: { archivo: ArchivoEntrante; alPedirOtrasFormas?: () => void }) {
    const [e, setE] = useState<Estado>({ fase: "leyendo" });

    useEffect(() => {
        let vivo = true;
        let url: string | null = null;
        setE({ fase: "leyendo" });
        void (async () => {
            const vista = decidirVista({ nombre: archivo.nombre, mime: archivo.mime, bytes: archivo.bytes, muestra: await archivo.muestra() });
            if (vista.tipo === "sin-visor") return { fase: "listo", vista } as Estado;
            const f = await archivo.archivo();
            if (vista.tipo === "pagina-aislada" || TEXTUALES.has(vista.kind)) {
                const texto = await f.slice(0, MAX_TEXTO_BYTES).text();
                const recortado = f.size > MAX_TEXTO_BYTES;
                if (vista.tipo === "pagina-aislada") return { fase: "listo", vista, html: texto, recortado } as Estado;
                const language = archivo.nombre.split(".").pop();
                return { fase: "listo", vista, recortado, recurso: { id: archivo.id, kind: vista.kind, title: archivo.nombre, text: texto, language, origin: "file" } } as Estado;
            }
            // Con el tipo correcto: un PDF o un vídeo sin tipo no se pintan.
            const u = URL.createObjectURL(vista.mime && f.type !== vista.mime ? new Blob([f], { type: vista.mime }) : f);
            if (vivo) url = u;
            else URL.revokeObjectURL(u);
            return { fase: "listo", vista, recurso: { id: archivo.id, kind: vista.kind, title: archivo.nombre, url: u, mime: vista.mime, origin: "file" } } as Estado;
        })()
            .catch((x): Estado => ({ fase: "error", motivo: x instanceof Error && x.message ? x.message : "No se pudo leer el archivo." }))
            .then((n) => vivo && setE(n));
        return () => {
            vivo = false;
            if (url) URL.revokeObjectURL(url);
        };
    }, [archivo]);

    return (
        <div className="relative min-h-[300px] w-full min-w-0 flex-1 overflow-hidden rounded-3xl border border-white/10 bg-black/40 lg:min-h-[520px]" data-testid="visor-abrir-con">
            {e.fase === "leyendo" && (
                <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Leyendo el archivo…</p>
            )}
            {(e.fase === "error" || (e.fase === "listo" && e.vista.tipo === "sin-visor")) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center" role={e.fase === "error" ? "alert" : undefined}>
                    <FileQuestion className="h-10 w-10 text-white/40" aria-hidden />
                    <p className="max-w-md text-sm text-white/75">{e.fase === "error" ? e.motivo : e.vista.tipo === "sin-visor" ? e.vista.motivo : ""}</p>
                    {e.fase === "listo" && alPedirOtrasFormas && <button type="button" className={BOTON} onClick={alPedirOtrasFormas}><Shapes className="h-4 w-4" aria-hidden /> Otras formas de abrirlo</button>}
                </div>
            )}
            {e.fase === "listo" && e.html != null && (
                <iframe title={archivo.nombre} srcDoc={e.html} sandbox="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full border-0 bg-white" />
            )}
            {e.fase === "listo" && e.recurso && <ContentViewer resource={e.recurso} />}
            {e.fase === "listo" && e.recortado && (
                <p className="absolute inset-x-0 bottom-0 bg-black/80 px-4 py-2 text-xs text-white/75">Es largo: aquí se ve solo el principio. Al guardar o compartir va entero.</p>
            )}
        </div>
    );
}
