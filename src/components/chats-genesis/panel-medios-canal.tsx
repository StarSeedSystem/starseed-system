"use client";

import { useState } from "react";
import { ChevronDown, Wifi, Bluetooth, Server, Globe, RadioTower, Cpu, Bot, MessageSquare, Zap, AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { PERFILES_CANALES, IdCanalEspecializado, canalesEspecializadosOrdenados } from "@/lib/mando/canales-especializados";

interface MedioCanal {
  tipo: string;
  nombre: string;
  vivo: boolean;
  recibe: boolean;
  envia: boolean;
  ultimaSenal: string;
  advertencia?: string;
  nombreDistinto?: string;
  capacidades?: string[];
}

interface NodoCanal {
  id: string;
  nombre: string;
  papel: string;
  neuronas: string[];
}

interface CapaSincronizacion {
  capa: string;
  medios: string[];
}

interface PanelMediosCanalProps {
  canalId: IdCanalEspecializado;
  className?: string;
}

const ICONOS_MEDIO: Record<string, React.ComponentType<{ className?: string }>> = {
  telegram: Bot,
  hermes: Cpu,
  antigravity_cli: Zap,
  claude_cowork: MessageSquare,
  claude_cli_mac: MessageSquare,
  codex_chatgpt: MessageSquare,
  astraura: Server,
  metagenesis_localhost: Globe,
  espejo_jsonl: RadioTower,
};

const ICONOS_NODO: Record<string, React.ComponentType<{ className?: string }>> = {
  mac: Cpu,
  a1: Server,
  maggabox: RadioTower,
};

const ICONOS_CAPA: Record<string, React.ComponentType<{ className?: string }>> = {
  directo_p2p: Wifi,
  router: Bluetooth,
  internet: Globe,
  relevo: RadioTower,
};

const CANALES_DETALLE: Record<IdCanalEspecializado, {
  medios: MedioCanal[];
  nodos: NodoCanal[];
  capas: CapaSincronizacion[];
}> = {
  principal: {
    medios: [
      {
        tipo: "telegram",
        nombre: "@starseed_neurocortex_bot",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 30s",
        capacidades: ["polling getUpdates", "comandos de dirección", "eco interno filtrado"],
      },
      {
        tipo: "hermes",
        nombre: "Dirección MetaGenesis",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 60s",
        capacidades: ["sesión fijada", "espejo bidireccional", "modelo por defecto + fallback"],
      },
      {
        tipo: "antigravity_cli",
        nombre: "Chat Antigravity: antigravity_chat_principal",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 120s",
        capacidades: ["agy CLI", "gemini-4-hydrogen/neon/argon", "claude-opus-5-5", "plan mode"],
      },
      {
        tipo: "claude_cowork",
        nombre: "Sesión Cowork de la dirección",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 5min",
        capacidades: ["Claude Code en la nube", "Opus 5.5 / Sonnet", "crédito 250$ sesiones nube"],
      },
      {
        tipo: "claude_cli_mac",
        nombre: "`claude -p` en la Mac (apagado hasta 05-12)",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "Apagado por crédito de Claude",
        capacidades: ["Claude Code local", "headless -p", "cuando crédito disponible"],
      },
      {
        tipo: "codex_chatgpt",
        nombre: "Motor de respaldo del presidente",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 10min",
        capacidades: ["Codex CLI", "ChatGPT", "revisor de reserva"],
      },
      {
        tipo: "astraura",
        nombre: "Puente «genesis»",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 10s",
        capacidades: ["Astraura 1.58-bit primario", "BitNet local / nube", "personalidades 1.58"],
      },
      {
        tipo: "metagenesis_localhost",
        nombre: "Genesis (localhost:9002) + espejo mando/director/chat.jsonl",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 5s",
        capacidades: ["Next.js 15 App Router", "launchd com.starseed.mando", "UI tiempo real"],
      },
    ],
    nodos: [
      {
        id: "mac",
        nombre: "Mac M1 (cartero, sincronizador, espejo)",
        papel: "cartero, sincronizador, espejo",
        neuronas: ["MaggaBook", "Maggaboard", "Maggaphone"],
      },
      {
        id: "a1",
        nombre: "A1 Oracle Free Tier (nube; escritura de Peticiones pendiente)",
        papel: "nube, escritura_peticiones",
        neuronas: [],
      },
      {
        id: "maggabox",
        nombre: "Maggabox (nodo Linux P2P, respaldo)",
        papel: "almacenamiento_p2p, respaldo",
        neuronas: [],
      },
    ],
    capas: [
      { capa: "directo_p2p", medios: ["wifi_directo", "bluetooth", "webrtc_malla_neuronas"] },
      { capa: "router", medios: ["wifi_router", "ethernet"] },
      { capa: "internet", medios: ["tunel_cloudflare", "cloud_run", "vercel"] },
      { capa: "relevo", medios: ["synaptic_relay", "os_mesh_relay"] },
    ],
  },
  general: {
    medios: [
      {
        tipo: "telegram",
        nombre: "@starseed_puente_bot",
        vivo: true,
        recibe: false,
        envia: true,
        ultimaSenal: "hace 30s",
        capacidades: ["sendMessage only (Hermes gateway)", "enlaces operativos", "comandos /estado /agentes /olas /cola /puertas"],
      },
      {
        tipo: "hermes",
        nombre: "StarSeed · Enlace general de dirección (chat oficial)",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 60s",
        capacidades: ["sesión fijada", "espejo bidireccional", "gateway Telegram propiedad de Hermes"],
      },
      {
        tipo: "antigravity_cli",
        nombre: "Chat Antigravity: antigravity_chat_general",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 120s",
        capacidades: ["agy CLI", "gemini-4-neon-medium (director producción/pruebas)", "nim/kimi-k3 fallback"],
      },
      {
        tipo: "claude_cowork",
        nombre: "Sesión Cowork de la dirección",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "claude_cli_mac",
        nombre: "`claude -p` en la Mac",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "codex_chatgpt",
        nombre: "Motor de respaldo",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "astraura",
        nombre: "Puente «hermes-avisos»",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 10s",
        capacidades: ["Astraura 1.58-bit", "avisos de Hermes", "estado de puertas y medidores"],
      },
      {
        tipo: "metagenesis_localhost",
        nombre: "Genesis (localhost:9002) + espejo mando/director/general.jsonl",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 5s",
        capacidades: ["Next.js 15 App Router", "UI tiempo real", "logs del enjambre"],
      },
    ],
    nodos: [
      {
        id: "mac",
        nombre: "Mac M1 (cartero, sincronizador, espejo)",
        papel: "cartero, sincronizador, espejo",
        neuronas: ["MaggaBook", "Maggaboard", "Maggaphone"],
      },
      {
        id: "a1",
        nombre: "A1 Oracle Free Tier (nube; escritura de Peticiones pendiente)",
        papel: "nube, escritura_peticiones",
        neuronas: [],
      },
      {
        id: "maggabox",
        nombre: "Maggabox (nodo Linux P2P, respaldo)",
        papel: "almacenamiento_p2p, respaldo",
        neuronas: [],
      },
    ],
    capas: [
      { capa: "directo_p2p", medios: ["wifi_directo", "bluetooth", "webrtc_malla_neuronas"] },
      { capa: "router", medios: ["wifi_router", "ethernet"] },
      { capa: "internet", medios: ["tunel_cloudflare", "cloud_run", "vercel"] },
      { capa: "relevo", medios: ["synaptic_relay", "os_mesh_relay"] },
    ],
  },
  audiovisual: {
    medios: [
      {
        tipo: "telegram",
        nombre: "@StarSeed_Design_bot",
        vivo: true,
        recibe: false,
        envia: true,
        ultimaSenal: "hace 30s",
        capacidades: ["sendMessage (A1 Oracle peticiones_telegram.py)", "Síntesis producción", "NotebookLM 9 formatos", "Higgsfield aprobado"],
      },
      {
        tipo: "hermes",
        nombre: "StarSeed · Producción Audiovisual, Diseño y Promoción",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 60s",
        capacidades: ["sesión fijada", "espejo bidireccional", "respuestas por sendMessage al bot"],
      },
      {
        tipo: "antigravity_cli",
        nombre: "Chat Antigravity: antigravity_chat_audiovisual",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 120s",
        capacidades: ["agy CLI", "gemini-4-neon-medium", "awesome-design-md + Stitch MCP", "frontend-slides"],
      },
      {
        tipo: "claude_cowork",
        nombre: "Sesión Cowork de la dirección",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "claude_cli_mac",
        nombre: "`claude -p` en la Mac",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "codex_chatgpt",
        nombre: "Motor de respaldo",
        vivo: false,
        recibe: false,
        envia: false,
        ultimaSenal: "nunca",
        advertencia: "No configurado para este canal",
        capacidades: ["—"],
      },
      {
        tipo: "astraura",
        nombre: "Puente «peticiones»",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 10s",
        capacidades: ["Astraura 1.58-bit", "peticiones de diseño/audiovisual", "NotebookLM + Higgsfield"],
      },
      {
        tipo: "metagenesis_localhost",
        nombre: "Genesis (localhost:9002) + espejo mando/director/audiovisual.jsonl",
        vivo: true,
        recibe: true,
        envia: true,
        ultimaSenal: "hace 5s",
        capacidades: ["Next.js 15 App Router", "UI tiempo real", "panel de producción"],
      },
    ],
    nodos: [
      {
        id: "mac",
        nombre: "Mac M1 (cartero, sincronizador, espejo)",
        papel: "cartero, sincronizador, espejo",
        neuronas: ["MaggaBook", "Maggaboard", "Maggaphone"],
      },
      {
        id: "a1",
        nombre: "A1 Oracle Free Tier (nube; escritura de Peticiones pendiente)",
        papel: "nube, escritura_peticiones",
        neuronas: [],
      },
      {
        id: "maggabox",
        nombre: "Maggabox (nodo Linux P2P, respaldo)",
        papel: "almacenamiento_p2p, respaldo",
        neuronas: [],
      },
    ],
    capas: [
      { capa: "directo_p2p", medios: ["wifi_directo", "bluetooth", "webrtc_malla_neuronas"] },
      { capa: "router", medios: ["wifi_router", "ethernet"] },
      { capa: "internet", medios: ["tunel_cloudflare", "cloud_run", "vercel"] },
      { capa: "relevo", medios: ["synaptic_relay", "os_mesh_relay"] },
    ],
  },
};

export function PanelMediosCanal({ canalId, className }: PanelMediosCanalProps) {
  const [abierto, setAbierto] = useState(false);
  const detalle = CANALES_DETALLE[canalId];
  const perfil = PERFILES_CANALES[canalId];

  if (!detalle) return null;

  const mediosVivos = detalle.medios.filter((m) => m.vivo).length;
  const totalMedios = detalle.medios.length;
  const hayAdvertencias = detalle.medios.some((m) => m.advertencia || m.nombreDistinto);

  return (
    <section aria-label={`Medios del canal ${perfil.nombreCorto}`} className={cn("border border-white/10 bg-white/[0.02] rounded-xl overflow-hidden", className)}>
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
        className={cn(
          "w-full flex items-center gap-2 px-3 py-2 text-left",
          "hover:bg-white/[0.03] transition-colors"
        )}
      >
        <RadioTower className="size-4 shrink-0 text-emerald-300" aria-hidden />
        <span className="font-medium text-white">Medios del canal · {perfil.nombreCorto}</span>
        <span className={cn("ml-auto flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px]", hayAdvertencias ? "bg-amber-500/20 text-amber-200 border border-amber-400/30" : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30")}>
          {mediosVivos}/{totalMedios} vivos
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-white/60 transition-transform", abierto && "rotate-180")}
          aria-hidden
        />
      </button>

      {abierto && (
        <div className="p-3 space-y-4 border-t border-white/5">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {detalle.medios.map((medio) => {
              const Icono = ICONOS_MEDIO[medio.tipo] || RadioTower;
              return (
                <article
                  key={medio.tipo}
                  className={cn(
                    "rounded-lg border p-3 transition-colors",
                    medio.vivo
                      ? "border-emerald-400/20 bg-emerald-500/5"
                      : "border-rose-400/20 bg-rose-500/5"
                  )}
                >
                  <header className="flex items-center gap-2 mb-2">
                    <Icono className={cn("size-4", medio.vivo ? "text-emerald-300" : "text-rose-300")} aria-hidden />
                    <h4 className="font-semibold text-white text-sm">{medio.nombre}</h4>
                  </header>
                  <dl className="space-y-1 text-[11px]">
                    <div className="flex gap-2">
                      <dt className="text-white/50 shrink-0">Estado:</dt>
                      <dd className={cn("flex items-center gap-1", medio.vivo ? "text-emerald-200" : "text-rose-200")}>
                        {medio.vivo ? (
                          <>
                            <CheckCircle className="size-3" aria-hidden />
                            Vivo
                          </>
                        ) : (
                          <>
                            <XCircle className="size-3" aria-hidden />
                            Caído
                          </>
                        )}
                      </dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-white/50 shrink-0">Recibe/Envía:</dt>
                      <dd className="text-white/70">
                        <span className={cn(medio.recibe ? "text-emerald-200" : "text-white/40")}>↓</span>
                        <span className={cn(medio.envia ? "text-emerald-200" : "text-white/40")}>↑</span>
                      </dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-white/50 shrink-0">Última señal:</dt>
                      <dd className="text-white/60">{medio.ultimaSenal}</dd>
                    </div>
                    {medio.advertencia && (
                      <div className="flex gap-2">
                        <dt className="text-white/50 shrink-0">⚠</dt>
                        <dd className="text-amber-200">{medio.advertencia}</dd>
                      </div>
                    )}
                    {medio.nombreDistinto && (
                      <div className="flex gap-2">
                        <dt className="text-white/50 shrink-0">⚠</dt>
                        <dd className="text-amber-200">Nombre distinto: {medio.nombreDistinto}</dd>
                      </div>
                    )}
                    {medio.capacidades && medio.capacidades.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-white/5">
                        <dt className="text-white/50 text-[10px] mb-1">Capacidades:</dt>
                        <ul className="flex flex-wrap gap-1">
                          {medio.capacidades.map((cap, i) => (
                            <li key={i} className="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-white/60">{cap}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </dl>
                </article>
              );
            })}
          </div>

          <div className="pt-3 border-t border-white/5">
            <h5 className="font-medium text-white/80 mb-2">Nodos que sostienen este canal</h5>
            <div className="space-y-2">
              {detalle.nodos.map((nodo) => {
                const Icono = ICONOS_NODO[nodo.id] || Server;
                return (
                  <div key={nodo.id} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-2">
                    <Icono className="size-4 text-violet-300 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-white text-sm">{nodo.nombre}</p>
                      <p className="text-[11px] text-white/50">Papel: {nodo.papel}</p>
                      {nodo.neuronas.length > 0 && (
                        <p className="text-[11px] text-emerald-200">Neuronas: {nodo.neuronas.join(", ")}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-white/5">
            <h5 className="font-medium text-white/80 mb-2">Capas de sincronización (directo primero)</h5>
            <div className="space-y-2">
              {detalle.capas.map((capa) => {
                const Icono = ICONOS_CAPA[capa.capa] || RadioTower;
                return (
                  <div key={capa.capa} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-2">
                    <Icono className="size-4 text-sky-300 shrink-0" aria-hidden />
                    <span className="font-medium text-white text-sm capitalize">{capa.capa.replace("_", " ")}</span>
                    <span className="ml-auto text-[11px] text-white/60">{capa.medios.join(" · ")}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-white/50">
              Principio «directo primero»: la malla P2P entre neuronas (WebRTC, WiFi directo, Bluetooth) es el carril preferente;
              el router e internet son respaldo; los relevos (synaptic, mesh) para nodos lejanos.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

export default PanelMediosCanal;