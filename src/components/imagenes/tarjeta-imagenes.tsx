"use client";

/**
 * Imágenes locales de Astraura · TARJETA DE OPCIONES (IMG1011C-parte 1). Contrato: architecture/astraura-imagenes.md §6.
 *
 * Muestra TODAS las opciones de una generación en una rejilla que no se solapa en pantallas pequeñas
 * (grid responsivo, nunca capas absolutas), y en cada opción deja visibles el modelo, dónde se hará
 * (tu aparato, tu PC, la malla, la web…), su licencia y la atribución de su repositorio. Acciones
 * por opción: elegir, variar (más semillas del mismo modelo), editar en la Protomolécula, ampliar,
 * usar como referencia para 3D (el diálogo real del taller 3D, `Generar3D`), guardar en la
 * Biblioteca y borrador de publicación. Se incrusta igual en el chat de Astraura, en la respuesta
 * de un agente o en la de un bot: si quien la monta ya tiene las opciones (el plan ya salió), las
 * recibe por props; si no, las planifica al montar. Los callbacks son opcionales: la acción que nadie
 * recoge la hace la propia tarjeta (`useTarjetaImagenes`), así que no hay botones sin efecto. Un error
 * o una generación en marcha nunca quitan la rejilla. Con `prefers-reduced-motion` no anima (transiciones ausentes).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { type CapaImg, type PeticionImagen } from "@/lib/imagenes/plan";
import type { UsoLicencia } from "@/lib/avatares/adn/adn";
import { LICENCIA_WEB_GRATIS, useTarjetaImagenes, type OpcionTarjeta } from "@/lib/imagenes/adaptadores/use-tarjeta-imagenes";
import { Generar3D } from "@/components/avatares/generar-3d";

export type { OpcionTarjeta };

type Accion = (o: OpcionTarjeta) => void;

export interface TarjetaImagenesProps {
  /** Lo que se pide (con su `prompt`); lo que falte lo completa la petición por defecto. */
  peticion?: Partial<PeticionImagen> & { prompt?: string };
  opciones?: readonly OpcionTarjeta[];
  onElegir?: Accion;
  onVariar?: Accion;
  onEditar?: Accion;
  onGuardar?: Accion;
  onReferencia3D?: Accion;
  onBorrador?: Accion;
}

const ETIQUETA_CAPA: Record<CapaImg, string> = {
  dispositivo: "Tu aparato",
  navegador: "Tu PC (la pestaña)",
  neurona: "Otra neurona tuya",
  malla: "La malla",
  espacio: "La web (Space gratuito de Hugging Face)",
  "web-gratis": "La web (gratis)",
  externo: "La web (servicio de pago)",
};

const ETIQUETA_USO: Record<UsoLicencia, string> = {
  libre: "uso libre",
  atribucion: "con atribución obligatoria",
  condicionado: "condicionado",
  "no-comercial": "no comercial",
  "restringido-region": "restringido en algunas regiones",
};

const tituloDe = (o: OpcionTarjeta): string =>
  o.modelo?.nombre ?? (o.capa === "web-gratis" ? "Web gratis (Pollinations)" : o.procedencia ?? "Modelo a decidir");

const dondeDe = (o: OpcionTarjeta): string =>
  o.procedencia && o.capa !== "web-gratis" ? `Servicio: ${o.procedencia}` : ETIQUETA_CAPA[o.capa];

const licenciaDe = (o: OpcionTarjeta): string => {
  if (o.modelo) return `${o.modelo.licencia} · ${ETIQUETA_USO[o.modelo.uso]}`;
  if (o.capa === "web-gratis") return LICENCIA_WEB_GRATIS;
  return o.procedencia ? "la de ese servicio" : "por decidir";
};

const BOTON = "min-h-8 cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";
const ENLACE = "cursor-pointer underline underline-offset-2";

interface AccionesFicha { onElegir: Accion; onVariar: Accion; onEditar: Accion; onAmpliar: Accion; on3D: Accion; onGuardar: Accion; onBorrador: Accion }

