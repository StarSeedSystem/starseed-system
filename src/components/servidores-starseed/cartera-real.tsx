"use client";

/** Tu cartera de Semillas: saldo, planes, compra libre, cambio de Granos y en qué se fue. Los precios vienen de la base. */
import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { NOMBRE_ORIGEN } from "@/lib/servidores-starseed/cartera";
import { SERVICIO_NOMBRE, cambiarGranos, comprar, contratar, misGranos, type Cartera, type Grano, type Plan } from "@/lib/servidores-starseed/cuenta";
import { enSemillas } from "@/lib/servidores-starseed/tarifas";
import { AvisoProposito, Boton, CAMPO, Campo, MensajeError, Tarjeta, useAccion } from "./piezas";

const dia = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric" });
const dinero = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const usd = (n: number) => `${dinero.format(n)} USD`;

/** Una clave por intento: si la red falla y se repite, la base reconoce la misma compra y no la duplica. */
function useClave() {
  const clave = useRef("");
  return { actual: (de: string) => { if (!clave.current.startsWith(`${de}-`)) clave.current = `${de}-${crypto.randomUUID().slice(0, 18)}`; return clave.current; }, usada: () => { clave.current = ""; } };
}

export function CarteraReal({ cartera: c }: { cartera: Cartera }) {
  const gastos = Object.entries(c.gastoMes).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Tu saldo">
          <p className="text-2xl font-bold tabular-nums text-foreground">{enSemillas(c.saldo)}</p>
          <p className="text-sm text-muted-foreground">Hoy llevas {enSemillas(c.gastoHoy)} gastadas o apartadas.</p>
          {c.lotes.length > 0 && (
            <>
              <h4 className="mt-5 text-sm font-semibold text-foreground">Se gastan en este orden</h4>
              <ol className="mt-2 max-h-72 space-y-2.5 overflow-y-auto text-sm">
                {c.lotes.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0"><span className="block text-foreground">{NOMBRE_ORIGEN[l.origen]}</span><span className="block text-xs text-muted-foreground">{l.caduca ? `Caducan el ${dia.format(new Date(l.caduca))}` : "No caducan nunca"}</span></span>
                    <span className="shrink-0 tabular-nums text-foreground">{l.restante.toLocaleString("es-MX")}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Tarjeta>
        <Tarjeta titulo="Gasto de este mes">
          {gastos.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no has gastado Semillas este mes.</p> : (
            <dl className="space-y-2.5 text-sm">
              {gastos.map(([s, n]) => <div key={s} className="flex justify-between gap-3"><dt className="text-foreground">{SERVICIO_NOMBRE[s] ?? s}</dt><dd className="shrink-0 tabular-nums text-foreground">{n.toLocaleString("es-MX", { maximumFractionDigits: 4 })}</dd></div>)}
            </dl>
          )}
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Antes de empezar se aparta lo estimado; al terminar se cobra lo medido y se devuelve lo que sobró.</p>
        </Tarjeta>
      </div>
      <AvisoProposito />
      <Planes cartera={c} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <CompraLibre cartera={c} />
        <CambioGranos />
      </div>
      <Tarjeta titulo="Compras">
        {c.compras.length === 0 ? <p className="text-sm text-muted-foreground">Sin compras todavía.</p> : (
          <ul className="space-y-2.5 text-sm">
            {c.compras.map((x, i) => (
              <li key={`${x.creada}-${i}`} className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block break-words text-foreground">{x.concepto}</span><span className="block text-xs text-muted-foreground">{dia.format(new Date(x.creada))}{x.simulada && " · Simulada, sin cobro"}</span></span>
                <span className="shrink-0 text-right tabular-nums text-foreground">{enSemillas(x.semillas)}<span className="block text-xs text-muted-foreground">{usd(x.usd)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}

function Planes({ cartera: c }: { cartera: Cartera }) {
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const elegir = async (p: Plan | null) => {
    const si = await confirmar(p
      ? { title: `Plan ${p.nombre}`, description: `${enSemillas(p.semillasMes)} al mes por ${usd(p.usd)}.${c.prueba ? " Es una compra simulada: no se cobra nada." : ""}`, confirmText: "Contratar" }
      : { title: "Dejar el plan", description: "Conservas las Semillas que ya recibiste hasta que caduquen. No se renueva.", confirmText: "Dejar el plan", destructive: true });
    if (si) await hacer(() => contratar(p?.id ?? null));
  };
  return (
    <Tarjeta titulo="Planes mensuales">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {c.planes.map((p) => {
          const mio = p.id === c.plan;
          return (
            <li key={p.id} className={`flex min-w-0 flex-col gap-3 rounded-xl border p-4 ${mio ? "border-primary/60 bg-primary/10" : "border-border/60"}`}>
              <div className="flex-1"><p className="font-semibold text-foreground">{p.nombre}</p><p className="mt-1 text-lg font-bold tabular-nums text-foreground">{enSemillas(p.semillasMes)}</p><p className="text-sm tabular-nums text-muted-foreground">{usd(p.usd)} al mes</p></div>
              {mio ? <Boton disabled={ocupado} onClick={() => void elegir(null)}>Dejar el plan</Boton> : <Boton tono="principal" disabled={ocupado} onClick={() => void elegir(p)}>{c.plan ? "Cambiar a este" : "Contratar"}</Boton>}
            </li>
          );
        })}
      </ul>
      <div className="mt-3"><MensajeError>{error}</MensajeError></div>
      <p className="mt-3 text-sm text-muted-foreground">Los precios pueden cambiar con el tiempo; siempre ves el de hoy antes de contratar.</p>
    </Tarjeta>
  );
}

function CompraLibre({ cartera: c }: { cartera: Cartera }) {
  const [texto, setTexto] = useState("500");
  const [hecho, setHecho] = useState("");
  const clave = useClave();
  const { ocupado, error, hacer } = useAccion();
  const confirmar = useConfirm();
  const n = Number(texto);
  const vale = Number.isInteger(n) && n >= 1 && n <= 100_000;
  const pagar = async () => {
    setHecho("");
    if (!(await confirmar({ title: `Comprar ${enSemillas(n)}`, description: `${usd(n * c.precioSemilla)}.${c.prueba ? " Es una compra simulada: no se cobra nada." : ""}`, confirmText: "Comprar" }))) return;
    if (await hacer(() => comprar(n, clave.actual(`c${n}`)))) { clave.usada(); setHecho(`Se añadieron ${enSemillas(n)}.`); }
  };
  return (
    <Tarjeta titulo="Comprar la cantidad que quieras">
      <div className="space-y-4">
        <Campo id="ss-compra" etiqueta="Semillas" ayuda={`Cada Semilla cuesta hoy ${usd(c.precioSemilla)}. Las compradas no caducan.`}>
          <input id="ss-compra" type="number" inputMode="numeric" min={1} max={100000} step={1} value={texto} onChange={(e) => setTexto(e.target.value)} className={CAMPO} />
        </Campo>
        <p aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">{vale ? `Total: ${usd(n * c.precioSemilla)}` : "Escribe una cantidad entera entre 1 y 100,000."}</p>
        <Boton tono="principal" disabled={!vale || ocupado} onClick={() => void pagar()}>Comprar Semillas</Boton>
        <MensajeError>{error}</MensajeError>
        {hecho && <p role="status" className="text-sm text-emerald-200">{hecho}</p>}
      </div>
    </Tarjeta>
  );
}

function CambioGranos() {
  const [granos, setGranos] = useState<Grano[] | null>(null);
  const [aviso, setAviso] = useState("");
  const [cual, setCual] = useState("");
  const [gramos, setGramos] = useState("");
  const [hecho, setHecho] = useState("");
  const clave = useClave();
  const { ocupado, error, hacer } = useAccion();
  const leer = async () => {
    try {
      const r = await misGranos();
      setGranos(r.disponible ? r.granos : []);
      setAviso(r.disponible ? "" : "El cambio de Granos todavía no está disponible.");
    } catch (e) { setGranos([]); setAviso(e instanceof Error ? e.message : ""); }
  };
  useEffect(() => { void leer(); }, []);
  const g = granos?.find((x) => x.id === cual) ?? granos?.find((x) => x.gramos > 0);
  const n = Number(gramos);
  const vale = !!g && n > 0 && n <= g.gramos;
  const cambiar = async () => {
    if (!g) return;
    setHecho("");
    let dio = 0;
    if (await hacer(async () => { dio = await cambiarGranos(g.id, n, clave.actual(`g${n}`)); })) { clave.usada(); setGramos(""); setHecho(`Recibiste ${enSemillas(dio)}.`); void leer(); }
  };
  return (
    <Tarjeta titulo="Cambiar Granos del Café">
      {granos === null ? <p className="text-sm text-muted-foreground">Leyendo tus Granos…</p> : !g ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{aviso || "Todavía no tienes Granos. Cuando los ganes en StarSeed Café podrás cambiarlos aquí por Semillas."}</p>
      ) : (
        <div className="space-y-4">
          <Campo id="ss-grano" etiqueta="Grano">
            <select id="ss-grano" value={g.id} onChange={(e) => setCual(e.target.value)} className={CAMPO}>{granos.map((x) => <option key={x.id} value={x.id}>{x.nombre} · tienes {x.gramos.toLocaleString("es-MX")} g</option>)}</select>
          </Campo>
          <Campo id="ss-gramos" etiqueta="Gramos" ayuda={`100 g de ${g.nombre} valen hoy ${enSemillas(g.por100g)}.`}>
            <input id="ss-gramos" type="number" inputMode="decimal" min={0} max={g.gramos} value={gramos} onChange={(e) => setGramos(e.target.value)} className={CAMPO} />
          </Campo>
          <Boton tono="principal" disabled={!vale || ocupado} onClick={() => void cambiar()}>{vale ? `Cambiar por unas ${enSemillas(Math.floor(n * g.por100g) / 100)}` : "Cambiar por Semillas"}</Boton>
          <MensajeError>{error}</MensajeError>
        </div>
      )}
      {hecho && <p role="status" className="mt-3 text-sm text-emerald-200">{hecho}</p>}
    </Tarjeta>
  );
}
