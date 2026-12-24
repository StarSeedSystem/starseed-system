"use client";

/** Tus nodos StarSeed: autorizarlos con un tope diario y usar lo que ofrecen (NOD1224). */
import { useCallback, useEffect, useState } from "react";
import { OctagonX, Plus, RefreshCw } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { autorizarNodo, refrescarCuenta, type Cartera, type NodoStarseed } from "@/lib/servidores-starseed/cuenta";
import { fichaDe, mio, parar, preguntar, type Ficha, type Mio, type Recurso } from "@/lib/servidores-starseed/nodo";
import { enSemillas, enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { AlmacenNodo } from "./almacen-nodo";
import { FormularioRecurso, enMb } from "./crear-recurso";
import { Boton, CAMPO, Campo, Eleccion, MensajeError, Tarjeta, useAccion } from "./piezas";
import { TarjetaRecurso } from "./tarjeta-recurso";

const TOPE_INICIAL = 100;
const hora = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const CADA_MS = 30_000;

export function MiServidor({ cartera, nodos }: { cartera: Cartera; nodos: NodoStarseed[] }) {
  const [elegido, setElegido] = useState("");
  const nodo = nodos.find((n) => n.id === elegido) ?? nodos[0];
  if (!nodo) return <Tarjeta><p className="text-sm text-muted-foreground">Ahora mismo no hay ningún nodo StarSeed disponible para tu cuenta.</p></Tarjeta>;
  return (
    <div className="space-y-5">
      {nodos.length > 1 && <Eleccion etiqueta="Nodo" opciones={nodos.map((n) => [n.id, `${n.nombre} · ${n.region}`] as const)} valor={nodo.id} alCambiar={setElegido} />}
      <Nodo key={nodo.id} nodo={nodo} saldo={cartera.saldo} />
    </div>
  );
}

function Nodo({ nodo, saldo }: { nodo: NodoStarseed; saldo: number }) {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [cosas, setCosas] = useState<Mio | null>(null);
  const [fallo, setFallo] = useState("");
  const [editando, setEditando] = useState<Recurso | "nuevo" | null>(null);
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const autorizado = nodo.topeDia !== null;
  const { url } = nodo;
  const leer = useCallback(async () => {
    if (!autorizado) return;
    try {
      const [f, m] = await Promise.all([fichaDe({ url }), mio({ url })]);
      setFicha(f); setCosas(m); setFallo("");
    } catch (e) { setFallo(e instanceof Error ? e.message : "El nodo no responde."); }
  }, [url, autorizado]);
  useEffect(() => {
    void leer();
    const t = setInterval(() => { if (document.visibilityState === "visible") void leer(); }, CADA_MS);
    return () => clearInterval(t);
  }, [leer]);
  const alCambiar = () => { void leer(); void refrescarCuenta(); };
  const maquinas = cosas?.recursos.filter((r) => r.tipo !== "almacen") ?? [];
  const almacen = cosas?.recursos.find((r) => r.tipo === "almacen");
  const encendidas = maquinas.filter((r) => r.estado === "encendido");
  const pararTodo = async () => {
    if (!(await confirmar({ title: "Parar todo", description: `Se apagan ${encendidas.length} y dejan de gastar procesador y memoria. Sus archivos se conservan.`, confirmText: "Parar todo" }))) return;
    await hacer(async () => { for (const r of encendidas) await parar(nodo, r.id); });
    alCambiar();
  };
  return (
    <div className="space-y-5">
      <Tarjeta titulo={nodo.nombre}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{nodo.region}, {new Intl.DisplayNames(["es"], { type: "region" }).of(nodo.pais)}{nodo.prueba && " · Nodo de prueba, sin GPU ni ventanas transmitidas"}</p>
          {ficha && (
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              {([["Procesador libre", `${ficha.libre.vcpu.toLocaleString("es-MX")} de ${ficha.oferta.vcpu}`], ["Memoria libre", `${enMb(ficha.libre.ramMb)} de ${enMb(ficha.oferta.ramMb)}`], ["Disco libre", `${enMb(ficha.libre.discoMb)} de ${enMb(ficha.oferta.discoMb)}`]] as const).map(([q, v]) => (
                <div key={q}><dt className="text-muted-foreground">{q}</dt><dd className="font-semibold tabular-nums text-foreground">{v}</dd></div>
              ))}
            </dl>
          )}
          <Permiso nodo={nodo} />
          <MensajeError>{fallo || error}</MensajeError>
          {autorizado && (
            <div className="flex flex-wrap gap-2">
              <Boton tono="principal" disabled={!ficha || saldo <= 0} onClick={() => setEditando("nuevo")}><Plus className="size-4" aria-hidden /> Crear</Boton>
              <Boton onClick={alCambiar}><RefreshCw className="size-4" aria-hidden /> Actualizar</Boton>
              <Boton tono="peligro" disabled={ocupado || encendidas.length === 0} onClick={() => void pararTodo()}><OctagonX className="size-4" aria-hidden /> Parar todo</Boton>
            </div>
          )}
          {autorizado && saldo <= 0 && <p className="text-sm text-amber-200">No te quedan Semillas. Añádelas en «Cartera».</p>}
        </div>
      </Tarjeta>
      {autorizado && ficha && cosas && (
        <>
          {editando && <FormularioRecurso key={editando === "nuevo" ? "nuevo" : editando.id} nodo={nodo} ficha={ficha} actual={editando === "nuevo" ? undefined : editando} conAlmacen={!!almacen} alTerminar={(r) => { setEditando(null); if (r) alCambiar(); }} />}
          {maquinas.length > 0 && <ul className="space-y-4">{maquinas.map((r) => <TarjetaRecurso key={r.id} nodo={nodo} r={r} alCambiar={alCambiar} alEditar={() => setEditando(r)} />)}</ul>}
          {almacen && <AlmacenNodo nodo={nodo} r={almacen} usadoBytes={cosas.usadoBytes} alCambiar={alCambiar} alEditar={() => setEditando(almacen)} />}
          {cosas.recursos.length === 0 && !editando && <Tarjeta><p className="text-sm text-muted-foreground">Aún no tienes nada en este nodo. Crea una neurona virtual, una web, un nodo para tus llamadas o un almacén.</p></Tarjeta>}
          {ficha.ia.length > 0 && <Ia nodo={nodo} ficha={ficha} alCambiar={alCambiar} />}
          {cosas.eventos.length > 0 && (
            <Tarjeta titulo="Lo último que pasó">
              <ul className="max-h-60 space-y-2 overflow-y-auto text-sm">{cosas.eventos.map((e, i) => <li key={`${e.t}-${i}`} className="flex gap-3"><time className="shrink-0 tabular-nums text-muted-foreground">{hora.format(e.t)}</time><span className="min-w-0 break-words text-foreground">{e.que}</span></li>)}</ul>
            </Tarjeta>
          )}
        </>
      )}
    </div>
  );
}

function Permiso({ nodo }: { nodo: NodoStarseed }) {
  const [texto, setTexto] = useState(String(nodo.topeDia ?? TOPE_INICIAL));
  const { ocupado, error, hacer } = useAccion();
  const n = Number(texto);
  const vale = texto.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <div className="space-y-2">
      <Campo id={`ss-tope-${nodo.id}`} etiqueta="Máximo de Semillas al día en este nodo" ayuda="Ninguna máquina ni pregunta puede pasar de ahí. Sin tu permiso, el nodo no puede gastar nada tuyo.">
        <div className="flex flex-wrap gap-2">
          <input id={`ss-tope-${nodo.id}`} type="number" inputMode="decimal" min={0} value={texto} onChange={(e) => setTexto(e.target.value)} className={`${CAMPO} max-w-40`} />
          <Boton tono={nodo.topeDia === null ? "principal" : "normal"} disabled={!vale || ocupado || n === nodo.topeDia} onClick={() => void hacer(() => autorizarNodo(nodo.id, n))}>{nodo.topeDia === null ? "Autorizar este nodo" : "Guardar"}</Boton>
        </div>
      </Campo>
      <MensajeError>{error}</MensajeError>
    </div>
  );
}