/** Ficha de UNA opción dentro de la rejilla: miniatura, procedencia, licencia y atribución visibles. */
function FichaOpcion({ o, n, total, ocupada, acciones: a }: { o: OpcionTarjeta; n: number; total: number; ocupada: boolean; acciones: AccionesFicha }) {
  const titulo = tituloDe(o);
  return (
    <article aria-label={`Opción ${n} de ${total}: ${titulo}${o.elegida ? " (elegida)" : ""}`} className={`min-w-0 rounded-xl border p-3 ${o.elegida ? "border-primary ring-2 ring-primary/30" : "border-border"}`}>
      <div className="flex items-start gap-3">
        {o.url ? (
          <img src={o.url} alt={o.prompt ? `Opción ${n}: ${o.prompt}` : `Imagen de la opción ${n}, hecha con ${titulo}`} className="h-16 w-16 flex-none rounded-lg object-cover" />
        ) : (
          <div aria-hidden="true" className="flex h-16 w-16 flex-none items-center justify-center rounded-lg bg-muted font-mono text-sm text-muted-foreground">{titulo.slice(0, 2).toUpperCase()}</div>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-semibold">{titulo}</h4>
          <p className="text-xs text-muted-foreground">{dondeDe(o)}</p>
          <p className="break-words text-xs text-muted-foreground">Licencia: {licenciaDe(o)}</p>
          {o.modelo && (
            <p className="truncate text-xs text-muted-foreground">
              <a className={ENLACE} href={`https://huggingface.co/${o.modelo.hf}`} target="_blank" rel="noreferrer">Repositorio · {o.modelo.hf}</a>
            </p>
          )}
          {o.url && (
            <p className="text-xs text-muted-foreground">
              <a className={ENLACE} href={o.url} target="_blank" rel="noreferrer" aria-label={`Ver el archivo de la opción ${n}`}>Ver el archivo</a>
            </p>
          )}
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={o.motivo}>{o.motivo}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" disabled={ocupada} onClick={() => a.onElegir(o)} className={`${BOTON} border-primary bg-primary text-primary-foreground hover:bg-primary/90`} aria-label={`Elegir la opción ${n} (${titulo})`}>Elegir</button>
        <button type="button" disabled={ocupada} onClick={() => a.onVariar(o)} className={BOTON} aria-label={`Variar la opción ${n}: más semillas con ${titulo}`}>Variar</button>
        <button type="button" onClick={() => a.onEditar(o)} className={BOTON} aria-label={`Editar la opción ${n} en la Protomolécula`}>Editar</button>
        <button type="button" onClick={() => a.onAmpliar(o)} disabled={!o.url} className={BOTON} aria-label={`Ampliar la opción ${n}`}>Ampliar</button>
        <button type="button" onClick={() => a.on3D(o)} className={BOTON} aria-label={`Llevar la opción ${n} al taller 3D`}>3D</button>
        <button type="button" onClick={() => a.onGuardar(o)} className={BOTON} aria-label={`Guardar la opción ${n} en la Biblioteca`}>Guardar</button>
        <button type="button" onClick={() => a.onBorrador(o)} className={BOTON} aria-label={`Pasar la opción ${n} a borrador de publicación`}>Borrador</button>
      </div>
    </article>
  );
}

/** Diálogo de ampliación: en un portal (un padre con desenfoque o transform encerraría el `fixed`), con Escape y foco dentro. */
function Ampliacion({ opcion: o, cerrar }: { opcion: OpcionTarjeta; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    caja.current?.querySelector("button")?.focus();
    return () => previo?.focus?.();
  }, []);
  const alTeclear = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); cerrar(); return; }
    if (e.key !== "Tab") return;
    const f = caja.current?.querySelectorAll<HTMLElement>("button, a[href]");
    if (!f?.length) return;
    const fin = e.shiftKey ? f[0] : f[f.length - 1];
    if (document.activeElement === fin) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
  };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onKeyDown={alTeclear} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div ref={caja} role="dialog" aria-modal="true" aria-label={`Imagen ampliada: ${tituloDe(o)}`} className="max-h-[90dvh] w-full max-w-3xl overflow-auto rounded-xl border bg-card p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-semibold">{tituloDe(o)} · {dondeDe(o)}</p>
          <button type="button" onClick={cerrar} className={BOTON} aria-label="Cerrar la ampliación">Cerrar</button>
        </div>
        <img src={o.url} alt={o.prompt || `Imagen ampliada, hecha con ${tituloDe(o)}`} className="mt-3 max-h-[70dvh] w-full rounded-lg object-contain" />
        <p className="mt-2 break-words text-xs text-muted-foreground">
          Licencia: {licenciaDe(o)}
          {o.modelo && <> · <a className={ENLACE} href={`https://huggingface.co/${o.modelo.hf}`} target="_blank" rel="noreferrer">Atribución · {o.modelo.hf}</a></>}
        </p>
      </div>
    </div>,
    document.body,
  );
}

