// src/app/(app)/network/politics/ejemplo-grabacion.tsx
"use client";

// Panel de grabación de Política (EJM1207F): solo se monta en localhost.
// Muestra las propuestas de ejemplo en cada estado, la decisión con sus tres
// puertas, la delegación líquida, la reunión con acta/contador y el
// presupuesto editable entre dos perfiles. No escribe en la base de datos.

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Clapperboard, Gavel, Users, Wallet, Waypoints, CheckCircle2, XCircle, Clock3 } from "lucide-react";
import {
  CENSO_EJEMPLO,
  delegacionesEjemplo,
  evaluarAgua,
  propuestasEstudio,
  recalcularPresupuesto,
  reunionEjemplo,
  presupuestoEjemplo,
  contadorReunionEjemplo,
  editoresPresupuestoEjemplo,
} from "@/lib/ejemplos/estudio/politica";
import type { PresupuestoComun } from "@/lib/ejemplos/estudio/tipos";
import type { Proposal } from "@/lib/governance/types";

export const ETIQUETA_ESTADO: Record<string, string> = {
  open: "En votación",
  passed: "Aprobada",
  executed: "Ejecutada",
  rejected: "Rechazada",
  expired: "Expirada (sin quórum)",
  failed: "Falló al ejecutar",
};

function esLocalhost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h.endsWith(".local");
}

export function OrganizacionGrabacion() {
  const [visible, setVisible] = useState(() => esLocalhost());
  if (!visible) return null;
  if (typeof window !== "undefined" && !esLocalhost()) return null;
  return <PanelGrabacion alOcultar={() => setVisible(false)} />;
}

