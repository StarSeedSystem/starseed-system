"use client";

/** Tu almacén en el nodo: subir, bajar, compartir con enlace y borrar. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, FileUp, Link2, Link2Off, Settings2, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { descargarBlob } from "@/lib/conversion/cliente";
import type { NodoStarseed } from "@/lib/servidores-starseed/cuenta";
import { archivos, bajar, borrar, compartirArchivo, quitarArchivo, subir, type ArchivoNodo, type Recurso } from "@/lib/servidores-starseed/nodo";
import { enSemillas } from "@/lib/servidores-starseed/tarifas";
import { enMb } from "./crear-recurso";
import { Boton, MensajeError, Tarjeta, useAccion } from "./piezas";

const peso = (b: number) => (b < 1_048_576 ? `${Math.max(1, Math.round(b / 1024))} KB` : enMb(Math.round((b / 1_048_576) * 10) / 10));

export function AlmacenNodo({ nodo, r, usadoBytes, alCambiar, alEditar }: { nodo: NodoStarseed; r: Recurso; usadoBytes: number; alCambiar: () => void; alEditar: () => void }) {
  const [lista, setLista] = useState<ArchivoNodo[] | null>(null);
  const [aviso, setAviso] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const { url } = nodo;
  const leer = useCallback(async () => setLista(await archivos({ url })), [url]);
  useEffect(() => { void hacer(leer); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [leer]);
  const accion = (f: () => Promise<unknown>) => { setAviso(""); void hacer(async () => { await f(); await leer(); alCambiar(); }); };
  const enlazar = (a: ArchivoNodo) => accion(async () => {
    const e = await compartirArchivo(nodo, a.ruta, true);
    if (e) setAviso(await navigator.clipboard.writeText(e).then(() => "Enlace copiado. Puede abrirlo cualquiera que lo tenga.", () => `Enlace: ${e}`));
  });
  const quitar = async (a: ArchivoNodo) => { if (await confirmar({ title: `Borrar «${a.ruta}»`, description: "No se puede deshacer.", confirmText: "Borrar", destructive: true })) accion(() => quitarArchivo(nodo, a.ruta)); };
  const quitarTodo = async () => { if (await confirmar({ title: "Borrar el almacén", description: `Se borran sus ${lista?.length ?? 0} archivos. No se puede deshacer.`, confirmText: "Borrar todo", destructive: true })) void hacer(async () => { await borrar(nodo, r.id); alCambiar(); }); };
  return (
    <Tarjeta titulo={r.nombre}>
      <div className="space-y-4">
        <div>
          <p className="text-sm tabular-nums text-muted-foreground">{peso(usadoBytes)} de {enMb(r.config.discoMb)} · ha gastado {enSemillas(r.gastado)}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10" aria-hidden><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (usadoBytes / (r.config.discoMb * 1_048_576)) * 100)}%` }} /></div>
        </div>
        {r.estado === "sin-semillas" && <p className="text-sm text-amber-200">Faltan Semillas: puedes descargar y borrar, pero no guardar más.</p>}
        <div className="flex flex-wrap gap-2">
          <Boton tono="principal" disabled={ocupado || r.estado !== "encendido"} onClick={() => entrada.current?.click()}><FileUp className="size-4" aria-hidden /> {ocupado ? "Un momento…" : "Subir archivos"}</Boton>
          <input ref={entrada} type="file" multiple hidden aria-label="Archivos para el almacén" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) accion(async () => { for (const f of fs) await subir(nodo, f.name, f); }); }} />
          <Boton disabled={ocupado} onClick={alEditar}><Settings2 className="size-4" aria-hidden /> Cambiar tamaño</Boton>
          <Boton tono="peligro" disabled={ocupado} onClick={() => void quitarTodo()}><Trash2 className="size-4" aria-hidden /> Borrar almacén</Boton>
        </div>
        <MensajeError>{error}</MensajeError>
        {aviso && <p role="status" className="break-all text-sm text-emerald-200">{aviso}</p>}
        {lista?.length === 0 && <p className="text-sm text-muted-foreground">Todavía no guardas nada aquí.</p>}
        {!!lista?.length && (
          <ul className="max-h-96 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/60">
            {lista.map((a) => (
              <li key={a.ruta} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 basis-40"><span className="block break-all text-sm text-foreground">{a.ruta}</span><span className="block text-xs text-muted-foreground">{peso(a.bytes)}{a.enlace && " · con enlace"}</span></span>
                <Boton className="px-3" aria-label={`Descargar ${a.ruta}`} title="Descargar" disabled={ocupado} onClick={() => accion(async () => descargarBlob(await bajar(nodo, a.ruta), a.ruta.split("/").pop() || "archivo"))}><Download className="size-4" aria-hidden /></Boton>
                <Boton className="px-3" aria-label={`${a.enlace ? "Copiar el enlace de" : "Compartir"} ${a.ruta}`} title={a.enlace ? "Copiar enlace" : "Compartir con enlace"} disabled={ocupado} onClick={() => enlazar(a)}>{a.enlace ? <Copy className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}</Boton>
                {a.enlace && <Boton className="px-3" aria-label={`Dejar de compartir ${a.ruta}`} title="Dejar de compartir" disabled={ocupado} onClick={() => accion(() => compartirArchivo(nodo, a.ruta, false))}><Link2Off className="size-4" aria-hidden /></Boton>}
                <Boton className="px-3" tono="peligro" aria-label={`Borrar ${a.ruta}`} title="Borrar" disabled={ocupado} onClick={() => void quitar(a)}><Trash2 className="size-4" aria-hidden /></Boton>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">Es un nodo de prueba: los archivos viajan cifrados, pero en el disco del servidor quien lo administra podría leerlos. No es tu única copia.</p>
      </div>
    </Tarjeta>
  );
}