function Ia({ nodo, ficha, alCambiar }: { nodo: NodoStarseed; ficha: Ficha; alCambiar: () => void }) {
  const [modelo, setModelo] = useState(ficha.ia[0]);
  const [texto, setTexto] = useState("");
  const [respuesta, setRespuesta] = useState<{ texto: string; tokens: number; gasto: number } | null>(null);
  const { ocupado, error, hacer } = useAccion();
  return (
    <Tarjeta titulo="Preguntar a la IA del nodo">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setRespuesta(null); void hacer(async () => setRespuesta(await preguntar(nodo, modelo, [{ role: "user", content: texto.trim() }], 256))).then(alCambiar); }}>
        {ficha.ia.length > 1 && <Campo id="ss-ia-modelo" etiqueta="Modelo"><select id="ss-ia-modelo" value={modelo} onChange={(e) => setModelo(e.target.value)} className={CAMPO}>{ficha.ia.map((m) => <option key={m}>{m}</option>)}</select></Campo>}
        <Campo id="ss-ia-texto" etiqueta="Tu pregunta" ayuda={`${enSemillas(ficha.tarifa.iaMilTokens)} por cada mil tokens (unas 700 palabras). Este nodo no tiene GPU: puede tardar varios minutos.`}>
          <textarea id="ss-ia-texto" rows={3} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} className={`${CAMPO} py-2`} />
        </Campo>
        <Boton type="submit" tono="principal" disabled={ocupado || !texto.trim()}>{ocupado ? "Pensando… puede tardar minutos" : "Preguntar"}</Boton>
        <MensajeError>{error}</MensajeError>
        {respuesta && <div aria-live="polite" className="rounded-xl bg-foreground/5 p-3 text-sm"><p className="whitespace-pre-wrap break-words text-foreground">{respuesta.texto || "La IA no devolvió texto."}</p><p className="mt-2 text-xs tabular-nums text-muted-foreground">{respuesta.tokens} tokens · {enSemillasFino(respuesta.gasto)}</p></div>}
      </form>
    </Tarjeta>
  );
}
