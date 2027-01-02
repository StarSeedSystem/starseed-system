"use client";

// A quién se avisa de una propuesta: la gente de su espacio y la de cualquier otro grupo, página o comunidad a la
// que también afecte. Se buscan por nombre y se ve cuántas personas recibirán el aviso antes de publicar.
// El aviso lo manda el servidor (gov_notificar_afectados), con el motivo de cada uno y sin repetir.

import { useEffect, useId, useState } from "react";
import { BellRing, Plus, X } from "lucide-react";
import { entityKindMeta } from "@/lib/entity-kinds";
import { contarAfectados } from "@/lib/democracia/datos";
import { searchGroups, type SocialGroupHit } from "@/lib/social/os-profiles";
import type { AffectedEntity } from "@/lib/governance/political";

export function AffectedEntitiesPicker({
  scope,
  scopeRef,
  value,
  onChange,
}: {
  scope: string;
  scopeRef: string | null;
  value: AffectedEntity[];
  onChange: (next: AffectedEntity[]) => void;
}) {
  const campo = useId();
  const [texto, setTexto] = useState("");
  const [hallados, setHallados] = useState<SocialGroupHit[] | null>(null);
  const [cuantos, setCuantos] = useState<number | null>(null);
  const slugs = value.map((v) => v.slug).join("|");

  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2) return setHallados(null);
    let vivo = true;
    const espera = setTimeout(async () => {
      const r = await searchGroups(t, 6);
      if (vivo) setHallados(r);
    }, 300);
    return () => { vivo = false; clearTimeout(espera); };
  }, [texto]);

  useEffect(() => {
    let vivo = true;
    const espera = setTimeout(async () => {
      const r = await contarAfectados(scope, scopeRef, slugs ? slugs.split("|") : []);
      if (vivo) setCuantos(r.dato);
    }, 400);
    return () => { vivo = false; clearTimeout(espera); };
  }, [scope, scopeRef, slugs]);

  function add(h: SocialGroupHit) {
    if (!value.some((v) => v.slug === h.slug)) onChange([...value, { kind: h.kind, slug: h.slug, label: h.name }]);
    setTexto("");
  }

  const libres = hallados?.filter((h) => !value.some((v) => v.slug === h.slug)) ?? null;

  return (
    <div className="space-y-3 rounded-lg border border-amber-500/25 bg-amber-950/10 p-3">
      <p className="flex items-start gap-2 text-sm text-amber-100">
        <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span aria-live="polite">
          {cuantos === null
            ? "Al publicar se avisa a las personas afectadas."
            : cuantos === 0
              ? "Aún no hay nadie a quien avisar. Añade a quién afecta."
              : `Al publicar se avisará a ${cuantos === 1 ? "1 persona" : `${cuantos} personas`}.`}
        </span>
      </p>
      <div>
        <label htmlFor={campo} className="mb-1 block text-xs text-white/75">¿Afecta a alguien más? Busca un grupo, página o comunidad</label>
        <input
          id={campo}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Nombre"
          autoComplete="off"
          className="h-10 w-full rounded-lg border border-white/15 bg-black/40 px-3 text-sm text-white placeholder:text-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        />
      </div>
      {libres && (
        <ul className="space-y-1">
          {libres.length === 0 && <li className="text-xs text-white/70">No hay ninguno con ese nombre.</li>}
          {libres.map((h) => (
            <li key={`${h.kind}:${h.slug}`}>
              <button
                type="button"
                onClick={() => add(h)}
                className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-left text-sm text-white transition-colors duration-200 hover:bg-white/10"
              >
                <Plus className="h-4 w-4 shrink-0 text-amber-200" aria-hidden />
                <span className="min-w-0 flex-1 break-words">{h.name}</span>
                <span className="shrink-0 text-xs text-white/65">{entityKindMeta(h.kind).label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="También afecta a">
          {value.map((v) => {
            const meta = entityKindMeta(v.kind);
            const Icon = meta.icon;
            return (
              <li key={`${v.kind}:${v.slug}`} className="flex items-center gap-2 rounded-full border py-1 pl-3 pr-1 text-xs text-white" style={{ borderColor: `${meta.accent}88` }}>
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: meta.accent }} aria-hidden />
                {v.label || v.slug}
                <button type="button" aria-label={`Quitar ${v.label || v.slug}`} onClick={() => onChange(value.filter((x) => x !== v))} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white">
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default AffectedEntitiesPicker;
