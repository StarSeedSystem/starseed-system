"use client";

/** Elegir si un cerebro, un nodo o una neurona vive en un servidor StarSeed, tiene allí su respaldo o ninguna de las dos (SEM1224). */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CloudDownload, Copy, History, Link2, Link2Off, Lock, RefreshCw, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { getBrain } from "@/lib/brains/brains";
import { alojar, dejar, enlacePublico, hacerPublico, leerVersion, quitarSobrantes, recuperarVersion, restaurarNeurona, sincronizar, sobrantes, traerDelServidor, versionesAnteriores, type Sujeto, type Version } from "@/lib/servidores-starseed/alojar";
import { nodoAutorizado, useCuentaStarseed, type NodoStarseed, type TarifaNodo } from "@/lib/servidores-starseed/cuenta";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { claveLugar, ultimaDe, useLugares, type Lugar, type Papel } from "@/lib/servidores-starseed/lugares";
import { costeHora } from "@/lib/servidores-starseed/nodo";
import { HORAS_MES, enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { cn } from "@/lib/utils";
import { thisDeviceId } from "@/lib/neurons/neurons";
import { Boton, CAMPO, Campo, MensajeError, useAccion } from "./piezas";

type Opcion = "no" | Papel;
const TEXTOS: Record<Sujeto["tipo"], Record<Opcion, readonly [string, string]>> = {
  cerebro: {
    no: ["Solo en tu cuenta y tus aparatos", "Gratis. Como está ahora."],
    respaldo: ["Respaldo en el servidor", "Una copia al día, mientras uses StarSeed OS. Guarda las tres versiones anteriores de cada memoria."],
    principal: ["Vivo en el servidor", "Lo que cambia aquí o allí pasa al otro lado cada dos minutos con StarSeed OS abierto. Tu cuenta conserva su copia para trabajar sin conexión."],
  },
  neurona: {
    no: ["Solo en este aparato y tu cuenta", "Gratis. Como está ahora."],
    respaldo: ["Respaldo de sus ajustes", "Su nombre, permisos y ajustes, sin contraseñas. Sirve para recuperarla o prepararla en otro aparato."],
    principal: ["Vive en el servidor", "Crea una neurona virtual Linux con sus ajustes, disponible aunque tu aparato esté apagado. No copia los programas ni los archivos del aparato."],
  },
};
const fecha = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const escucharUltimas = (f: () => void) => { window.addEventListener("starseed:servidores-ultimas", f); return () => window.removeEventListener("starseed:servidores-ultimas", f); };

function coste(tipo: Sujeto["tipo"], o: Opcion, t: TarifaNodo): string {
  if (o === "no") return "";
  const gb = `Almacén de 1 GB, compartido por todo lo que guardes: ${enSemillasFino(costeHora("almacen", { discoMb: 1024 }, true, t) * HORAS_MES)} al mes.`;
  return tipo === "neurona" && o === "principal" ? `${gb} La neurona, ${enSemillasFino(costeHora("neurona", { vcpu: 0.5, ramMb: 512, discoMb: 1024 }, true, t))} por hora encendida; se apaga tras una hora sin usarla.` : gb;
}

export function LugarEnServidor({ sujeto, publico = false, cifrado = false }: { sujeto: Sujeto; publico?: boolean; cifrado?: boolean }) {
  const { tipo, id, nombre } = sujeto;
  const clave = claveLugar(tipo, id);
  const cuenta = useCuentaStarseed();
  const lugar = useLugares()[clave];
  const ultima = useSyncExternalStore(escucharUltimas, () => JSON.stringify(ultimaDe(clave)), () => "null");
  const u = JSON.parse(ultima) as ReturnType<typeof ultimaDe>;
  const [nodoId, setNodoId] = useState("");
  const [elegida, setElegida] = useState<Opcion | null>(null);
  const [borrar, setBorrar] = useState(false);
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const lista = cuenta.estado === "lista" ? cuenta : null;
  const nodos = lista?.nodos.filter((n) => n.topeDia !== null) ?? [];
  const nodo = nodos.find((n) => n.id === (nodoId || lugar?.nodoId)) ?? (lugar && !nodoId ? null : nodoAutorizado(cuenta));
  const actual: Opcion = lugar?.papel ?? "no", valor = elegida ?? actual;
  const cambia = valor !== actual || (!!lugar && !!nodo && nodo.id !== lugar.nodoId);

  const guardar = async () => {
    if (valor === "no") {
      if (borrar && !(await confirmar({ title: "Quitar la copia del servidor", description: `Se borra lo que hay de «${nombre}» en el servidor${lugar?.recursoId ? ", con su neurona virtual y sus archivos" : ""}. Lo de StarSeed OS no cambia.`, confirmText: "Quitar", destructive: true }))) return;
      const viejo = lista?.nodos.find((n) => n.id === lugar?.nodoId) ?? null;
      if (await hacer(() => dejar(viejo, sujeto, borrar))) setElegida(null);
      return;
    }
    if (!nodo || !lista) return;
    const avisos = [coste(tipo, valor, lista.cartera.tarifa), tipo === "cerebro" && !cifrado ? "Quien administra el servidor podría leer lo que no esté cifrado. Puedes cifrarlo antes en Cerebro › Memorias › Ajustes › Privacidad." : ""].filter(Boolean).join(" ");
    if (!(await confirmar({ title: `${TEXTOS[tipo][valor][0]}: «${nombre}»`, description: `${avisos}${lista.cartera.prueba ? " Son Semillas de prueba: no se cobra dinero." : ""}`, confirmText: "Usar el servidor" }))) return;
    if (await hacer(() => alojar(nodo, sujeto, valor))) { setElegida(null); setNodoId(""); }
  };

  return (
    <div className="space-y-3">
      <fieldset disabled={!lista || !nodos.length || ocupado} className="min-w-0 space-y-2">
        <legend className="sr-only">Dónde vive «{nombre}»</legend>
        {(["no", "respaldo", "principal"] as const).map((o) => (
          <label key={o} className={cn("flex min-h-11 items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors duration-150", valor === o ? "border-primary/60 bg-primary/15" : "border-border/60", lista && nodos.length ? "cursor-pointer hover:bg-foreground/10" : "cursor-not-allowed opacity-70")}>
            <input type="radio" name={`ss-lugar-${clave}`} checked={valor === o} onChange={() => setElegida(o)} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed" />
            <span className="min-w-0 text-sm"><span className="block font-medium text-foreground">{TEXTOS[tipo][o][0]}{o !== "no" && !lista && cuenta.estado !== "cargando" && <span className="ml-2 text-xs font-normal text-amber-200">Próximamente</span>}</span><span className="block leading-relaxed text-muted-foreground">{TEXTOS[tipo][o][1]}</span></span>
          </label>
        ))}
      </fieldset>
      {cuenta.estado === "no-disponible" && <p className="text-sm text-muted-foreground">{NO_DISPONIBLE} <Enlace href="/servidores-starseed?pestana=casos">Ver para qué servirá</Enlace></p>}
      {cuenta.estado === "error" && <MensajeError>{cuenta.motivo}</MensajeError>}
      {lista && !nodos.length && <p className="text-sm text-muted-foreground">Primero autoriza un servidor en <Enlace href="/servidores-starseed?pestana=servidor">Mi servidor</Enlace>.</p>}
      {nodos.length > 1 && valor !== "no" && (
        <Campo id={`ss-nodo-${clave}`} etiqueta="Servidor"><select id={`ss-nodo-${clave}`} value={nodo?.id ?? ""} disabled={ocupado} onChange={(e) => setNodoId(e.target.value)} className={cn(CAMPO, "cursor-pointer")}>{!nodo && <option value="">Elige uno</option>}{nodos.map((n) => <option key={n.id} value={n.id}>{n.nombre} · {n.region}</option>)}</select></Campo>
      )}
      {nodos.length === 1 && valor !== "no" && nodo && <p className="text-sm text-muted-foreground">Servidor: {nodo.nombre}, {nodo.region}.</p>}
      {cambia && valor === "no" && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"><input type="checkbox" checked={borrar} onChange={(e) => setBorrar(e.target.checked)} className="size-5 shrink-0 cursor-pointer accent-primary" /> Quitar también la copia del servidor. Si la conservas, sigue ocupando tu almacén.</label>
      )}
      {cambia && (
        <div className="flex flex-wrap gap-2">
          <Boton tono="principal" disabled={ocupado || (valor !== "no" && !nodo)} onClick={() => void guardar()}>{ocupado ? "Pasando los datos…" : "Guardar el cambio"}</Boton>
          <Boton disabled={ocupado} onClick={() => { setElegida(null); setNodoId(""); }}>Cancelar</Boton>
        </div>
      )}
      <MensajeError>{error}</MensajeError>
      {lugar && !cambia && (
        <div className="space-y-3 border-t border-border/50 pt-3">
          {u && <p className={cn("text-sm", u.ok ? "text-muted-foreground" : "text-amber-200")}>{u.texto} <time dateTime={new Date(u.t).toISOString()} className="tabular-nums">{fecha.format(u.t)}</time></p>}
          {nodo && (
            <div className="flex flex-wrap gap-2">
              <Boton disabled={ocupado} onClick={() => void hacer(() => sincronizar(nodo, sujeto, lugar))}><RefreshCw className="size-4" aria-hidden /> Sincronizar ahora</Boton>
              {tipo === "neurona" && <RestaurarNeurona nodo={nodo} id={id} nombre={nombre} />}
            </div>
          )}
          {nodo && tipo === "cerebro" && <Sobrantes nodo={nodo} id={id} lugar={lugar} vuelta={u?.t ?? 0} />}
          {nodo && tipo === "cerebro" && <Versiones nodo={nodo} id={id} vuelta={u?.t ?? 0} />}
          {nodo && (publico || lugar.publico) && <EnlaceLectura nodo={nodo} id={id} lugar={lugar} cifrado={cifrado} />}
        </div>
      )}
    </div>
  );
}