function PanelGrabacion({ alOcultar }: { alOcultar: () => void }) {
  const [filtro, setFiltro] = useState<string>("todas");
  const [vencida, setVencida] = useState(false);
  const [presupuesto, setPresupuesto] = useState<PresupuestoComun>(presupuestoEjemplo);
  const evaluacion = useMemo(() => evaluarAgua(vencida), [vencida]);

  const visibles = propuestasEstudio.filter((p) => filtro === "todas" || p.status === filtro);
  const estados = ["todas", "open", "passed", "executed", "rejected", "expired", "failed"];

  const puertaTiempo = vencida;
  const puertaParticipacion = evaluacion.recuento.participants >= evaluacion.propuesta.params.minParticipants;
  const puertaUmbral = evaluacion.recuento.leaderShare >= evaluacion.propuesta.params.threshold;

  function editarLinea(id: string, campo: "ingresos" | "gastos", valor: string) {
    const n = Number(valor.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return;
    const lineas = presupuesto.lineas.map((l) => (l.id === id ? { ...l, [campo]: n } : l));
    setPresupuesto(recalcularPresupuesto(lineas));
  }

  return (
    <Card className="liquid-glass-panel border-amber-400/30" data-testid="panel-grabacion-politica">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-headline text-lg">
              <Clapperboard className="h-5 w-5 text-amber-300" aria-hidden="true" />
              Escena de grabación · Política (ejemplo)
            </CardTitle>
            <CardDescription>
              Datos ficticios de la comunidad de estudio en localhost, con fuentes reales cuando el dato es del
              mundo. Nada de esto se guarda en la red: sirve para grabar el flujo completo.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={alOcultar}>
            Ocultar escena
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* ── Propuestas del mapa y en cada estado ── */}
        <section aria-label="Propuestas de ejemplo por estado">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="mr-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Propuestas del mapa y sus estados ({visibles.length})
            </h3>
            {estados.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setFiltro(e)}
                aria-pressed={filtro === e}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                  filtro === e
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-white/10 text-muted-foreground hover:text-foreground",
                )}
              >
                {e === "todas" ? "Todas" : (ETIQUETA_ESTADO[e] ?? e)}
              </button>
            ))}
          </div>
          <ul className="mt-3 space-y-2">
            {visibles.map((p: Proposal) => (
              <li key={p.id} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{p.title}</span>
                  <Badge variant="outline" className="text-[11px]">
                    {ETIQUETA_ESTADO[p.status] ?? p.status}
                  </Badge>
                  {p.kind === "map_zone" && (
                    <Badge variant="outline" className="border-cyan-400/40 text-cyan-200">
                      En el mapa
                    </Badge>
                  )}
                </div>
                {p.description && <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {p.options.length > 0
                    ? `${p.options.length} opciones · umbral ${p.params.threshold} % · mín. ${p.params.minParticipants} participantes`
                    : "Propuesta territorial en el mapa"}
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* ── Decisión con las tres puertas (tiempo, participación, umbral) ── */}
        <section aria-label="Decisión democrática de ejemplo" className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Gavel className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            Una decisión solo se ejecuta si cumple las tres puertas
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Propuesta de agua de lluvia: censo {CENSO_EJEMPLO} personas, {evaluacion.recuento.participants} votos
            directos, líder <strong>{evaluacion.recuento.leader}</strong> con {evaluacion.recuento.leaderShare} %
            (umbral {evaluacion.propuesta.params.threshold} %). María Silva delega en Ana García: el peso efectivo
            de Ana es 2 sin doble conteo.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Puerta titulo="1 · Tiempo" cumplida={puertaTiempo} detalle={vencida ? "Plazo vencido" : "Plazo aún abierto"} />
            <Puerta
              titulo="2 · Participación"
              cumplida={puertaParticipacion}
              detalle={`${evaluacion.recuento.participants} de mín. ${evaluacion.propuesta.params.minParticipants}`}
            />
            <Puerta titulo="3 · Umbral" cumplida={puertaUmbral} detalle={`${evaluacion.recuento.leaderShare} % / ${evaluacion.propuesta.params.threshold} %`} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="cursor-pointer"
              onClick={() => setVencida((v) => !v)}
            >
              <Clock3 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {vencida ? "Volver al plazo abierto" : "Avanzar el reloj: vencer el plazo"}
            </Button>
            <span className="text-xs text-muted-foreground" role="status">
              Evaluación del motor: «{evaluacion.evaluacion.reason}»
            </span>
          </div>
        </section>

        {/* ── Delegación líquida ── */}
        <section aria-label="Delegación líquida de ejemplo" className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Waypoints className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            Delegación líquida (revocable, con caducidad)
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            {delegacionesEjemplo.map((d) => (
              <li key={d.id}>
                <strong className="text-foreground">{d.delegator_user.replace("perfil-", "")}</strong> delega en{" "}
                <strong className="text-foreground">{d.delegate_user.replace("perfil-", "")}</strong> · tema{" "}
                {d.topic} · caduca el {new Date(d.expires_at).toLocaleDateString("es-ES")}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Si la persona delegante vota directamente, su voz vuelve a ella y no se suma dos veces.
          </p>
        </section>

        {/* ── Reunión con acta, acuerdos, tareas y contador ── */}
        <section aria-label="Reunión de ejemplo con acta" className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-teal-300" aria-hidden="true" />
            {reunionEjemplo.titulo} · {reunionEjemplo.asistentes.length} asistentes
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {reunionEjemplo.lugar} · {contadorReunionEjemplo.titulo}: {contadorReunionEjemplo.inicial}{" "}
            {contadorReunionEjemplo.unidad}
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            {reunionEjemplo.ordenDelDia.map((p) => (
              <li key={p.orden}>
                <strong className="text-foreground">{p.titulo}</strong> — {p.estado} · {p.descripcion}
              </li>
            ))}
          </ol>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {reunionEjemplo.acuerdos.map((a) => (
              <li key={a.punto}>
                Acuerdo ({a.tipo}): {a.descripcion}
                {a.votacion ? ` · ${a.votacion.si} síes, ${a.votacion.no} noes, ${a.votacion.abstencion} abstenciones` : ""}
              </li>
            ))}
            {reunionEjemplo.tareas.map((t) => (
              <li key={t.id}>
                Tarea ({t.estado}): {t.descripcion} — {t.responsable}
              </li>
            ))}
          </ul>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-medium text-primary">Ver acta</summary>
            <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{reunionEjemplo.acta}</p>
          </details>
        </section>

        {/* ── Presupuesto editable entre dos perfiles ── */}
        <section aria-label="Presupuesto común editable" className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Wallet className="h-4 w-4 text-amber-300" aria-hidden="true" />
            Presupuesto común · {presupuesto.periodo}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Lo editan dos perfiles a la vez en la grabación:{" "}
            {editoresPresupuestoEjemplo.map((e) => `${e.nombre} (${e.rol})`).join(" · ")}. Los totales se
            recalculan al escribir.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <caption className="sr-only">Líneas del presupuesto común de ejemplo</caption>
              <thead>
                <tr className="text-muted-foreground">
                  <th scope="col" className="px-2 py-1 font-medium">Concepto</th>
                  <th scope="col" className="px-2 py-1 font-medium">Ingresos (€)</th>
                  <th scope="col" className="px-2 py-1 font-medium">Gastos (€)</th>
                  <th scope="col" className="px-2 py-1 font-medium">Saldo (€)</th>
                </tr>
              </thead>
              <tbody>
                {presupuesto.lineas.map((l) => (
                  <tr key={l.id} className="border-t border-white/10">
                    <th scope="row" className="px-2 py-1.5 font-normal">
                      <span className="block font-medium text-foreground">{l.concepto}</span>
                      <span className="text-[11px] text-muted-foreground">{l.categoria} · {l.nota}</span>
                    </th>
                    <td className="px-2 py-1.5">
                      <label className="sr-only" htmlFor={`ing-${l.id}`}>Ingresos de {l.concepto}</label>
                      <Input id={`ing-${l.id}`} type="number" min={0} step="0.01" className="h-8 w-24 cursor-text text-xs" value={l.ingresos} onChange={(e) => editarLinea(l.id, "ingresos", e.target.value)} />
                    </td>
                    <td className="px-2 py-1.5">
                      <label className="sr-only" htmlFor={`gas-${l.id}`}>Gastos de {l.concepto}</label>
                      <Input id={`gas-${l.id}`} type="number" min={0} step="0.01" className="h-8 w-24 cursor-text text-xs" value={l.gastos} onChange={(e) => editarLinea(l.id, "gastos", e.target.value)} />
                    </td>
                    <td className="px-2 py-1.5 font-mono">{l.saldo.toLocaleString("es-ES")} €</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/20 font-semibold">
                  <th scope="row" className="px-2 py-1.5">Totales</th>
                  <td className="px-2 py-1.5 font-mono">{presupuesto.totalIngresos.toLocaleString("es-ES")} €</td>
                  <td className="px-2 py-1.5 font-mono">{presupuesto.totalGastos.toLocaleString("es-ES")} €</td>
                  <td className="px-2 py-1.5 font-mono">{presupuesto.saldoFinal.toLocaleString("es-ES")} €</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}

function Puerta({ titulo, cumplida, detalle }: { titulo: string; cumplida: boolean; detalle: string }) {
  return (
    <div className={cn("rounded-lg border p-2.5", cumplida ? "border-emerald-400/40 bg-emerald-500/10" : "border-amber-400/40 bg-amber-500/10")}>
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        {cumplida ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
        ) : (
          <XCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        )}
        {titulo}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{detalle}</p>
    </div>
  );
}


