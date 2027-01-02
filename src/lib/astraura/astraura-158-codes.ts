/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ASTRAURA 1.58-BIT — traducción de códigos crudos del proxy a etiquetas legibles
 * ---------------------------------------------------------------------------
 * Capa PURA (sin DOM, sin React, sin red) que mapea los valores brutos que
 * devuelve el backend 1.58 (snake_case, inglés técnico) a etiquetas en
 * español neutro listas para la UI, y a clases de tono basadas en tokens de
 * diseño (nunca hex sueltos). Testeable con Vitest en entorno `node`.
 *
 * Fuentes de verdad (backend 1.58):
 *   - `engine.real_mode`: "bitnet-native" | "ollama" | "templates"
 *   - `imagination.operation_mode`: "always_on" | "on_demand" | "scheduled" | "paused"
 *   - `permission_policy.level`: "auto_apply_minor" | "auto_apply_safe" | "always_ask" | "autonomous_sovereign"
 *   - `branch.status` / `process.status`: "pending" | "in_progress" | "applied" | "discarded" | "rejected" | "done" | "active" | "running" | "paused" | "idle" | "auto_paused_by_limit"
 *   - `generated_by`: "llm" | "template"
 *   - `kind` / `source` / `process`: "imagination" | "swarm" | "director" | "dream" | "learning" | "auth_orchestrator" | "background_learner" | "storage_routing" | "cognition"
 *   - `severity` / `level`: "info" | "warning" | "success" | "error" | "suggestion" | "critical"
 *   - `dream.operation_mode`: "always_on" | "on_demand" | "scheduled"
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { S158Category } from "./astraura-158-notify";

/* ── Tipos de códigos crudos ────────────────────────────────────────────── */

export type RealModeCode = "bitnet-native" | "ollama" | "templates" | string;
export type OperationModeCode = "always_on" | "on_demand" | "scheduled" | "paused" | string;
export type PermissionLevelCode =
  | "auto_apply_minor"
  | "auto_apply_safe"
  | "always_ask"
  | "autonomous_sovereign"
  | string;
export type StatusCode =
  | "pending"
  | "in_progress"
  | "applied"
  | "discarded"
  | "rejected"
  | "done"
  | "active"
  | "running"
  | "paused"
  | "idle"
  | "auto_paused_by_limit"
  | string;
export type GeneratedByCode = "llm" | "template" | string;
export type ProcessKindCode =
  | "imagination"
  | "swarm"
  | "director"
  | "dream"
  | "learning"
  | "auth_orchestrator"
  | "background_learner"
  | "storage_routing"
  | "cognition"
  | string;
export type SeverityCode = "info" | "warning" | "success" | "error" | "suggestion" | "critical" | string;

/* ── Etiquetas en español (UI) ─────────────────────────────────────────── */

/** Motor honesto: qué está sirviendo realmente el backend 1.58. */
export const REAL_MODE_LABEL: Record<RealModeCode, string> = {
  "bitnet-native": "BitNet b1.58 nativo",
  ollama: "Ollama (modelo local)",
  templates: "Motor sin modelo (plantillas)",
} as const;

/** Modo de operación de la imaginación / sueños. */
export const OPERATION_MODE_LABEL: Record<OperationModeCode, string> = {
  always_on: "Siempre activa",
  on_demand: "Bajo demanda",
  scheduled: "Programada",
  paused: "En pausa",
} as const;

/** Nivel de permisos: qué se aplica solo y qué pregunta al usuario. */
export const PERMISSION_LEVEL_LABEL: Record<PermissionLevelCode, string> = {
  auto_apply_minor: "Auto: mejoras leves",
  auto_apply_safe: "Auto: optimizaciones seguras",
  always_ask: "Preguntar siempre",
  autonomous_sovereign: "Autónomo soberano",
} as const;

/** Estado de ramas, propuestas, procesos y tareas. */
export const STATUS_LABEL: Record<StatusCode, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  applied: "Aplicada",
  discarded: "Descartada",
  rejected: "Rechazada",
  done: "Completada",
  active: "Activo",
  running: "En marcha",
  paused: "En pausa",
  idle: "En espera",
  auto_paused_by_limit: "Pausada por límite",
} as const;

/** Origen del contenido: modelo real o plantilla de respaldo. */
export const GENERATED_BY_LABEL: Record<GeneratedByCode, string> = {
  llm: "Modelo real",
  template: "Plantilla",
} as const;

/** Tipo/proceso/kind del subsistema 1.58 que generó el evento. */
export const PROCESS_KIND_LABEL: Record<ProcessKindCode, string> = {
  imagination: "Imaginación",
  swarm: "Enjambre",
  director: "Director",
  dream: "Sueños",
  learning: "Aprendizaje",
  auth_orchestrator: "Orquestador de autorizaciones",
  background_learner: "Aprendizaje en fondo",
  storage_routing: "Enrutamiento de almacenamiento",
  cognition: "Cognición",
} as const;

