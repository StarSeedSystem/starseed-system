"use client";

/** Una neurona virtual, un contenedor o un nodo virtual: encender, consola, archivos, registros y ajustes. */
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Play, Settings2, Square, Terminal, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { descargarBlob } from "@/lib/conversion/cliente";
import { guardarNodo } from "@/lib/nodos-encuentro/nodos";
import type { NodoStarseed } from "@/lib/servidores-starseed/cuenta";
import { borrar, ejecutarOrden, encender, nombreSeguro, parar, ponerEnRecurso, registros, sacarDeRecurso, type EstadoRecurso, type Recurso } from "@/lib/servidores-starseed/nodo";
import { enSemillas, enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { NOMBRE_TIPO, enMb } from "./crear-recurso";
import { Boton, CAMPO, MensajeError, TARJETA, useAccion } from "./piezas";

export const ESTADO: Record<EstadoRecurso, string> = { encendido: "En marcha", parado: "En pausa", encendiendo: "Encendiendo…", "sin-semillas": "En pausa: faltan Semillas", borrando: "Borrándose" };

export function TarjetaRecurso({ nodo, r, alCambiar, alEditar }: { nodo: NodoStarseed; r: Recurso; alCambiar: () => void; alEditar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState("");
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const vivo = r.estado === "encendido";
  const accion = (f: () => Promise<unknown>) => void hacer(f).then(alCambiar);
  const quitar = async () => {
    if (await confirmar({ title: `Borrar «${r.nombre}»`, description: "Se borran también sus archivos. No se puede deshacer.", confirmText: "Borrar", destructive: true })) accion(() => borrar(nodo, r.id));
  };
  const usarComoMio = () => {
    const ok = r.web && r.pase && guardarNodo({ nombre: r.nombre, url: r.web, modo: "privado", token: r.pase });
    setAviso(ok ? "Listo: ya aparece entre tus nodos de encuentro en este aparato." : "No se pudo guardar en este aparato.");
  };
  return (
    <li className={`${TARJETA} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words font-semibold text-foreground">{r.nombre}</h4>
          <p className="text-sm text-muted-foreground">{NOMBRE_TIPO[r.tipo]} · {r.config.vcpu} de procesador · {enMb(r.config.ramMb ?? 0)} de memoria · {enMb(r.config.discoMb)} de disco</p>
        </div>
        <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${vivo ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100" : "border-border/60 text-muted-foreground"}`}>{ESTADO[r.estado]}</span>
      </div>
      <p className="text-sm tabular-nums text-muted-foreground">Ha gastado {enSemillas(r.gastado)}. {vivo ? `Ahora gasta ${enSemillasFino(r.porHora)} por hora.` : `En pausa gasta ${enSemillasFino(r.porHoraParado * 24)} al día por su disco.`}</p>
      {r.motivo && !vivo && <p className="text-sm text-amber-200">Se detuvo: {r.motivo}.</p>}
      {r.web && vivo && <a href={r.web} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-2 break-all text-sm font-semibold text-foreground underline underline-offset-4"><ExternalLink className="size-4 shrink-0" aria-hidden />{r.web.replace("https://", "")}</a>}
      {r.config.rol === "encuentro" && <Boton onClick={usarComoMio}>Usar en mis llamadas</Boton>}
      {r.config.plantilla === "web" && <p className="text-xs text-muted-foreground">Tu web es lo que haya en /datos: sube ahí un index.html.</p>}
      <div className="flex flex-wrap gap-2">
        {vivo
          ? <Boton disabled={ocupado} onClick={() => accion(() => parar(nodo, r.id))}><Square className="size-4" aria-hidden /> Apagar</Boton>
          : <Boton tono="principal" disabled={ocupado || r.estado === "encendiendo"} onClick={() => accion(() => encender(nodo, r.id))}><Play className="size-4" aria-hidden /> {ocupado ? "Un momento…" : "Encender"}</Boton>}
        {r.tipo !== "nodo" && <Boton aria-expanded={abierto} onClick={() => setAbierto(!abierto)}><Terminal className="size-4" aria-hidden /> Consola y archivos</Boton>}
        <Boton disabled={ocupado || vivo} title={vivo ? "Apágala antes de cambiarla" : undefined} onClick={alEditar}><Settings2 className="size-4" aria-hidden /> Ajustes</Boton>
        <Boton tono="peligro" disabled={ocupado} onClick={() => void quitar()}><Trash2 className="size-4" aria-hidden /> Borrar</Boton>
      </div>
      <MensajeError>{error}</MensajeError>
      {aviso && <p role="status" className="text-sm text-emerald-200">{aviso}</p>}
      {abierto && <Consola nodo={nodo} r={r} />}
    </li>
  );
}

function Consola({ nodo, r }: { nodo: NodoStarseed; r: Recurso }) {
  const [orden, setOrden] = useState("");
  const [carpeta, setCarpeta] = useState("/datos");
  const [texto, setTexto] = useState("");
  const [ruta, setRuta] = useState("");
  const pantalla = useRef<HTMLPreElement>(null), archivo = useRef<HTMLInputElement>(null);
  const { ocupado, error, hacer } = useAccion();
  const vivo = r.estado === "encendido";
  // La plantilla «web» solo sirve archivos: no trae las herramientas de una neurona.
  const conConsola = r.config.plantilla !== "web";
  const anadir = (t: string) => setTexto((a) => `${a}${t}`.slice(-60_000));
  useEffect(() => { pantalla.current?.scrollTo({ top: pantalla.current.scrollHeight }); }, [texto]);
  const ejecutar = () => {
    const o = orden.trim();
    if (!o) return;
    setOrden("");
    anadir(`${carpeta} $ ${o}\n`);
    void hacer(async () => {
      const s = await ejecutarOrden(nodo, r.id, o, carpeta);
      if (s.carpeta?.startsWith("/datos")) setCarpeta(s.carpeta);
      anadir(`${s.texto}${s.texto && !s.texto.endsWith("\n") ? "\n" : ""}${s.agotado ? "[se detuvo a los 2 minutos]\n" : s.codigo ? `[terminó con el código ${s.codigo}]\n` : ""}`);
    });
  };
  const subirlo = (f: File) => void hacer(async () => {
    const donde = `${carpeta.replace(/\/$/, "")}/${nombreSeguro(f.name)}`;
    await ponerEnRecurso(nodo, r.id, donde, f);
    anadir(`[subido a ${donde}]\n`);
  });
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      {!vivo && <p className="text-sm text-muted-foreground">En pausa puedes leer los registros y sacar archivos. Enciende para {conConsola ? "usar la consola o " : ""}subir.</p>}
      <pre ref={pantalla} tabIndex={0} aria-label="Salida" aria-live="polite" className="max-h-80 min-h-24 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-black/60 p-3 font-mono text-xs leading-relaxed text-zinc-100">{texto || "Sin salida todavía."}</pre>
      {conConsola && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ejecutar(); }}>
          <input aria-label="Orden" value={orden} onChange={(e) => setOrden(e.target.value)} disabled={!vivo} spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="ls -la" className={`${CAMPO} font-mono`} />
          <Boton type="submit" tono="principal" disabled={!vivo || ocupado || !orden.trim()}>{ocupado ? "En marcha…" : "Ejecutar"}</Boton>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        <Boton disabled={ocupado} onClick={() => void hacer(async () => anadir(`${(await registros(nodo, r.id)).texto || "[sin registros]"}\n`))}>Ver registros</Boton>
        <Boton disabled={!vivo || ocupado} onClick={() => archivo.current?.click()}>Subir archivo</Boton>
        <input ref={archivo} type="file" hidden aria-label="Archivo para subir" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) subirlo(f); }} />
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const x = ruta.trim(); if (x) void hacer(async () => descargarBlob(await sacarDeRecurso(nodo, r.id, x.startsWith("/") ? x : `${carpeta}/${x}`), x.split("/").pop() || "archivo")); }}>
        <input aria-label="Archivo para descargar" value={ruta} onChange={(e) => setRuta(e.target.value)} spellCheck={false} autoCapitalize="none" placeholder="/datos/resultado.txt" className={`${CAMPO} font-mono`} />
        <Boton type="submit" disabled={ocupado || !ruta.trim()}>Descargar</Boton>
      </form>
      <MensajeError>{error}</MensajeError>
    </div>
  );
}