const Enlace = ({ href, children }: { href: string; children: string }) => <Link href={href} className="cursor-pointer font-medium text-foreground underline underline-offset-2 hover:text-primary">{children}</Link>;

/** Memorias borradas o movidas aquí que siguen en el servidor: se decide a mano. */
function Sobrantes({ nodo, id, lugar, vuelta }: { nodo: NodoStarseed; id: string; lugar: Lugar; vuelta: number }) {
  const [ids, setIds] = useState<string[]>([]);
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const { url } = nodo;
  const mirar = useCallback(() => sobrantes({ url } as NodoStarseed, id).then(setIds, () => undefined), [url, id]);
  useEffect(() => { void mirar(); }, [mirar, vuelta]);
  if (!ids.length) return <MensajeError>{error}</MensajeError>;
  const alDia = async () => { await sincronizar(nodo, { tipo: "cerebro", id }, lugar); await mirar(); };
  const traer = () => hacer(async () => {
    const c = await getBrain(id);
    if (!c) throw new Error("No se pudo leer el cerebro.");
    await traerDelServidor(nodo, c, ids);
    await alDia();
  });
  const quitar = async () => {
    if (!(await confirmar({ title: "Quitar del servidor", description: `Se borran del servidor ${ids.length} que ya no están en este cerebro. No se pueden recuperar después.`, confirmText: "Quitar", destructive: true }))) return;
    await hacer(async () => { await quitarSobrantes(nodo, id, ids); await alDia(); });
  };
  return (
    <div className="space-y-2 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
      <p className="text-sm text-amber-100">{ids.length === 1 ? "1 memoria está en el servidor y ya no en este cerebro." : `${ids.length} memorias están en el servidor y ya no en este cerebro.`}</p>
      <div className="flex flex-wrap gap-2">
        <Boton disabled={ocupado} onClick={() => void traer()}><CloudDownload className="size-4" aria-hidden /> Traerlas</Boton>
        <Boton tono="peligro" disabled={ocupado} onClick={() => void quitar()}><Trash2 className="size-4" aria-hidden /> Quitarlas del servidor</Boton>
      </div>
      <MensajeError>{error}</MensajeError>
    </div>
  );
}