/** Severidad/nivel de notificaciones y avisos. */
export const SEVERITY_LABEL: Record<SeverityCode, string> = {
  info: "Información",
  warning: "Advertencia",
  success: "Éxito",
  error: "Error",
  suggestion: "Sugerencia",
  critical: "Crítico",
} as const;

/* ── Utilidades de acceso seguro (nunca lanzan) ─────────────────────────── */

function getLabel<T extends string>(
  dict: Record<T, string>,
  code: string | null | undefined,
  fallback: string
): string {
  if (!code) return fallback;
  const key = code as T;
  return dict[key] ?? code;
}

/** Etiqueta legible del motor honesto (`engine.real_mode`). */
export function labelRealMode(code: string | null | undefined): string {
  return getLabel(REAL_MODE_LABEL, code, "Desconocido");
}

/** Etiqueta legible del modo de operación (imaginación/sueños). */
export function labelOperationMode(code: string | null | undefined): string {
  return getLabel(OPERATION_MODE_LABEL, code, "Desconocido");
}

/** Etiqueta legible del nivel de permisos. */
export function labelPermissionLevel(code: string | null | undefined): string {
  return getLabel(PERMISSION_LEVEL_LABEL, code, "Preguntar siempre");
}

/** Etiqueta legible del estado (rama, propuesta, proceso, tarea). */
export function labelStatus(code: string | null | undefined): string {
  return getLabel(STATUS_LABEL, code, "Desconocido");
}

/** Etiqueta legible del origen del contenido (generated_by). */
export function labelGeneratedBy(code: string | null | undefined): string {
  return getLabel(GENERATED_BY_LABEL, code, "Desconocido");
}

/** Etiqueta legible del tipo de proceso/kind. */
export function labelProcessKind(code: string | null | undefined): string {
  return getLabel(PROCESS_KIND_LABEL, code, "General");
}

/** Etiqueta legible de la severidad. */
export function labelSeverity(code: string | null | undefined): string {
  return getLabel(SEVERITY_LABEL, code, "Información");
}

/* ── Mapeo a categorías de notificación (reutiliza astraura-158-notify) ──── */

export function categoryForProcessKind(kind: string | null | undefined): S158Category {
  if (!kind) return "general";
  const k = kind.toLowerCase();
  if (k.includes("auth") || k.includes("orquestad") || k.includes("permission") || k.includes("grant"))
    return "autorizacion";
  if (k.includes("learn") || k.includes("entrenam") || k.includes("skill") || k.includes("concept"))
    return "aprendizaje";
  if (k.includes("sensor") || k.includes("clima") || k.includes("weather") || k.includes("gps"))
    return "sensores";
  if (k.includes("hardware") || k.includes("cpu") || k.includes("gpu") || k.includes("ram") || k.includes("m1"))
    return "hardware";
  if (k.includes("red") || k.includes("network") || k.includes("wifi") || k.includes("mesh") || k.includes("storage") || k.includes("sync"))
    return "red";
  if (k.includes("imagin") || k.includes("dream") || k.includes("sueñ") || k.includes("swarm") || k.includes("director") || k.includes("rama") || k.includes("branch"))
    return "imaginacion";
  return "general";
}

/* ── Clases de tono basadas en tokens de diseño (sin hex sueltos) ───────── */

export type ToneClass =
  | "cyan"
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "indigo"
  | "fuchsia"
  | "neutral";

/** Clase CSS de tono para badges/estados (usa tokens `--aw-*` / Trinity). */
export function toneForRealMode(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  switch (code) {
    case "bitnet-native":
      return "cyan";
    case "ollama":
      return "emerald";
    case "templates":
      return "amber";
    default:
      return "neutral";
  }
}

export function toneForOperationMode(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  switch (code) {
    case "always_on":
      return "emerald";
    case "scheduled":
      return "cyan";
    case "on_demand":
      return "violet";
    case "paused":
      return "amber";
    default:
      return "neutral";
  }
}

export function toneForPermissionLevel(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  switch (code) {
    case "autonomous_sovereign":
      return "fuchsia";
    case "auto_apply_safe":
      return "emerald";
    case "auto_apply_minor":
      return "cyan";
    case "always_ask":
      return "violet";
    default:
      return "neutral";
  }
}

export function toneForStatus(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  switch (code) {
    case "applied":
    case "done":
    case "active":
    case "running":
      return "emerald";
    case "pending":
    case "in_progress":
      return "cyan";
    case "paused":
    case "idle":
    case "auto_paused_by_limit":
      return "amber";
    case "discarded":
    case "rejected":
      return "rose";
    default:
      return "neutral";
  }
}

