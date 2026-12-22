"use client";

/**
 * Paso «elige tus capas» de la introducción al control directo de Astraura (FPV1221G).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/OnboardingAgentStep.swift` (sección de elección de agente
 * con `manualProviders`: OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Local).
 *
 * En StarSeed OS:
 *   · Local por defecto: BitNet/Needle para decidir, Laya/Jev/Bonsai para planificar.
 *   · Astraura es la IA del orbe; la Protomolécula reparte el trabajo entre capas locales
 *     instantáneas (BitNet 1.58 en :8790, Cactus Needle en WASM o servidor, Bonsai, Laya :4470,
 *     Jev) y neuronas de la malla P2P.
 *   · Lo local va primero y nada sale de la neurona sin consentimiento.
 *   · ChatGPT/Codex NO se ofrece (pendiente de decisión del dueño).
 */

import { Play, CheckCircle, AlertCircle, KeyRound } from "lucide-react";
import { useState } from "react";
import {
  POLITICAS_CAPA,
  ETIQUETA_POLITICA,
  type PoliticaCapa,
  type CapaControl,
  CAPAS_CONTROL,
  ETIQUETA_CAPA,
} from "@/lib/control-directo/perfil";
import { type AjustesControlDirecto } from "@/lib/control-directo/perfil";

const CAPAS_INTERFAZ: ReadonlyArray<{ tipo: CapaControl; clave: string }> = [
  { tipo: "reflejo", clave: "reflejo" },
  { tipo: "decisor", clave: "decisor" },
  { tipo: "anclaje", clave: "anclaje" },
  { tipo: "planificador", clave: "planificador" },
];

interface ModeloProp {
  nombre: string;
  proveedor: string;
  modelo: string;
}

function modeloActual(capa: CapaControl): ModeloProp {
  const modelos: Record<CapaControl, ModeloProp> = {
    reflejo: { nombre: "Reflejo instantáneo", proveedor: "local", modelo: "gramática" },
    decisor: { nombre: "Cactus Needle", proveedor: "bitnet", modelo: "cactus-needle" },
    anclaje: { nombre: "Anclaje", proveedor: "local", modelo: "dom" },
    planificador: { nombre: "Planificador", proveedor: "laya", modelo: "laya-local" },
  };
  return modelos[capa];
}

export interface PasoCapasProps {
  ajustes: AjustesControlDirecto;
  alCambiarPolitica: (capa: CapaControl, politica: PoliticaCapa) => void;
  alProbar: (capa: CapaControl) => void;
  alComprobarClave: (proveedor: string) => Promise<"ok" | "clave-mala" | "sin-red" | "sin-cuota">;
}

export function PasoCapas({ ajustes, alCambiarPolitica, alProbar, alComprobarClave }: PasoCapasProps) {
  const [probandoId, setProbandoId] = useState<string | null>(null);
  const [resultadoProbar, setResultadoProbar] = useState<{ capa: CapaControl; ok: boolean; modeloSeleccionado?: string } | null>(null);

  const handleProbar = async (capa: CapaControl) => {
    setProbandoId(capa);
    setResultadoProbar(null);

    const politica = ajustes.capas[capa];
    const modelo = modeloActual(capa);

    if (politica === "local" && modelo) {
      setResultadoProbar({ capa, ok: true, modeloSeleccionado: modelo.modelo });
    } else if (politica === "pago") {
      setResultadoProbar({ capa, ok: false });
      return;
    } else {
      const proveedor = politica === "starseed" ? "astraura" : "openrouter";
      const resultado = await alComprobarClave(proveedor);
      setResultadoProbar({ capa, ok: resultado === "ok" });
    }

    setProbandoId(null);
  };

  return (
    <section className="space-y-4" aria-label="Elige tus capas">
      <h2 className="text-lg font-semibold text-white">Elige tus capas</h2>
      <p className="text-sm text-white/70">
        Por defecto, todas las capas usan modelos locales. Puedes ajustar la política por capa y probar
        el modelo seleccionado. ChatGPT y Codex no están disponibles por decisión del propietario.
      </p>

      <div className="space-y-3">
        {CAPAS_INTERFAZ.map(({ tipo, clave }) => {
          const politica = ajustes.capas[tipo];
          const modelo = modeloActual(tipo);
          const enProceso = probandoId === clave || (resultadoProbar?.capa === tipo && !resultadoProbar.ok);

          return (
            <div
              key={clave}
              className="rounded-lg border border-white/10 bg-white/[0.03] p-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium text-white">{ETIQUETA_CAPA[tipo]}</h3>
                  <p className="text-xs text-white/60">
                    {modelo.nombre} ({modelo.proveedor})
                  </p>
                </div>
                <select
                  value={politica}
                  onChange={(e) => alCambiarPolitica(tipo, e.target.value as PoliticaCapa)}
                  disabled={enProceso}
                  className="cursor-pointer rounded-md border border-white/20 bg-white/10 px-2 py-1 text-xs text-white/70 focus:border-cyan-300/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={`Política para ${ETIQUETA_CAPA[tipo]}`}
                >
                  {POLITICAS_CAPA.map((p) => (
                    <option key={p} value={p}>
                      {ETIQUETA_POLITICA[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={() => alProbar(tipo)}
                  disabled={enProceso}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/20 px-2.5 py-1 text-xs text-cyan-400 hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={`Probar ${ETIQUETA_CAPA[tipo]}`}
                >
                  <Play className="h-3 w-3" />
                  Probar
                </button>

                {enProceso && (
                  <span className="text-xs text-white/50">Probando…</span>
                )}

                {resultadoProbar?.capa === tipo && (
                  resultadoProbar.ok ? (
                    <span className="flex items-center gap-0.5 text-xs text-emerald-400">
                      <CheckCircle className="h-3 w-3" />
                      <span>Local: {resultadoProbar.modeloSeleccionado}</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-0.5 text-xs text-rose-400">
                      <AlertCircle className="h-3 w-3" />
                      <span>Requiere clave verificada</span>
                    </span>
                  )
                )}

                {politica !== "local" && politica !== "pago" && (
                  <KeyRound role="img" aria-label="Requiere clave verificada" data-lucide="key-round" className="h-3 w-3 text-white/30" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-2.5">
        <p className="text-xs text-amber-800">
          <strong>Nota:</strong> ChatGPT y Codex no están disponibles en esta fase por decisión del
          propietario (D5). Solo los modelos locales y los proveedores gratuitos con clave verificada.
        </p>
      </div>
    </section>
  );
}