/**
 * La tarjeta incrustable: con `opciones` (chat, agente o bot ya planificó) o con `peticion` (planifica aquí).
 * Las acciones sin callback las hace la tarjeta.
 */
export function TarjetaImagenes(props: TarjetaImagenesProps) {
  const recibidas = props.opciones?.length ? props.opciones : undefined;
  const t = useTarjetaImagenes(recibidas);
  const { generarOpciones } = t;
  const [ampliada, setAmpliada] = useState<OpcionTarjeta | null>(null);
  const clave = !recibidas && props.peticion ? JSON.stringify(props.peticion) : "";
  useEffect(() => {
    if (clave) void generarOpciones(JSON.parse(clave) as NonNullable<TarjetaImagenesProps["peticion"]>);
  }, [clave, generarOpciones]);

  const acciones: AccionesFicha = {
    onElegir: props.onElegir ?? ((o) => { if (o.url) t.marcarElegida(o); else void t.elegirOpcion(o); }),
    onVariar: props.onVariar ?? ((o) => void t.variarOpcion(o)),
    onEditar: props.onEditar ?? ((o) => void t.abrirEnProtomolecula.abrirProtomoleculaEditor(o)),
    onAmpliar: (o) => { if (t.ampliar(o)) setAmpliada(o); },
    on3D: props.onReferencia3D ?? ((o) => void t.usarComoReferencia3D(o)),
    onGuardar: props.onGuardar ?? ((o) => void t.guardarEnBiblioteca(o)),
    onBorrador: props.onBorrador ?? ((o) => void t.borradorPublicacion(o)),
  };
  const hay = t.opciones.length > 0;
  return (
    <section aria-label={hay ? "Opciones de imagen" : "Imágenes de Astraura"} aria-busy={t.cargando} className="w-full min-w-0 space-y-3">
      <div role="status" className="text-xs text-muted-foreground empty:hidden">
        {t.cargando ? (hay ? "Generando la imagen… puede tardar un poco." : "Calculando las opciones de imagen…") : t.aviso}
      </div>
      {t.error && <p role="alert" className="text-sm text-destructive">{t.error}</p>}
      {!hay && !t.cargando && !t.error && (
        <p className="p-3 text-sm text-muted-foreground">Aún no hay opciones: danos la petición de imagen y Astraura reparte por capas.</p>
      )}
      {hay && (
        // Columnas según el ancho de la PROPIA tarjeta: en un mensaje de chat estrecho cae a una sola.
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3">
          {t.opciones.map((o, i) => (
            <FichaOpcion key={`${i}-${o.semilla}`} o={o} n={i + 1} total={t.opciones.length} ocupada={t.cargando} acciones={acciones} />
          ))}
        </div>
      )}
      {t.descartes.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Por qué no salen otros modelos ({t.descartes.length})</summary>
          <ul className="mt-1 list-disc pl-4">{t.descartes.map((d) => <li key={d} className="break-words">{d}</li>)}</ul>
        </details>
      )}
      {hay && (
        <div className="border-t pt-2">
          <Generar3D destino="avatar" etiqueta="Usar como referencia para 3D" imagenInicial={t.referencia3D ?? undefined} />
        </div>
      )}
      {ampliada?.url && <Ampliacion opcion={ampliada} cerrar={() => setAmpliada(null)} />}
    </section>
  );
}

/** Formas de uso: chat de Astraura, respuesta de agente y respuesta de bot montan la misma tarjeta. */
export default TarjetaImagenes;
