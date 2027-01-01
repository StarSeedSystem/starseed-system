"use client";

/** INT1222-AB · Datos móviles: si se están usando, cuánto se lleva gastado hora a hora y hasta dónde se comparten.
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §1. */
import { useEffect, useRef, useState } from "react";
import { gratuitoActivo, GRATUITO_APAGADO } from "@/lib/malla/internet-gratuito/ajustes";
import { barras, gastado, registroVacio, textoDatos, type Barra, type Cuenta, type Periodo, type Vista } from "@/lib/malla/internet-gratuito/datos-moviles";
import type { PermisoLimitada } from "@/lib/malla/internet-gratuito/limites-antena";
import { cambiarGratuito, type EstadoServicioPuerta } from "@/lib/malla/puerta/servicio";
import { marcarPermisoEnMarcha } from "@/lib/nativa/permisos-cadena";
import { puenteNativo } from "@/lib/nativa/puente";

const VISTAS: [Vista, string][] = [["hoy", "Hoy"], ["semana", "7 días"], ["mes", "30 días"]];
const CUENTA: Record<Cuenta, string> = { compartido: "lo que comparto", starseed: "todo StarSeed OS", aparato: "todo el teléfono" };
// Colores comprobados para daltonismo sobre el fondo de la tarjeta. El gris es contexto.
const PARTES: { id: Cuenta; nombre: string; color: string }[] = [
  { id: "compartido", nombre: "Compartido", color: "#10B981" },
  { id: "starseed", nombre: "Tu uso de StarSeed OS", color: "#338ced" },
  { id: "aparato", nombre: "Resto del teléfono", color: "#8a8f98" },
];
const MB = 1024 ** 2;

const CAMPO = "rounded-lg border border-white/15 bg-black/20 px-2 py-1 text-[11px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300";
const BOTON = "rounded-xl border px-3 py-2 text-[11px] font-medium text-white transition-colors duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";
const GRIS = "border-white/15 bg-white/[0.04] hover:bg-white/10";
const VERDE = "border-emerald-400/40 bg-emerald-500/20 enabled:hover:bg-emerald-500/30";

const total = (b: Barra): number => b.compartido + b.starseed + b.aparato;

function nombreBarra(b: Barra, vista: Vista): string {
  if (vista !== "hoy") return new Date(b.desde).toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });
  const h = new Date(b.desde).getHours();
  return `De ${h}:00 a ${h + 2}:00`;
}

/** Lo que va debajo de la barra: pocas marcas, para que se lean. */
function marcaBarra(b: Barra, vista: Vista, i: number): string {
  const d = new Date(b.desde);
  if (vista === "hoy") return i % 3 === 0 ? `${d.getHours()} h` : "";
  if (vista === "semana") return d.toLocaleDateString("es", { weekday: "short" });
  return i % 7 === 3 ? d.toLocaleDateString("es", { day: "numeric", month: "short" }) : "";
}

/** El siguiente número redondo por encima, en MB: es lo que dice la línea de arriba. */
function techo(bytes: number): number {
  const mb = Math.max(bytes / MB, 1);
  const diez = 10 ** Math.floor(Math.log10(mb));
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((n) => n * diez >= mb) ?? 10) * diez * MB;
}

