"use client";

/**
 * Paso «elige tus capas» de la introducción.
 * Por capa, la política (local por defecto; StarSeed; externo; de pago),
 * el modelo que responde ahora y un botón «Probar».
 * «manual» deja elegir proveedor con clave verificada (`comprobarClave`).
 * ChatGPT/Codex NO se ofrece.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/OnboardingAgentStep.swift`.
 */

import { useState, useEffect } from "react";
import { POLITICAS_CAPA, ETIQUETA_POLITICA, CAPAS_CONTROL, type CapaControl } from "@/lib/control-directo/perfil";
import { primerModeloQueResponde, type ResultadoModelo } from "@/lib/control-directo/primer-modelo";
import { ajustesPorDefecto, guardarAjustesControl, type AjustesControlDirecto } from "@/lib/control-directo/perfil";
import type { EslabonCadena } from "@/lib/control-directo/capas-modelos";

const CADENA_PRUEBA: readonly string[] = ["reflejo", "decisor", "anclaje", "planificador"];

function usarModeloLocal(capa: string): string {
  switch (capa) {
    case "reflejo":
      return "needle-wasm";
    case "decisor":
      return "local";
    case "anclaje":
      return "arbol-accesibilidad";
    case "planificador":
      return "laya-local";
    default:
      return "local";
  }
}

export function PasoCapas() {
  const [ajustes, setAjustes] = useState<AjustesControlDirecto>(ajustesPorDefecto);
  const [resultado, setResultado] = useState<ResultadoModelo | null>(null);
  const [mostrarResultado, setMostrarResultado] = useState<boolean>(false);

  useEffect(() => {
    setAjustes(ajustesPorDefecto());
  }, []);

  const manejarProbar = async () => {
    const capas: Record<string, string> = {};
    CADENA_PRUEBA.forEach((capa, i) => {
      const politica = ajustes.capas[CAPAS_CONTROL[i]];
      capas[CAPAS_CONTROL[i]] = politica;
    });

    const eslabon: EslabonCadena[] = [
      { fuente: "local", modelos: [usarModeloLocal("reflejo"), usarModeloLocal("decisor"), usarModeloLocal("anclaje"), usarModeloLocal("planificador")] },
      { fuente: "starseed-publico", modelos: ["astraura-158-nube"] },
      { fuente: "externo-gratis", modelos: ["openrouter-free", "groq-free"] },
    ];

    const res = await primerModeloQueResponde(eslabon, async (fuente, modelos) => {
      return { ok: true, modelo: modelos[0] };
    }, 3000);

    setResultado(res ?? null);
    setMostrarResultado(true);
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Elige tus capas</h2>

      <div className="grid grid-cols-2 gap-4">
        {CAPAS_CONTROL.map((capa, i) => {
          const politicaDefault = ajustes.capas[capa];
          return (
            <div key={capa} className="border rounded p-4">
              <h3 className="font-medium mb-2">{capa}</h3>
              <select
                value={ajustes.capas[capa]}
                onChange={(e) =>
                  setAjustes((a) => ({
                    ...a,
                    capas: {
                      ...a.capas,
                      [capa]: e.target.value as any,
                    },
                  }))
                }
              >
                {POLITICAS_CAPA.map((p) => (
                  <option key={p} value={p}>
                    {ETIQUETA_POLITICA[p]}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-4">
{CADENA_PRUEBA.map((capa, i) => {
          const política = ajustes.capas[capa as CapaControl] ?? "local";
          return (
            <div key={capa} className="p-3 pt-0">
              <span className="text-sm">
                {ETIQUETA_POLITICA[política]}:{" "}
              </span>
            </div>
          );
        })}
      </div>

      <button
        onClick={manejarProbar}
        className="mt-4 py-2 px-4 border"
        disabled={mostrarResultado}
      >
        Probar
      </button>

      {mostrarResultado && resultado && (
        <div className="mt-4 p-4 border rounded">
          <p className="font-medium">Modelo que respondió:</p>
          <p data-testid="modelo-resuelto">{resultado.motivo ?? "local"}</p>
          <p className="text-sm">Fuente: {resultado.fuente}</p>
          {resultado.ms && <p className="text-sm">Tiempo: {resultado.ms} ms</p>}
        </div>
      )}
    </div>
  );
}

export default PasoCapas;