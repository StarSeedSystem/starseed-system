"use client";

/** INT1222-I · Cómo colocar cada nodo (cable, antena USB o la misma antena), con ayuda de Astraura y avisos. */
import { useEffect, useRef, useState } from "react";
import { guardarAjustesSugerencias, leerAjustesSugerencias, nodosDeLaCuenta, preguntarAstraura } from "@/lib/malla/internet-gratuito/avisos-antenas";
import { sugerirAntenas, type AjustesSugerencias, type NodoConAntenas } from "@/lib/malla/internet-gratuito/sugerencias-antenas";

const BOTON = "rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-[11px] font-medium text-white transition-colors duration-200 cursor-pointer hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

export function SugerenciasAntenas() {
  const [nodos, setNodos] = useState<NodoConAntenas[] | null>(null);
  const [ajustes, setAjustes] = useState<AjustesSugerencias | null>(null);
  const [chats, setChats] = useState<{ id: string; titulo: string }[] | null>(null);
  const [pregunta, setPregunta] = useState("");
  const [respuesta, setRespuesta] = useState<{ texto: string; modelo?: string } | null>(null);
  const [pensando, setPensando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const caja = useRef<HTMLElement>(null);
  // Se llega aquí desde el aviso: cuando ya hay lista, a la vista.
  useEffect(() => {
    if (nodos && window.location.hash === "#sugerencias-antenas") caja.current?.scrollIntoView?.({ block: "center" });
  }, [nodos]);
  useEffect(() => {
    let vivo = true;
    setAjustes(leerAjustesSugerencias());
    nodosDeLaCuenta().then((n) => vivo && setNodos(n), () => vivo && setNodos([]));
    return () => {
      vivo = false;
    };
  }, []);

  const cambiar = (parche: Partial<AjustesSugerencias>) => {
    const a = { ...leerAjustesSugerencias(), ...parche };
    if (guardarAjustesSugerencias(a)) setAjustes(a);
    else setFallo("No se pudo guardar en este aparato.");
  };
  const abrirChats = async () => {
    if (chats) return;
    const { listThreads } = await import("@/lib/messages/dm");
    setChats((await listThreads()).filter((t) => t.kind === "group").map((t) => ({ id: t.id, titulo: t.title || "Grupo sin nombre" })));
  };
  const preguntar = async () => {
    setPensando(true);
    setFallo(null);
    try {
      setRespuesta(await preguntarAstraura(nodos ?? [], pregunta));
    } catch (e) {
      setFallo(`Astraura no pudo responder${e instanceof Error && e.message ? `: ${e.message}` : "."} Las sugerencias de arriba siguen valiendo.`);
    } finally {
      setPensando(false);
    }
  };
  const lista = sugerirAntenas(nodos ?? []);

  return (
    <section ref={caja} id="sugerencias-antenas" aria-label="Cómo colocar tus nodos" className="space-y-2.5 rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-3">
      <h3 className="text-[13px] font-semibold text-white">Cómo colocar tus nodos</h3>
      {nodos === null ? (
        <p role="status" className="text-[11px] text-white/75">Mirando antenas y cables…</p>
      ) : lista.length ? (
        <ul className="space-y-2">
          {lista.map((s) => (
            <li key={s.id} className="rounded-lg bg-black/15 px-2.5 py-2 text-[11px] text-white/80">
              <p className="font-medium text-white">{s.titulo}</p>
              <p>{s.texto}</p>
              <details className="mt-1">
                <summary className="cursor-pointer text-white/90">Ver cómo</summary>
                <ol className="mt-1 list-decimal space-y-1 break-words pl-4">{s.pasos.map((p) => <li key={p}>{p}</li>)}</ol>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-white/75">{nodos.length ? "Tus nodos medidos están bien colocados." : "Aún no hay nodos medidos. Abre la app instalada de StarSeed OS en cada uno: el navegador no puede ver las antenas."}</p>
      )}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar();
        }}
      >
        <input value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={500} aria-label="Pregunta para Astraura" placeholder="Qué router tienes, o qué quieres lograr" className="min-w-0 flex-1 basis-full rounded-lg border border-white/15 bg-black/20 px-2.5 py-2 sm:basis-0 text-[11px] text-white placeholder:text-white/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300" />
        <button type="submit" disabled={pensando || nodos === null} className={BOTON}>{pensando ? "Pensando…" : "Pedir ayuda a Astraura"}</button>
      </form>
      {respuesta && (
        <div role="status" className="rounded-lg bg-black/15 px-2.5 py-2 text-[11px] text-white/85">
          <p className="whitespace-pre-wrap break-words">{respuesta.texto}</p>
          {respuesta.modelo && <p className="mt-1 text-white/60">Respondió {respuesta.modelo}</p>}
        </div>
      )}
      {fallo && <p role="alert" className="text-[11px] text-rose-200">{fallo}</p>}

      {ajustes && (
        <div className="space-y-1.5 text-[11px] text-white/80">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={ajustes.avisar} onChange={(e) => cambiar({ avisar: e.target.checked })} className="h-4 w-4 cursor-pointer accent-sky-400" />
            Avisarme cuando este aparato pueda colocarse mejor
          </label>
          {ajustes.avisar && (
            <details onToggle={(e) => e.currentTarget.open && void abrirChats()}>
              <summary className="cursor-pointer text-white/90">Publicarlo también en grupos y páginas{ajustes.chats.length ? ` · ${ajustes.chats.length}` : " · no"}</summary>
              <p className="mt-1">Se escribe en tu nombre en los chats que marques, sin el nombre del nodo.</p>
              {chats === null ? <p>Buscando tus chats…</p> : !chats.length ? <p>No tienes chats de grupo ni de página.</p> : chats.map((c) => (
                <label key={c.id} className="mt-1 flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={ajustes.chats.includes(c.id)} onChange={(e) => cambiar({ chats: e.target.checked ? [...ajustes.chats, c.id] : ajustes.chats.filter((x) => x !== c.id) })} className="h-4 w-4 cursor-pointer accent-sky-400" />
                  {c.titulo}
                </label>
              ))}
            </details>
          )}
        </div>
      )}
    </section>
  );
}
