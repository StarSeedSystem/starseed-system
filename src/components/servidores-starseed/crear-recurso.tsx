"use client";

/** Crear o cambiar un recurso del nodo, con su coste a la vista. Los topes salen de lo que el nodo tiene libre. */
import { useRef, useState } from "react";
import { cambiar, costeHora, crear, encender, nuevoId, type ConfigRecurso, type Ficha, type Recurso, type TipoRecurso } from "@/lib/servidores-starseed/nodo";
import type { NodoStarseed } from "@/lib/servidores-starseed/cuenta";
import { HORAS_MES, enSemillas, enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { Boton, CAMPO, Campo, Deslizador, Eleccion, MensajeError, Tarjeta, useAccion } from "./piezas";

export const NOMBRE_TIPO: Record<TipoRecurso, string> = { almacen: "Almacén", neurona: "Neurona virtual", contenedor: "Contenedor", nodo: "Nodo virtual" };
const QUE_ES: Record<TipoRecurso, string> = {
  almacen: "Espacio para guardar archivos de tus cerebros y compartirlos con un enlace.",
  neurona: "Un aparato Linux tuyo en el servidor, con consola, Python, Node y Git. Sus archivos se conservan al apagarla.",
  contenedor: "Una web publicada o un programa que corre sin pararse.",
  nodo: "Un servicio para tu malla: citas para llamadas o relevo de estaciones.",
};
const INICIAL: Record<TipoRecurso, ConfigRecurso> = {
  almacen: { discoMb: 1024 },
  neurona: { vcpu: 0.5, ramMb: 512, discoMb: 1024, apagarMin: 60, internet: true },
  contenedor: { vcpu: 0.25, ramMb: 128, discoMb: 256, apagarMin: 0, internet: true, publico: true, plantilla: "web" },
  nodo: { vcpu: 0.25, ramMb: 128, discoMb: 100, apagarMin: 0, rol: "encuentro" },
};
const APAGAR = [["15", "15 min sin usarla"], ["60", "1 hora"], ["480", "8 horas"], ["0", "Nunca"]] as const;
export const enMb = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toLocaleString("es-MX", { maximumFractionDigits: 1 })} GB` : `${mb} MB`);
/** «A=1» por línea. Las líneas sin «=» se dejan fuera. */
const aEntorno = (t: string) => Object.fromEntries(t.split("\n").map((l) => l.trim()).filter((l) => l.indexOf("=") > 0).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1)]));

export function FormularioRecurso({ nodo, ficha, actual, conAlmacen, alTerminar }: {
  nodo: NodoStarseed; ficha: Ficha; actual?: Recurso; conAlmacen: boolean; alTerminar: (r?: Recurso) => void;
}) {
  const [tipo, setTipo] = useState<TipoRecurso>(actual?.tipo ?? "neurona");
  const [nombre, setNombre] = useState(actual?.nombre ?? "");
  const [c, setC] = useState<ConfigRecurso>(actual?.config ?? INICIAL.neurona);
  const [entorno, setEntorno] = useState(Object.entries(actual?.config.entorno ?? {}).map(([k, v]) => `${k}=${v}`).join("\n"));
  const id = useRef(nuevoId());
  const { ocupado, error, hacer } = useAccion();
  const poner = (x: Partial<ConfigRecurso>) => setC((a) => ({ ...a, ...x }));
  const maquina = tipo !== "almacen";
  const libreDisco = ficha.libre.discoMb + (actual?.config.discoMb ?? 0);
  const minDisco = tipo === "almacen" ? 100 : 50;
  const maxDisco = Math.max(minDisco, Math.min(ficha.oferta.discoMb, libreDisco));
  const minRam = tipo === "neurona" ? 256 : 64;
  const t = ficha.tarifa;
  const encendido = costeHora(tipo, c, true, t), parado = costeHora(tipo, c, false, t);
  const noCabe = libreDisco < c.discoMb ? "Al nodo no le queda tanto disco libre." : maquina && (ficha.libre.ramMb < (c.ramMb ?? 0) || ficha.libre.vcpu < (c.vcpu ?? 0)) ? "Ahora mismo no cabe encendida; puedes crearla y encenderla cuando haya sitio." : "";
  const faltaOrden = tipo === "contenedor" && c.plantilla === "programa" && !c.orden?.trim();
  const elegir = (x: TipoRecurso) => { setTipo(x); setC(INICIAL[x]); setEntorno(""); };
  const guardar = () => hacer(async () => {
    const config: ConfigRecurso = { ...c, ...(tipo === "neurona" || tipo === "contenedor" ? { entorno: aEntorno(entorno) } : {}) };
    const n = nombre.trim() || NOMBRE_TIPO[tipo];
    if (actual) return alTerminar(await cambiar(nodo, actual.id, { nombre: n, config }));
    let r = await crear(nodo, id.current, tipo, n, config);
    id.current = nuevoId();
    // Lo que se crea se usa: se enciende si cabe. Si no puede, queda creado y su tarjeta dice por qué.
    if (maquina && !noCabe) r = await encender(nodo, r.id).catch(() => r);
    alTerminar(r);
  });
  return (
    <Tarjeta titulo={actual ? `Cambiar «${actual.nombre}»` : "Crear"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
        {!actual && <Eleccion etiqueta="Qué quieres" opciones={(["neurona", "contenedor", "nodo", ...(conAlmacen ? [] : ["almacen"])] as TipoRecurso[]).map((x) => [x, NOMBRE_TIPO[x]] as const)} valor={tipo} alCambiar={elegir} />}
        <p className="text-sm leading-relaxed text-muted-foreground">{QUE_ES[tipo]}</p>
        <Campo id="ss-r-nombre" etiqueta="Nombre"><input id="ss-r-nombre" maxLength={60} value={nombre} placeholder={NOMBRE_TIPO[tipo]} onChange={(e) => setNombre(e.target.value)} className={CAMPO} /></Campo>
        {tipo === "contenedor" && <Eleccion etiqueta="Qué correrá" opciones={[["web", "Una web"], ["programa", "Un programa"]] as const} valor={c.plantilla ?? "web"} alCambiar={(plantilla) => poner({ plantilla, publico: plantilla === "web" })} />}
        {tipo === "nodo" && <Eleccion etiqueta="Qué hará" opciones={[["encuentro", "Citas para llamadas"], ["estaciones", "Relevo de estaciones"]] as const} valor={c.rol ?? "encuentro"} alCambiar={(rol) => poner({ rol })} />}
        {maquina && (
          <>
            <Deslizador id="ss-r-cpu" etiqueta="Procesador" min={0.1} max={ficha.oferta.vcpu} paso={0.05} valor={c.vcpu ?? 0.1} texto={`${c.vcpu} de ${ficha.oferta.vcpu}`} alCambiar={(vcpu) => poner({ vcpu })} />
            <Deslizador id="ss-r-ram" etiqueta="Memoria" min={minRam} max={ficha.oferta.ramMb} paso={64} valor={c.ramMb ?? minRam} texto={enMb(c.ramMb ?? minRam)} alCambiar={(ramMb) => poner({ ramMb })} />
          </>
        )}
        <Deslizador id="ss-r-disco" etiqueta={maquina ? "Disco" : "Espacio"} min={minDisco} max={maxDisco} paso={10} valor={Math.min(c.discoMb, maxDisco)} texto={enMb(c.discoMb)} alCambiar={(discoMb) => poner({ discoMb })} />
        {maquina && <Eleccion etiqueta="Apagarse sola" opciones={APAGAR} valor={String(c.apagarMin ?? 0) as (typeof APAGAR)[number][0]} alCambiar={(v) => poner({ apagarMin: Number(v) })} />}
        {(tipo === "neurona" || tipo === "contenedor") && (
          <details className="rounded-xl border border-border/60 px-3 py-2">
            <summary className="min-h-9 cursor-pointer content-center text-sm font-medium text-foreground">Más opciones</summary>
            <div className="space-y-4 pb-2 pt-3">
              <Casilla id="ss-r-internet" marcada={c.internet !== false} alCambiar={(internet) => poner({ internet })}>Puede salir a internet</Casilla>
              {tipo === "contenedor" && <Casilla id="ss-r-publico" marcada={c.publico === true} alCambiar={(publico) => poner({ publico })}>Publicar en una dirección web que puede abrir cualquiera</Casilla>}
              {c.plantilla !== "web" && (
                <>
                  <Campo id="ss-r-orden" etiqueta="Orden de arranque" ayuda={tipo === "contenedor" ? "Lo que arranca tu programa. Si publica una web, que escuche en el puerto 8080." : "Opcional: lo que se ejecuta cada vez que se enciende."}>
                    <input id="ss-r-orden" value={c.orden ?? ""} onChange={(e) => poner({ orden: e.target.value })} spellCheck={false} className={`${CAMPO} font-mono`} placeholder="python3 /datos/app.py" />
                  </Campo>
                  <Campo id="ss-r-entorno" etiqueta="Variables" ayuda="Una por línea: NOMBRE=valor. En este nodo de prueba no pongas claves importantes.">
                    <textarea id="ss-r-entorno" rows={3} value={entorno} onChange={(e) => setEntorno(e.target.value)} spellCheck={false} className={`${CAMPO} py-2 font-mono`} />
                  </Campo>
                </>
              )}
            </div>
          </details>
        )}
        {faltaOrden && <p className="text-sm text-amber-200">Falta la orden de arranque: está en «Más opciones».</p>}
        <p aria-live="polite" className="rounded-xl bg-foreground/5 px-3 py-2 text-sm tabular-nums text-foreground">
          {maquina ? <>En marcha: {enSemillasFino(encendido)} por hora. En pausa: {enSemillasFino(parado * HORAS_MES)} al mes por su disco.</> : <>{enSemillasFino(encendido * HORAS_MES)} al mes. Descargar cuesta {enSemillas(t.salidaGb)} por GB.</>}
        </p>
        {noCabe && <p className="text-sm text-amber-200">{noCabe}</p>}
        <MensajeError>{error}</MensajeError>
        <div className="flex flex-wrap gap-2">
          <Boton type="submit" tono="principal" disabled={ocupado || faltaOrden || libreDisco < c.discoMb}>{ocupado ? "Un momento…" : actual ? "Guardar cambios" : "Crear"}</Boton>
          <Boton disabled={ocupado} onClick={() => alTerminar()}>Cancelar</Boton>
        </div>
      </form>
    </Tarjeta>
  );
}

function Casilla({ id, marcada, alCambiar, children }: { id: string; marcada: boolean; alCambiar: (v: boolean) => void; children: string }) {
  return <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"><input id={id} type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} className="size-5 shrink-0 cursor-pointer accent-primary" />{children}</label>;
}
