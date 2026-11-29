"use client";

/**
 * AparatoNuevoDialogo — Ajustes › Neuronas › ventana «Este aparato es nuevo» (NEU1125B · 2026-11-25).
 * Contrato: architecture/neuronas-un-aparato.md y la petición de Maggasukha del 25-11.
 *
 * Al detectar «aparato nuevo» (NEU1125A: la huella nativa no coincide) aparece esta ventana con el
 * modelo y el sistema detectados y dos caminos: «Crear una neurona nueva para este aparato»
 * (RECOMENDADO: una neurona por aparato, con nombre propuesto editable) o «Unirlo a una neurona
 * existente» (lista de las de la cuenta, con su aparato y última vez vista). No se cierra sola ni
 * elige por la persona; se puede posponer y queda el aviso.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Link2, Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  NEURON_EVENT,
  cambiarNeuronaDeEsteAparato,
  colorEsteAparato,
  guardarIdUnicoEsteAparato,
  idReservadoEsteAparato,
  idUnicoEsteAparato,
  listNeurons,
  nombreEsteAparato,
  resolverAliasEsteMedio,
  thisDeviceId,
} from "@/lib/neurons/neurons";
import { idCanonico } from "@/lib/neurons/id-unico-red";
import { useComprobacionId, type ComprobacionId } from "./use-comprobacion-id";
import { neuronDeviceSyncId } from "@/lib/network/identidad-dispositivo";
import { normalizarColor } from "@/lib/neurons/color-publico";
import { SelectorColorAparato } from "@/components/neurons/selector-color-aparato";
import { neuronasParaElegir, type NeuronaParaElegir } from "@/lib/neurons/aparatos-de-neurona";
import { aparatoDeEsteMedio } from "@/lib/neurons/aparato-este-medio";
import {
  claveRevisionPospuesto,
  claveRevisionVista,
  revisarIdentidadCompartida,
  type RevisionIdentidad,
} from "@/lib/neurons/revision-identidad";
import { OS_VERSION } from "@/lib/version/os-release";

type Camino = "" | "unir" | "nueva";

export interface AparatoNuevoDialogoProps {
  /** Revisión de identidad compartida (NEU1126E): cuando se pasa, se muestra la ventana «comparte neurona». */
  revision?: RevisionIdentidad;
  /** Versión de la app para la comprobación «una vez por versión». */
  version?: string;
}

/** Nombres legibles de los sistemas conocidos (solo para texto de UI). */
export const NOMBRE_SO: Record<string, string> = {
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
  android: "Android",
  ios: "iOS",
};

/** ¿El valor es un sistema reconocido? Pura. */
export function tipoAparato(so: unknown): boolean {
  return typeof so === "string" && so.trim().length > 0;
}