function LineaDelTiempo({ datos, vista, partes }: { datos: Barra[]; vista: Vista; partes: typeof PARTES }) {
  const [elegida, setElegida] = useState<number | null>(null);
  const alto = techo(Math.max(...datos.map(total)));
  const suma = datos.reduce((a, b) => ({ ...a, compartido: a.compartido + b.compartido, starseed: a.starseed + b.starseed, aparato: a.aparato + b.aparato }), { ...datos[0], compartido: 0, starseed: 0, aparato: 0 });
  const mirada = elegida === null ? suma : datos[elegida];
  if (total(suma) === 0) return <p className="text-[11px] text-white/75">Nada gastado {vista === "hoy" ? "hoy" : `en ${datos.length} días`}.</p>;
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] text-white/75">
        <span className="text-[15px] font-semibold text-white">{textoDatos(total(mirada))}</span> {elegida === null ? (vista === "hoy" ? "hoy" : `en ${datos.length} días`) : nombreBarra(mirada, vista)}
      </p>
      {partes.length > 1 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/75">
          {partes.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
              {p.nombre} {textoDatos(mirada[p.id])}
            </li>
          ))}
        </ul>
      )}
      <div className="relative pt-3" onPointerLeave={() => setElegida(null)}>
        <span aria-hidden="true" className="absolute right-0 top-0 text-[10px] leading-3 text-white/55">{textoDatos(alto)}</span>
        <div className="flex h-24 items-stretch border-b border-t border-b-white/25 border-t-white/10">
          {datos.map((b, i) => (
            <button
              key={b.desde}
              type="button"
              aria-label={`${nombreBarra(b, vista)}: ${textoDatos(total(b))}`}
              onPointerEnter={() => setElegida(i)}
              onFocus={() => setElegida(i)}
              onBlur={() => setElegida(null)}
              className={`flex min-w-0 flex-1 cursor-pointer flex-col-reverse items-center gap-[2px] px-px transition-colors duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-emerald-300 ${elegida === i ? "bg-white/10" : ""}`}
            >
              {partes.filter((p) => b[p.id] > 0).map((p, n, todas) => (
                <span key={p.id} className={`w-full max-w-5 shrink-0 ${n === todas.length - 1 ? "rounded-t" : ""}`} style={{ height: `max(2px, calc(${(b[p.id] / alto) * 100}% - 2px))`, background: p.color }} />
              ))}
            </button>
          ))}
        </div>
        <div aria-hidden="true" className="mt-1 flex h-3 text-[10px] leading-3 text-white/55">
          {datos.map((b, i) => <span key={b.desde} className="flex min-w-0 flex-1 flex-nowrap justify-center whitespace-nowrap">{marcaBarra(b, vista, i)}</span>)}
        </div>
      </div>
      <details className="text-[11px] text-white/75">
        <summary className="cursor-pointer">Ver los números</summary>
        <div className="mt-1.5 overflow-x-auto">
          <table className="w-full text-right tabular-nums">
            <thead><tr className="text-white/55"><th scope="col" className="text-left font-normal">Cuándo</th>{partes.map((p) => <th key={p.id} scope="col" className="pl-2 font-normal">{p.nombre}</th>)}</tr></thead>
            <tbody>
              {datos.filter((b) => total(b) > 0).map((b) => (
                <tr key={b.desde}><th scope="row" className="text-left font-normal">{nombreBarra(b, vista)}</th>{partes.map((p) => <td key={p.id} className="pl-2">{textoDatos(b[p.id])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Limite({ permiso, cuentas, llevas }: { permiso: PermisoLimitada | null; cuentas: Cuenta[]; llevas: number }) {
  const [abierto, setAbierto] = useState(false);
  const guardar = (limitada: PermisoLimitada | null) => {
    cambiarGratuito((x) => ({ ...x, limitada }));
    setAbierto(false);
  };
  const lleno = permiso !== null && llevas >= permiso.mb * MB;
  const periodo = permiso?.cada === "mes" ? "este mes" : "hoy";
  return (
    <div className="space-y-2">
      {permiso ? (
        <>
          <p className="text-[11px] text-white/85">
            Llevas {textoDatos(llevas)} de {textoDatos(permiso.mb * MB)} {periodo}, contando {CUENTA[permiso.cuenta]}. {lleno ? "Ya no se comparten." : permiso.alLlegar === "apagar" ? "Al llegar se apaga el internet gratuito." : "Al llegar se deja de compartir."}
          </p>
          <div role="progressbar" aria-label="Gastado de tu límite" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((llevas / (permiso.mb * MB)) * 100))} className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${lleno ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, (llevas / (permiso.mb * MB)) * 100)}%` }} />
          </div>
        </>
      ) : (
        <p className="text-[11px] text-white/85">Los datos con límite no se comparten. Solo se comparten si escribes tú hasta cuánto.</p>
      )}
      {!abierto && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAbierto(true)} className={`${BOTON} ${GRIS}`}>{permiso ? "Cambiar el límite" : "Compartir hasta un límite"}</button>
          {permiso && <button type="button" onClick={() => guardar(null)} className={`${BOTON} ${GRIS}`}>No compartirlos</button>}
        </div>
      )}
      {abierto && (
        <form
          aria-label="Límite de datos"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            guardar({
              mb: Number(f.get("mb")),
              kbps: Number(f.get("kbps")),
              cada: f.get("cada") as Periodo,
              cuenta: f.get("cuenta") as Cuenta,
              alLlegar: f.get("alLlegar") as PermisoLimitada["alLlegar"],
            });
          }}
          className="space-y-2 rounded-lg bg-black/15 p-2.5 text-[11px] text-white/80"
        >
          <label className="flex items-center justify-between gap-2">Hasta
            <span className="flex items-center gap-1.5">
              <input name="mb" type="number" min={1} max={1_000_000} required inputMode="numeric" defaultValue={permiso?.mb} aria-label="Megas hasta los que se comparte" className={`${CAMPO} w-20 text-right`} /> MB
              <select name="cada" defaultValue={permiso?.cada ?? "dia"} aria-label="Cada cuánto empieza de cero" className={`${CAMPO} cursor-pointer`}>
                <option value="dia">al día</option>
                <option value="mes">al mes</option>
              </select>
            </span>
          </label>
          <label className="flex items-center justify-between gap-2">Contando
            <select name="cuenta" defaultValue={permiso?.cuenta ?? "compartido"} className={`${CAMPO} cursor-pointer`}>
              {cuentas.map((c) => <option key={c} value={c}>{CUENTA[c]}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">Al llegar
            <select name="alLlegar" defaultValue={permiso?.alLlegar ?? "parar"} className={`${CAMPO} cursor-pointer`}>
              <option value="parar">dejar de compartir</option>
              <option value="apagar">apagar el internet gratuito</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">Velocidad que ofreces
            <span className="flex items-center gap-1.5"><input name="kbps" type="number" min={1} max={1_000_000} required inputMode="numeric" defaultValue={permiso?.kbps} aria-label="Velocidad que ofreces, en kb/s" className={`${CAMPO} w-20 text-right`} /> kb/s</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={`${BOTON} ${VERDE}`}>{permiso ? "Guardar" : "Compartir hasta ahí"}</button>
            <button type="button" onClick={() => setAbierto(false)} className={`${BOTON} ${GRIS}`}>Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}

export function DatosMoviles({ estado: s }: { estado: EstadoServicioPuerta }) {
  const caja = useRef<HTMLElement>(null);
  const [vista, setVista] = useState<Vista>("hoy");
  const [sinPantalla, setSinPantalla] = useState(false);
  const g = s.gratuito ?? GRATUITO_APAGADO;
  const encendido = gratuitoActivo(g);
  const moviles = s.moviles;
  const visible = s.nativo && (moviles !== null || encendido);
  useEffect(() => {
    if (visible && window.location.hash === "#datos-moviles") caja.current?.scrollIntoView?.({ block: "center" });
  }, [visible]);
  if (!visible) return null;

  const registro = s.datosLimitados ?? registroVacio();
  const ahora = Date.now();
  const motivo = s.gratuitoVivo?.oferta.motivo;
  const enTope = encendido && (motivo === "tope-dia" || motivo === "tope-mes");
  const uso = !moviles ? null
    : moviles.movil
      ? enTope ? "Los estás usando ahora. Llegaste a tu límite: ya no se comparten."
        : encendido && motivo === "limitada-con-permiso" ? "Los estás usando ahora y se comparten hasta tu límite."
          : "Los estás usando ahora. El internet gratuito no los comparte."
      : moviles.encendidos ? "Están encendidos. Si el Wi‑Fi falla, el teléfono los gasta."
        : moviles.encendidos === false ? "Están apagados." : "Ahora no se usan.";
  const abrirInterruptor = async () => {
    // La persona sigue en la pantalla de Android cuando esto ya ha contestado: la marca caduca sola.
    marcarPermisoEnMarcha(Date.now());
    const { ok } = await puenteNativo().llamar("permisos_sistema_abrir", { id: "datos-moviles" });
    if (!ok) marcarPermisoEnMarcha(null);
    setSinPantalla(!ok);
  };

  return (
    <section ref={caja} id="datos-moviles" aria-label={moviles ? "Datos móviles" : "Datos con límite"} className="space-y-2.5 border-t border-white/10 pt-2.5">
      <h4 className="text-[12px] font-semibold text-white">{moviles ? "Datos móviles" : "Datos con límite"}</h4>
      {uso && <p role="status" className="text-[11px] text-white/85">{uso}</p>}
      {moviles && moviles.encendidos !== false && (
        <div className="space-y-1.5">
          <button type="button" onClick={() => void abrirInterruptor()} className={`${BOTON} ${moviles.movil ? "border-amber-300/40 bg-amber-400/15 hover:bg-amber-400/25" : GRIS}`}>Apagar datos móviles</button>
          <p className="text-[11px] text-white/65">{sinPantalla ? "No se pudo abrir. Baja la barra de avisos de Android y toca «Datos móviles»." : "Se abre el interruptor de Android: ninguna app puede apagarlos por ti."}</p>
        </div>
      )}
      <div role="group" aria-label="Tiempo que se ve" className="flex gap-1">
        {VISTAS.map(([v, nombre]) => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)} className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] transition-colors duration-200 ${vista === v ? "bg-white/15 text-white" : "text-white/65 hover:bg-white/10"}`}>{nombre}</button>
        ))}
      </div>
      <LineaDelTiempo key={vista} datos={barras(registro, vista, ahora)} vista={vista} partes={moviles ? PARTES : PARTES.slice(0, 1)} />
      {!moviles && <p className="text-[11px] text-white/65">Aquí se cuenta lo que compartes por una conexión con límite.</p>}
      {encendido && <Limite permiso={g.limitada} cuentas={moviles ? ["compartido", "starseed", "aparato"] : ["compartido"]} llevas={g.limitada ? gastado(registro, g.limitada.cuenta, g.limitada.cada, ahora) : 0} />}
      {encendido && moviles && (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] text-white/85">
          <input type="checkbox" checked={g.avisarMoviles} onChange={(e) => { const avisarMoviles = e.target.checked; cambiarGratuito((x) => ({ ...x, avisarMoviles })); }} className="mt-0.5 h-4 w-4 cursor-pointer accent-emerald-400" />
          Avisarme una vez al día si se están usando
        </label>
      )}
      {moviles && <p className="text-[11px] text-white/65">Android puede cortarlos solo al llegar a una cantidad: en sus ajustes, busca «Límite de datos».</p>}
    </section>
  );
}