export function toneForGeneratedBy(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  switch (code) {
    case "llm":
      return "emerald";
    case "template":
      return "amber";
    default:
      return "neutral";
  }
}

export function toneForProcessKind(code: string | null | undefined): ToneClass {
  if (!code) return "neutral";
  const k = code.toLowerCase();
  if (k.includes("imagin") || k.includes("dream") || k.includes("sueñ")) return "fuchsia";
  if (k.includes("swarm") || k.includes("director")) return "violet";
  if (k.includes("learn")) return "indigo";
  if (k.includes("auth") || k.includes("permission")) return "emerald";
  if (k.includes("sensor") || k.includes("clima") || k.includes("weather")) return "cyan";
  if (k.includes("hardware") || k.includes("cpu") || k.includes("storage")) return "amber";
  if (k.includes("cognition")) return "fuchsia";
  return "neutral";
}

export function toneForSeverity(code: string | null | undefined): ToneClass {
  if (!code) return "cyan";
  switch (code.toLowerCase()) {
    case "error":
    case "critical":
      return "rose";
    case "warning":
      return "amber";
    case "success":
      return "emerald";
    case "suggestion":
      return "violet";
    case "info":
    default:
      return "cyan";
  }
}

/** Clase Tailwind completa para badge usando el tono. */
export function badgeClassForTone(tone: ToneClass): string {
  const base = "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium leading-none";
  const tones: Record<ToneClass, string> = {
    cyan: "border-cyan-400/40 bg-cyan-500/10 text-cyan-100",
    emerald: "border-emerald-400/40 bg-emerald-500/15 text-emerald-100",
    amber: "border-amber-400/40 bg-amber-500/15 text-amber-100",
    rose: "border-rose-400/40 bg-rose-500/15 text-rose-100",
    violet: "border-violet-400/40 bg-violet-500/15 text-violet-100",
    indigo: "border-indigo-400/40 bg-indigo-500/15 text-indigo-100",
    fuchsia: "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-100",
    neutral: "border-white/15 bg-white/[0.04] text-white/60",
  };
  return `${base} ${tones[tone]}`;
}

/* ── Helpers compuestos para la UI ─────────────────────────────────────── */

export interface TranslatedRealMode {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  isReal: boolean;
  isBitnet: boolean;
}

export function translateRealMode(code: string | null | undefined): TranslatedRealMode {
  const label = labelRealMode(code);
  const tone = toneForRealMode(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    isReal: code === "bitnet-native" || code === "ollama",
    isBitnet: code === "bitnet-native",
  };
}

export interface TranslatedOperationMode {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  isActive: boolean;
}

export function translateOperationMode(code: string | null | undefined): TranslatedOperationMode {
  const label = labelOperationMode(code);
  const tone = toneForOperationMode(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    isActive: code === "always_on" || code === "scheduled" || code === "on_demand",
  };
}

export interface TranslatedPermissionLevel {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  isAutonomous: boolean;
  isAutoApply: boolean;
}

export function translatePermissionLevel(code: string | null | undefined): TranslatedPermissionLevel {
  const label = labelPermissionLevel(code);
  const tone = toneForPermissionLevel(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    isAutonomous: code === "autonomous_sovereign",
    isAutoApply: code === "auto_apply_minor" || code === "auto_apply_safe",
  };
}

export interface TranslatedStatus {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  isPositive: boolean;
  isNegative: boolean;
  isPending: boolean;
}

export function translateStatus(code: string | null | undefined): TranslatedStatus {
  const label = labelStatus(code);
  const tone = toneForStatus(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    isPositive: code === "applied" || code === "done" || code === "active" || code === "running",
    isNegative: code === "discarded" || code === "rejected",
    isPending: code === "pending" || code === "in_progress",
  };
}

export interface TranslatedGeneratedBy {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  isReal: boolean;
}

export function translateGeneratedBy(code: string | null | undefined): TranslatedGeneratedBy {
  const label = labelGeneratedBy(code);
  const tone = toneForGeneratedBy(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    isReal: code === "llm",
  };
}

export interface TranslatedProcessKind {
  label: string;
  tone: ToneClass;
  badgeClass: string;
  category: S158Category;
}

export function translateProcessKind(code: string | null | undefined): TranslatedProcessKind {
  const label = labelProcessKind(code);
  const tone = toneForProcessKind(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
    category: categoryForProcessKind(code),
  };
}

export interface TranslatedSeverity {
  label: string;
  tone: ToneClass;
  badgeClass: string;
}

export function translateSeverity(code: string | null | undefined): TranslatedSeverity {
  const label = labelSeverity(code);
  const tone = toneForSeverity(code);
  return {
    label,
    tone,
    badgeClass: badgeClassForTone(tone),
  };
}