/** «hace X» con la última vez vista de una neurona, sin fechas inventadas. Pura. */
export function textoUltimaVez(visto: number | undefined, ahora: number = Date.now()): string {
  if (typeof visto !== "number" || !Number.isFinite(visto) || visto <= 0 || visto > ahora) return "";
  const min = Math.floor((ahora - visto) / 60_000);
  if (min === 0) return "vista hace 0 min";
  if (min < 60) return `vista hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `vista hace ${h} h`;
  const d = Math.floor(h / 24);
  return `vista hace ${d} d`;
}

/** Propuesta de nombre para la neurona nueva: el nombre del aparato si se conoce. Pura. */
export function nombrePropuesto(nombreAparato: string | null | undefined): string {
  const t = (nombreAparato ?? "").replace(/\s+/g, " ").trim();
  return t || "Neurona nueva";
}

/** (NEU1128B) Estado del ID único bajo su campo: libre / ocupado / comprobando, con sugerencias que se pulsan. */
function EstadoIdUnico({ c, rechazado, onElegir }: { c: ComprobacionId; rechazado: { sugerencias: string[] } | null; onElegir: (id: string) => void }) {
  const sugerencias = rechazado?.sugerencias ?? c.sugerencias;
  const ocupadoYa = rechazado !== null || c.estado === "ocupado";
  return (
    <span role="status" aria-live="polite" className="block min-h-4 text-[11px]">
      {ocupadoYa ? (
        <span className="text-destructive">Ese ID ya lo usa otro aparato de la red</span>
      ) : c.estado === "libre" ? (
        <span className="text-emerald-500">{c.mensaje}</span>
      ) : c.estado === "invalido" ? (
        <span className="text-amber-500">{c.mensaje}</span>
      ) : c.estado === "comprobando" ? (
        <span>{c.mensaje}</span>
      ) : null}
      {sugerencias.length > 0 && (
        <span className="ml-1">
          Prueba:{" "}
          {sugerencias.map((s) => (
            <button key={s} type="button" onClick={() => onElegir(s)} className="mr-1 cursor-pointer font-mono underline transition-colors duration-200 hover:text-foreground">
              {s}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

export function AparatoNuevoDialogo({ revision, version }: AparatoNuevoDialogoProps = {}) {
  const [lista, setLista] = useState<NeuronaParaElegir[]>([]);
  const [modelo, setModelo] = useState<string | null>(null);
  const [sistema, setSistema] = useState<string | null>(null);
  const [camino, setCamino] = useState<Camino>("");
  const [elegida, setElegida] = useState<string | null>(null);
  const [nombreNueva, setNombreNueva] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [caminoCompartida, setCaminoCompartida] = useState<"" | "crear">("");
  const [revisionCalculada, setRevisionCalculada] = useState<RevisionIdentidad | null>(null);
  const [nombreNuevaCompartida, setNombreNuevaCompartida] = useState(revision?.nombrePropuesto ?? "");
  const [idUnicoLocal, setIdUnicoLocal] = useState("");
  // (NEU1128B) El ID es único en toda la red: se comprueba al escribir y se reserva antes de guardarlo.
  const [idRechazado, setIdRechazado] = useState<{ sugerencias: string[] } | null>(null);
  const idDistinto = idUnicoLocal.trim() !== "" && !(idReservadoEsteAparato() && idCanonico(idUnicoLocal) === idCanonico(idUnicoEsteAparato()));
  const comprobacionId = useComprobacionId(idUnicoLocal, idDistinto, neuronDeviceSyncId());
  const [colorLocal, setColorLocal] = useState("");
  const [cerrada, setCerrada] = useState(false);
  // (DIR1128H) Las propuestas se siembran UNA sola vez. Antes `cargar` dependía del ID y del color: al vaciar el ID
  // se volvía a rellenar solo, cada tecla en el ID reponía el nombre propuesto encima de lo escrito, y el nombre de
  // la neurona compartida no se podía dejar vacío mientras se corregía. Lo que la persona borra, borrado se queda.
  const sembrado = useRef({ perfil: false, nombreNueva: false, nombreCompartida: Boolean(revision?.nombrePropuesto) });

  const cargar = useCallback(async () => {
    try {
      const filas = await listNeurons({ fresco: true });
      const yo = resolverAliasEsteMedio() || thisDeviceId();
      setLista(neuronasParaElegir(filas, yo));
      const syncId = neuronDeviceSyncId() || thisDeviceId();
      if (!sembrado.current.perfil && syncId) {
        sembrado.current.perfil = true;
        // El ID y el color que este aparato YA tiene (o su propuesta): no se pisa lo personalizado en Señales.
        setIdUnicoLocal((previo) => previo || idUnicoEsteAparato());
        setColorLocal((previo) => previo || colorEsteAparato());
      }
      // Revisión de identidad (NEU1126E): ¿la usan dos o más aparatos vivos con huella distinta?
      const fila = filas.find((f) => f.id === yo);
      setRevisionCalculada(
        fila
          ? revisarIdentidadCompartida({
              idNeurona: fila.id,
              nombreNeurona: fila.name,
              capabilities: fila.capabilities,
              yoId: syncId,
              ahora: Date.now(),
            })
          : null,
      );
    } catch {
      setLista([]);
      setRevisionCalculada(null);
    }
  }, []);

  useEffect(() => {
    if (!sembrado.current.nombreNueva) {
      sembrado.current.nombreNueva = true;
      setNombreNueva(nombrePropuesto(nombreEsteAparato()));
    }
    void cargar();
    void aparatoDeEsteMedio({}).then((a) => {
      setModelo(a?.equipo ?? null);
      if (!a) {
        setSistema(null);
        return;
      }
      setSistema(tipoAparato(a.so) ? `${a.so ? NOMBRE_SO[a.so as keyof typeof NOMBRE_SO] ?? a.so : ""}${a.soV ? ` ${a.soV}` : ""}` : null);
    });
    const alCambiar = () => void cargar();
    window.addEventListener(NEURON_EVENT, alCambiar);
    return () => window.removeEventListener(NEURON_EVENT, alCambiar);
  }, [cargar]);

  const otras = lista.filter((n) => !n.esActual);

  /* ── Ventana «comparte neurona» (NEU1126E) ── */
  const rev = revision ?? revisionCalculada;
  const propuestoCompartida = rev?.nombrePropuesto ?? "";
  useEffect(() => {
    if (sembrado.current.nombreCompartida || !propuestoCompartida) return;
    sembrado.current.nombreCompartida = true;
    setNombreNuevaCompartida(propuestoCompartida);
  }, [propuestoCompartida]);
  const ver = version ?? OS_VERSION;
  const yaVista = rev ? fueVista(rev, ver) || fueVista(rev, ver, true) : false;
  const mostrarCompartida = Boolean(rev) && !yaVista && !cerrada;

  /** Guarda el ID (reservándolo primero) y el color. `false` si el ID está ocupado o no vale: no se sigue. */
  const persistirPerfilLocal = async (): Promise<boolean> => {
    setIdRechazado(null);
    const id = idUnicoLocal.trim();
    if (id && idDistinto) {
      const r = await guardarIdUnicoEsteAparato(id);
      if (r.estado === "ocupado") {
        setIdRechazado({ sugerencias: r.sugerencias });
        return false;
      }
      if (r.estado === "invalido") {
        setMensaje(r.mensaje);
        return false;
      }
    }
    try {
      const c = normalizarColor(colorLocal);
      if (c) window.localStorage.setItem("starseed.aparato.color.v1", c);
    } catch { /* sin almacenamiento */ }
    return true;
  };

  const alEscribirId = (valor: string) => {
    setIdUnicoLocal(valor);
    setIdRechazado(null);
  };

  async function crearPropia() {
    const nombre = (nombreNuevaCompartida.trim() || rev?.nombrePropuesto || "").trim();
    setOcupado(true);
    setMensaje("");
    if (!(await persistirPerfilLocal())) {
      setOcupado(false);
      return;
    }
    const r = await cambiarNeuronaDeEsteAparato(null, nombre);
    setOcupado(false);
    setCaminoCompartida("");
    if (r.ok) {
      if (rev) marcarVista(rev, ver);
      setCerrada(true);
      setMensaje(`Este aparato tiene ahora su propia neurona «${nombre}».`);
    } else {
      setMensaje("No se pudo crear la neurona propia. No se tocó nada.");
    }
  }

  function seguirMisma() {
    if (!rev) return;
    marcarVista(rev, ver);
    setCerrada(true);
    setMensaje(`Se queda en la misma neurona «${rev.nombreNeurona}» (fusionadas).`);
  }

  function posponerCompartida() {
    if (!rev) return;
    marcarPospuesto(rev, ver);
    setCerrada(true);
    setMensaje("Aviso pospuesto: sigue visible en Ajustes › Neuronas. Puedes volver cuando quieras.");
  }

  function fueVista(r: RevisionIdentidad, v?: string, pospuesto = false): boolean {
    try {
      const clave = pospuesto ? claveRevisionPospuesto(v, r.idNeurona) : claveRevisionVista(v, r.idNeurona);
      return typeof window !== "undefined" && !!window.localStorage.getItem(clave);
    } catch {
      return false;
    }
  }

  function marcarVista(r: RevisionIdentidad, v?: string): void {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(claveRevisionVista(v, r.idNeurona), String(Date.now()));
    } catch {
      /* sin almacenamiento */
    }
  }

  function marcarPospuesto(r: RevisionIdentidad, v?: string): void {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(claveRevisionPospuesto(v, r.idNeurona), String(Date.now()));
    } catch {
      /* sin almacenamiento */
    }
  }

  async function mover(destino: string | null, nombreNuevaNeurona?: string) {
    setOcupado(true);
    setMensaje("");
    if (!(await persistirPerfilLocal())) {
      setOcupado(false);
      return;
    }
    const r = await cambiarNeuronaDeEsteAparato(destino, nombreNuevaNeurona);
    setOcupado(false);
    setCamino("");
    setElegida(null);
    setMensaje(
      r.ok
        ? destino
          ? "Este aparato ya usa esa neurona."
          : "Este aparato tiene ahora su propia neurona."
        : "No se pudo cambiar la neurona de este aparato. No se tocó nada.",
    );
    void cargar();
  }

  if (mostrarCompartida && rev) {
    return (
      <Card className="bg-background/40 backdrop-blur-sm border-[#39FF14]/20" aria-labelledby="titulo-aparato-comparte">
        <CardHeader className="pb-3">
          <CardTitle id="titulo-aparato-comparte" className="text-base">
            Este aparato comparte la neurona «{rev.nombreNeurona}» con «{rev.otrosNombres.join("», «")}»
          </CardTitle>
          <CardDescription>
            Recomendado: una neurona por aparato.
            {rev.yoSeUnioDespues
              ? " Este aparato se unió después: se propone que cree la suya y el otro conserve la neurona."
              : " Este aparato estaba primero: se propone que conserve la neurona; el otro crea la suya."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            {/* (DIR1128D) Cada campo dice qué es (antes eran tres controles sin rótulo) y en pantallas chicas cada uno
                ocupa su fila: el botón «Crear una neurona propia» se salía por los dos lados con su etiqueta. */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="min-w-0 space-y-1 text-[11px] text-muted-foreground">
                <span className="block">Nombre de la neurona nueva</span>
                <Input
                  value={nombreNuevaCompartida}
                  maxLength={60}
                  onChange={(e) => setNombreNuevaCompartida(e.target.value)}
                  aria-label="Nombre de la neurona propia"
                  placeholder={rev.nombrePropuesto || "Apellido de la neurona"}
                  className="h-9 w-full"
                />
              </label>
              <label className="min-w-0 space-y-1 text-[11px] text-muted-foreground">
                <span className="block">ID único de este aparato</span>
                <Input
                  value={idUnicoLocal}
                  maxLength={80}
                  onChange={(e) => alEscribirId(e.target.value)}
                  aria-label="ID único de este aparato"
                  placeholder="ID único del aparato"
                  className="h-9 w-full"
                />
                <EstadoIdUnico c={comprobacionId} rechazado={idRechazado} onElegir={alEscribirId} />
              </label>
            </div>
            <div className="space-y-1 text-[11px] text-muted-foreground">
              <span className="block">Color de este aparato</span>
              <SelectorColorAparato valor={colorLocal} alCambiar={setColorLocal} etiqueta="Color de este aparato" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <Button size="sm" className="h-auto min-h-9 w-full cursor-pointer flex-wrap justify-center gap-1.5 whitespace-normal py-1.5 text-center sm:w-auto" disabled={ocupado} onClick={() => void crearPropia()}>
                <Plus className="h-4 w-4 shrink-0" aria-hidden /> <span>Crear una neurona propia</span>
                {rev.yoSeUnioDespues && <Badge variant="secondary">Recomendado</Badge>}
              </Button>
              <Button size="sm" variant="outline" className="h-auto min-h-9 w-full cursor-pointer whitespace-normal py-1.5 text-center sm:w-auto" disabled={ocupado} onClick={seguirMisma}>
                Seguir en la misma neurona (fusionadas)
              </Button>
              <Button size="sm" variant="ghost" className="w-full cursor-pointer text-muted-foreground sm:w-auto" disabled={ocupado} onClick={posponerCompartida}>
                Más tarde
              </Button>
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" aria-label="Cambiando…" />}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className="bg-background/40 backdrop-blur-sm border-[#39FF14]/20"
      aria-labelledby="titulo-aparato-nuevo"
    >
      <CardHeader className="pb-3">
        <CardTitle id="titulo-aparato-nuevo" className="text-base">Este aparato es nuevo</CardTitle>
        <CardDescription>
          {modelo || sistema
            ? `Detectamos: ${[modelo, sistema].filter(Boolean).join(" · ")}. Lo recomendado es una neurona por aparato.`
            : "Lo recomendado es una neurona por aparato. Elige qué hacer con este aparato."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            size="sm"
            className="cursor-pointer gap-1.5 w-full sm:w-auto"
            disabled={ocupado}
            onClick={() => setCamino(camino === "nueva" ? "" : "nueva")}
          >
            <Plus className="h-4 w-4" aria-hidden /> Crear una neurona nueva para este aparato
            <Badge className="ml-1" variant="secondary">Recomendado</Badge>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="cursor-pointer gap-1.5 w-full sm:w-auto"
            disabled={ocupado || !otras.length}
            onClick={() => setCamino(camino === "unir" ? "" : "unir")}
          >
            <Link2 className="h-4 w-4" aria-hidden /> Unirlo a una neurona existente
          </Button>
          {ocupado && <Loader2 className="h-4 w-4 animate-spin self-center" aria-label="Cambiando…" />}
        </div>

        {camino === "nueva" && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void mover(null, nombreNueva);
            }}
          >
            <Input
              value={nombreNueva}
              maxLength={60}
              onChange={(e) => setNombreNueva(e.target.value)}
              placeholder="Nombre de la neurona nueva (editable)"
              aria-label="Nombre de la neurona nueva"
              className="h-8 max-w-xs"
            />
            <div className="flex flex-col">
              <Input
                value={idUnicoLocal}
                maxLength={80}
                onChange={(e) => alEscribirId(e.target.value)}
                placeholder="ID único del aparato"
                aria-label="ID único del aparato nuevo"
                className="h-8 max-w-[11rem]"
              />
              <EstadoIdUnico c={comprobacionId} rechazado={idRechazado} onElegir={alEscribirId} />
            </div>
            <SelectorColorAparato valor={colorLocal} alCambiar={setColorLocal} etiqueta="Color del aparato nuevo" />
            <Button type="submit" size="sm" className="cursor-pointer" disabled={ocupado || !nombreNueva.trim()}>
              Crear y usar en este aparato
            </Button>
          </form>
        )}

        {camino === "unir" && (
          <ul className="space-y-2" aria-label="Neuronas de mi cuenta">
            {otras.map((n) => (
              <li key={n.id} className="rounded-md border border-border/40 p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{n.nombre}</strong>
                    <p className="text-xs text-muted-foreground">
                      {n.aparatos.length
                        ? `Aparatos que ya la usan: ${n.aparatos.map((a) => a.nombre).join(", ")}${n.aparatos[0]?.visto ? ` · ${textoUltimaVez(n.aparatos[0].visto)}` : ""}`
                        : "Ningún aparato la usa ahora."}
                    </p>
                  </div>
                  <Button size="sm" className="cursor-pointer" disabled={ocupado} onClick={() => setElegida(elegida === n.id ? null : n.id)}>
                    Elegir esta neurona
                  </Button>
                </div>
                {elegida === n.id && (
                  <div className="mt-2 space-y-2 border-t border-border/40 pt-2">
                    {n.variosAparatos || n.aparatos.length === 1 ? (
                      <p className="text-xs text-amber-500">
                        Esa neurona ya la usa {n.aparatos.length === 1 ? "otro aparato" : `${n.aparatos.length} aparatos`}. Lo recomendado es un aparato por neurona: los dos responderán como una sola.
                      </p>
                    ) : null}
                    <Button size="sm" className="cursor-pointer" disabled={ocupado} onClick={() => void mover(n.id)}>
                      Vincular este aparato a «{n.nombre}»
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {mensaje && <p role="status" className="text-xs text-muted-foreground">{mensaje}</p>}

        <Button
          size="sm"
          variant="ghost"
          className="cursor-pointer text-muted-foreground"
          disabled={ocupado}
          onClick={() => {
            setCamino("");
            setElegida(null);
            setMensaje("Aviso pospuesto: sigue visible y puedes volver a él cuando quieras.");
          }}
        >
          Posponer
        </Button>
      </CardContent>
    </Card>
  );
}