/** Lo que el servidor guardó antes de cada cambio, para verlo y volver a ponerlo. */
function Versiones({ nodo, id, vuelta }: { nodo: NodoStarseed; id: string; vuelta: number }) {
  const [abiertas, setAbiertas] = useState(false);
  const [lista, setLista] = useState<Version[] | null>(null);
  const [vista, setVista] = useState<{ ruta: string; texto: string } | null>(null);
  const [hecho, setHecho] = useState("");
  const { ocupado, error, hacer } = useAccion();
  const [fallo, setFallo] = useState("");
  const confirmar = useConfirm();
  const { url } = nodo;
  useEffect(() => {
    if (!abiertas) return;
    let vivo = true;
    versionesAnteriores({ url } as NodoStarseed, id).then((l) => { if (vivo) { setLista(l); setFallo(""); } }, (e) => { if (vivo) setFallo(e instanceof Error ? e.message : "No se pudieron leer."); });
    return () => { vivo = false; };
  }, [abiertas, url, id, vuelta]);
  const ver = (v: Version) => vista?.ruta === v.ruta ? setVista(null) : void hacer(async () => setVista({ ruta: v.ruta, texto: await leerVersion(nodo, id, v) }));
  const recuperar = async (v: Version) => {
    if (!(await confirmar({ title: `Recuperar «${v.nombre}»`, description: "Esta versión sustituye a la de ahora en tu cerebro. La de ahora queda aquí, entre las anteriores.", confirmText: "Recuperar" }))) return;
    setHecho("");
    if (await hacer(async () => {
      const c = await getBrain(id);
      if (!c) throw new Error("No se pudo leer el cerebro.");
      await recuperarVersion(nodo, c, v);
    })) { setVista(null); setHecho(`«${v.nombre}» recuperada.`); }
  };
  return (
    <div className="space-y-2">
      <Boton aria-expanded={abiertas} onClick={() => setAbiertas(!abiertas)}><History className="size-4" aria-hidden /> Versiones anteriores</Boton>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{hecho}</p>
      {abiertas && (lista?.length ? (
        <ul className="divide-y divide-border/50 rounded-xl border border-border/60">
          {lista.map((v) => (
            <li key={v.ruta} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 basis-40 text-sm"><span className="block truncate font-medium text-foreground">{v.nombre}</span><time dateTime={new Date(v.guardada).toISOString()} className="tabular-nums text-muted-foreground">{fecha.format(v.guardada)}</time></p>
                <Boton disabled={ocupado} aria-expanded={vista?.ruta === v.ruta} aria-label={`${vista?.ruta === v.ruta ? "Ocultar" : "Ver"} ${v.nombre} del ${fecha.format(v.guardada)}`} onClick={() => ver(v)}>{vista?.ruta === v.ruta ? "Ocultar" : "Ver"}</Boton>
                <Boton disabled={ocupado} aria-label={`Recuperar ${v.nombre} del ${fecha.format(v.guardada)}`} onClick={() => void recuperar(v)}>Recuperar</Boton>
              </div>
              {vista?.ruta === v.ruta && <pre tabIndex={0} className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background/60 p-3 text-xs text-foreground">{vista.texto || "(vacía)"}</pre>}
            </li>
          ))}
        </ul>
      ) : !fallo && <p className="text-sm text-muted-foreground">{lista ? "Aún no hay ninguna. Cuando una memoria cambia, la versión de antes se guarda aquí; como mucho, tres por memoria." : "Leyendo…"}</p>)}
      <MensajeError>{error || (abiertas ? fallo : "")}</MensajeError>
    </div>
  );
}

function EnlaceLectura({ nodo, id, lugar, cifrado }: { nodo: NodoStarseed; id: string; lugar: Lugar; cifrado: boolean }) {
  const abierto = !!lugar.publico;
  const [enlace, setEnlace] = useState("");
  const [copiado, setCopiado] = useState(false);
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  if (cifrado && !abierto) return <p className="flex items-start gap-2 text-sm text-muted-foreground"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> Con el cerebro cifrado no hay enlace de lectura.</p>;
  const cambiar = async (si: boolean) => {
    if (si && !(await confirmar({ title: "Abrir un enlace de lectura", description: `Cualquiera que tenga el enlace podrá leer todas las memorias de este cerebro, también las que añadas después. ${lugar.papel === "respaldo" ? "Con el respaldo, lo que cambies o borres llega al enlace una vez al día, o al pulsar «Sincronizar ahora»." : "Lo que cambies o borres llega al enlace cada dos minutos, con StarSeed OS abierto."}`, confirmText: "Abrir el enlace" }))) return;
    await hacer(async () => {
      const c = await getBrain(id);
      if (!c) throw new Error("No se pudo leer el cerebro.");
      setEnlace((await hacerPublico(nodo, c, si)) ?? "");
    });
  };
  const copiar = () => hacer(async () => {
    const e = enlace || (await enlacePublico(nodo, id)) || "";
    setEnlace(e);
    await navigator.clipboard.writeText(e);
    setCopiado(true);
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {abierto
          ? <><Boton disabled={ocupado} onClick={() => void copiar()}><Copy className="size-4" aria-hidden /> {copiado ? "Enlace copiado" : "Copiar el enlace de lectura"}</Boton><Boton disabled={ocupado} onClick={() => void cambiar(false)}><Link2Off className="size-4" aria-hidden /> Cerrar el enlace</Boton></>
          : <Boton disabled={ocupado} onClick={() => void cambiar(true)}><Link2 className="size-4" aria-hidden /> Abrir un enlace de lectura</Boton>}
      </div>
      {enlace && abierto && <p className="break-all text-xs text-muted-foreground">{enlace}</p>}
      <MensajeError>{error}</MensajeError>
    </div>
  );
}

function RestaurarNeurona({ nodo, id, nombre }: { nodo: NodoStarseed; id: string; nombre: string }) {
  const { ocupado, error, hacer } = useAccion();
  const [hecho, setHecho] = useState(false);
  const confirmar = useConfirm();
  const aqui = thisDeviceId();
  const mismo = aqui === id;
  const poner = async () => {
    if (!aqui || !(await confirmar({ title: mismo ? "Recuperar los ajustes guardados" : `Usar los ajustes de «${nombre}» en este aparato`, description: mismo ? "Los ajustes de ahora se cambian por los de la última copia." : "Los ajustes y permisos de este aparato se cambian por los de la copia. Los permisos de agentes, micrófono y cámara no se tocan.", confirmText: "Usar la copia" }))) return;
    setHecho(await hacer(() => restaurarNeurona(nodo, id, aqui)));
  };
  return (
    <>
      <Boton disabled={ocupado || !aqui} onClick={() => void poner()}><CloudDownload className="size-4" aria-hidden /> {hecho ? "Ajustes puestos" : mismo ? "Recuperar la copia" : "Usar sus ajustes aquí"}</Boton>
      <MensajeError>{error}</MensajeError>
    </>
  );
}
