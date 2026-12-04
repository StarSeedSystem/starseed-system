/**
 * StarSeed OS — App Generator (Astraura)
 *
 * Núcleo del "Estudio de Apps con IA": un proyecto virtual multi-archivo
 * (árbol de archivos, formatos, folders) que Astraura genera y refina con IA,
 * con vista previa en vivo (iframe srcdoc), edición, exportación y guardado en
 * Supabase. Pensado para ser, dentro del navegador, lo más parecido posible a
 * Cursor / Claude Code / Antigravity: generar apps con IA, con libertad de
 * archivos, conexiones y plugins — siendo honestos sobre los límites del
 * preview client-side (HTML/CSS/JS + React vía CDN; no es un IDE de servidor ni
 * un deploy real: exporta para ejecutar donde quieras).
 *
 * SSR-safe: ninguna referencia a `window` a nivel de módulo. Las descargas y la
 * vista previa se construyen bajo demanda en el cliente.
 */

import { createClient } from "@/utils/supabase/client";
import { chat } from "@/ai/client/chat";
import type { ChatMessage } from "@/ai/providers/types";
import { runOnServer, type RunResult } from "@/lib/brains/runtime";
import type { BrainServer } from "@/lib/brains/brains";
import {
  requisitosNativos as requisitosNativosDestino,
  planBama as planBamaDestino,
  type EntornoNativo,
  type RequisitosNativos,
  type PaquetePlanBama,
  type AppParaPlan,
} from "./destino-nativo";

const ENTORNO_POR_DEFECTO: EntornoNativo = {
  so: "macOS",
  versionSo: "26",
  xcode: null,
  swift: "6.0",
  discoLibreGb: 10,
};

/**
 * Requisitos por defecto para apps nativas (compatibilidad con AppMeta).
 * Devuelve los requisitos mínimos en el formato legacy.
 */
export function requisitosNativos() {
  return {
    xcode: true,
    swift: "6.2",
    swiftUI: true,
    swiftData: true,
    macOS: "26",
  };
}

function requisitosNativosPorDefecto() {
  return requisitosNativos();
}

// ────────────────────────────────────────────────────────────────────────────
// Tipos
// ────────────────────────────────────────────────────────────────────────────

export interface AppFile {
  /** Ruta relativa dentro del proyecto, p.ej. "index.html" o "css/app.css". */
  path: string;
  /** Contenido textual del archivo. */
  content: string;
  /** Lenguaje/formato (html, css, js, jsx, ts, json, md, txt, ...). */
  language: string;
}

export interface GeneratedApp {
  id: string;
  owner: string | null;
  name: string;
  files: AppFile[];
  meta: AppMeta;
  shared: boolean;
  destino?: AppDestino;
  created_at?: string;
  updated_at?: string;
}

export type AppDestino = "nativa-macos" | "web";

export const DESTINOS_APP: readonly AppDestino[] = ["nativa-macos", "web"] as const;

export const NOMBRE_DESTINO: Record<AppDestino, string> = {
  "nativa-macos": "Nativa · macOS (BAMA)",
  web: "Web",
};

export interface AppMeta {
  /** Última descripción/idea con la que se generó o refinó la app. */
  spec?: string;
  /** Notas que devuelve el modelo al generar. */
  notes?: string;
  /** Plugins / integraciones que el usuario quiere conectar (editable). */
  plugins?: string[];
  /** Conexiones declaradas (APIs, datos, servicios). */
  connections?: string[];
  /** Requisitos para apps nativas (macOS, iOS, etc.). */
  requisitosNativos?: {
    xcode: boolean;
    swift: string;
    swiftUI: boolean;
    swiftData: boolean;
    macOS: string;
    [k: string]: unknown;
  };
  /** Cualquier extra. */
  [k: string]: unknown;
}

export interface GenerateResult {
  files: AppFile[];
  notes: string;
}

export interface PublishRef {
  kind: "generated_app";
  id: string;
  name: string;
  fileCount: number;
  shared: boolean;
}

// ────────────────────────────────────────────────────────────────────────────
// Utilidades de lenguaje / formato
// ────────────────────────────────────────────────────────────────────────────

const EXT_LANG: Record<string, string> = {
  html: "html",
  htm: "html",
  css: "css",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  json: "json",
  md: "markdown",
  markdown: "markdown",
  txt: "text",
  svg: "svg",
  xml: "xml",
  yml: "yaml",
  yaml: "yaml",
};

export function languageForPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return EXT_LANG[ext] ?? "text";
}

export function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

function uid(): string {
  // SSR-safe id (no crypto requerido).
  return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).toLowerCase();
}

// ────────────────────────────────────────────────────────────────────────────
// Plantilla base + creación de proyectos
// ────────────────────────────────────────────────────────────────────────────

const STARTER_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mi app</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      display: grid; place-items: center; min-height: 100vh;
      background: radial-gradient(circle at 30% 20%, #1e293b, #0f172a);
      color: #e2e8f0;
    }
    .card {
      padding: 2rem 2.5rem; border-radius: 18px;
      background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12);
      box-shadow: 0 20px 60px rgba(0,0,0,0.35); text-align: center; max-width: 28rem;
    }
    h1 { margin: 0 0 .5rem; font-size: 1.5rem; }
    p { margin: 0; color: #94a3b8; }
    button {
      margin-top: 1.25rem; padding: .6rem 1.2rem; border: 0; border-radius: 10px;
      background: linear-gradient(135deg, #6366f1, #a855f7); color: white;
      font-weight: 600; cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Hola desde StarSeed</h1>
    <p>Describe tu app arriba y pulsa <b>Generar</b>. Astraura programa contigo.</p>
    <button onclick="this.textContent='✦ ' + new Date().toLocaleTimeString()">Probar</button>
  </div>
</body>
</html>`;

export function newApp(name = "Nueva app", owner: string | null = null, destino?: AppDestino): GeneratedApp {
  return {
    id: uid(),
    owner,
    name,
    files: [{ path: "index.html", content: STARTER_HTML, language: "html" }],
    meta: { spec: "", notes: "", plugins: [], connections: [], requisitosNativos: destino === "nativa-macos" ? requisitosNativosPorDefecto() : undefined },
    shared: false,
    destino,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Operaciones sobre archivos (puras)
// ────────────────────────────────────────────────────────────────────────────

export function editFile(files: AppFile[], path: string, content: string): AppFile[] {
  return files.map((f) => (f.path === path ? { ...f, content } : f));
}

export function addFile(files: AppFile[], path: string, content = ""): AppFile[] {
  const clean = path.trim().replace(/^\/+/, "");
  if (!clean) return files;
  if (files.some((f) => f.path === clean)) return files; // no duplicar
  return [...files, { path: clean, content, language: languageForPath(clean) }];
}

export function removeFile(files: AppFile[], path: string): AppFile[] {
  return files.filter((f) => f.path !== path);
}

export function renameFile(files: AppFile[], from: string, to: string): AppFile[] {
  const clean = to.trim().replace(/^\/+/, "");
  if (!clean || from === clean) return files;
  if (files.some((f) => f.path === clean)) return files;
  return files.map((f) =>
    f.path === from ? { ...f, path: clean, language: languageForPath(clean) } : f,
  );
}

function findFile(files: AppFile[], path: string): AppFile | undefined {
  return files.find((f) => f.path === path);
}

// ────────────────────────────────────────────────────────────────────────────
// Prompt de generación + parseo tolerante
// ────────────────────────────────────────────────────────────────────────────

/**
 * Construye la instrucción para el modelo. Le pedimos SIEMPRE devolver un único
 * objeto JSON `{ "files": [{path, content, language}], "notes": "" }` para una
 * app web pequeña y autocontenida. Preferimos un `index.html` único con CSS/JS
 * inline (o React + Babel vía CDN para apps React), o pocos archivos. Se permite
 * CDN (cdnjs / unpkg). El preview corre client-side, así que nada de backend.
 */
export function genPrompt(spec: string, files: AppFile[] = []): ChatMessage[] {
  const hasFiles = files.length > 0;
  const ctx = hasFiles
    ? "\n\nARCHIVOS ACTUALES DEL PROYECTO (refina/edita sobre estos; devuelve el conjunto completo y final de archivos, no diffs):\n" +
      files
        .map((f) => `--- ${f.path} (${f.language}) ---\n${truncate(f.content, 6000)}`)
        .join("\n\n")
    : "";

  const system =
    "Eres Astraura, la IA que programa apps web junto a la persona dentro de StarSeed OS " +
    "(un estudio en el navegador estilo Cursor / Claude Code). Generas APLICACIONES WEB PEQUEÑAS, " +
    "COMPLETAS y AUTOCONTENIDAS que deben funcionar en un iframe sin backend.\n\n" +
    "REGLAS DE SALIDA — OBLIGATORIO:\n" +
    "1) Responde EXCLUSIVAMENTE con UN objeto JSON válido. Sin texto antes ni después, sin markdown, sin ```.\n" +
    '2) Forma EXACTA: {"files":[{"path":"index.html","content":"...","language":"html"}],"notes":"explicación breve en español"}.\n' +
    '3) "content" es el archivo COMPLETO como string (escapa comillas y saltos de línea correctamente en JSON).\n' +
    "4) PREFIERE un único index.html con CSS y JS inline. Si necesitas varios archivos, usa rutas relativas " +
    "(p.ej. css/app.css, js/app.js) y enlázalos desde index.html con <link>/<script src>.\n" +
    "5) Para apps React: UN solo index.html con React + ReactDOM + Babel Standalone vía CDN (unpkg/cdnjs) y " +
    'un <script type="text/babel"> con el componente. NO uses imports de npm ni bundlers.\n' +
    "6) Nada de procesos de servidor, Node, ni fetch a APIs privadas. CDN público permitido (cdnjs, unpkg).\n" +
    "7) Diseño limpio, responsive, con buen contraste. Comenta el código lo justo.\n" +
    "8) Si refinas un proyecto existente, MANTÉN lo que funciona y aplica solo lo pedido, devolviendo TODOS los archivos.";

  const user =
    `Crea (o refina) esta app web:\n\n"${spec.trim() || "una app de demostración simple y bonita"}"` +
    ctx +
    "\n\nDevuelve ahora SOLO el JSON con los archivos finales.";

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "\n/* …truncado… */" : s;
}

/**
 * Extrae y parsea el JSON `{files, notes}` de una respuesta que puede venir con
 * ruido: fences ```json, texto antes/después, o el objeto directamente.
 */
export function parseGenerated(raw: string): GenerateResult {
  const text = (raw ?? "").trim();
  let jsonStr = text;

  // 1) Quitar fences ```...```
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    jsonStr = fence[1].trim();
  } else {
    // 2) Recortar al primer { … último } (heurística simple).
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first !== -1 && last !== -1 && last > first) {
      jsonStr = text.slice(first, last + 1);
    }
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    // 3) Reintento: limpieza mínima (comas finales, BOM).
    try {
      const repaired = jsonStr.replace(/,\s*([}\]])/g, "$1").replace(/^﻿/, "");
      parsed = JSON.parse(repaired);
    } catch {
      parsed = null;
    }
  }

  if (!parsed || !Array.isArray(parsed.files)) {
    // 4) Fallback honesto: si no hubo JSON usable pero hay HTML, lo envolvemos.
    if (/<html|<!doctype|<body|<div/i.test(text)) {
      return {
        files: [{ path: "index.html", content: text, language: "html" }],
        notes:
          "El modelo no devolvió JSON válido; se usó la respuesta como index.html. Pídele a Astraura que reformatee si hace falta.",
      };
    }
    throw new Error(
      "No pude interpretar la respuesta del modelo como un proyecto de archivos. Intenta de nuevo o reformula la idea.",
    );
  }

  const files: AppFile[] = (parsed.files as any[])
    .filter((f) => f && typeof f.path === "string" && typeof f.content === "string")
    .map((f) => ({
      path: String(f.path).trim().replace(/^\/+/, ""),
      content: String(f.content),
      language:
        typeof f.language === "string" && f.language
          ? f.language
          : languageForPath(String(f.path)),
    }));

  if (!files.length) {
    throw new Error("El modelo devolvió un proyecto sin archivos válidos.");
  }

  return { files, notes: typeof parsed.notes === "string" ? parsed.notes : "" };
}

// ────────────────────────────────────────────────────────────────────────────
// Generación con IA (mismo patrón chat() que el resto de la app)
// ────────────────────────────────────────────────────────────────────────────

export interface GenerateOptions {
  signal?: AbortSignal;
  onChunk?: (delta: string) => void;
}

/**
 * Llama al modelo con `genPrompt` y devuelve `{files, notes}`. Tolerante a JSON
 * ruidoso. `currentFiles` permite refinar (Refinar) usando el proyecto actual
 * como contexto.
 */
export async function generate(
  spec: string,
  currentFiles: AppFile[] = [],
  opts: GenerateOptions = {},
): Promise<GenerateResult> {
  const messages = genPrompt(spec, currentFiles);
  const r = await chat({
    messages,
    temperature: 0.3,
    signal: opts.signal,
    onChunk: opts.onChunk,
  });
  return parseGenerated(r.text);
}

// ────────────────────────────────────────────────────────────────────────────
// Construcción del preview (srcdoc para iframe)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Produce el HTML (string) para `iframe.srcdoc`.
 *  - Si hay un index.html (o cualquier *.html), inyecta inline el contenido de
 *    los <link rel="stylesheet" href="..."> y <script src="..."> que apunten a
 *    otros archivos del proyecto (resolución simple por ruta).
 *  - Si no hay HTML, envuelve el par JS/CSS encontrado en una página mínima.
 */
export function buildPreview(files: AppFile[]): string {
  if (!files.length) {
    return "<!doctype html><meta charset='utf-8'><body style='font-family:system-ui;color:#94a3b8;background:#0f172a;display:grid;place-items:center;height:100vh;margin:0'>Proyecto vacío — genera o crea un archivo.</body>";
  }

  const htmlFile =
    findFile(files, "index.html") || files.find((f) => f.path.toLowerCase().endsWith(".html"));

  if (htmlFile) {
    return inlineHtml(htmlFile.content, files);
  }

  // Sin HTML: ensamblar CSS + JS en una página mínima.
  const css = files
    .filter((f) => f.path.toLowerCase().endsWith(".css"))
    .map((f) => f.content)
    .join("\n\n");
  const js = files
    .filter((f) => /\.(js|mjs|jsx)$/i.test(f.path))
    .map((f) => f.content)
    .join("\n\n");

  return (
    "<!doctype html><html><head><meta charset='utf-8'>" +
    "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
    (css ? `<style>\n${css}\n</style>` : "") +
    "</head><body>" +
    (js ? `<script>\n${js}\n</script>` : "") +
    "</body></html>"
  );
}

/** Normaliza una ruta href/src relativa para casarla con f.path. */
function normalizeRef(ref: string): string {
  return ref
    .trim()
    .replace(/^\.?\//, "") // ./x  ó /x  -> x
    .replace(/[?#].*$/, "") // quita query/hash
    .replace(/^\/+/, "");
}

function inlineHtml(html: string, files: AppFile[]): string {
  let out = html;

  // Inline de <link rel="stylesheet" href="archivo.css"> (rutas locales).
  out = out.replace(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi, (full, href: string) => {
    if (/^(https?:)?\/\//i.test(href) || href.startsWith("data:")) return full; // CDN/externo
    const target = files.find((f) => normalizeRef(f.path) === normalizeRef(href));
    if (target && /stylesheet/i.test(full)) {
      return `<style data-from="${escapeAttr(href)}">\n${target.content}\n</style>`;
    }
    return full;
  });

  // Inline de <script src="archivo.js"> (rutas locales). Conserva type (p.ej. text/babel).
  out = out.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (full, pre: string, src: string, post: string) => {
      if (/^(https?:)?\/\//i.test(src) || src.startsWith("data:")) return full; // CDN/externo
      const target = files.find((f) => normalizeRef(f.path) === normalizeRef(src));
      if (!target) return full;
      const attrs = `${pre} ${post}`.replace(/\s+/g, " ").trim();
      const typeMatch = attrs.match(/type\s*=\s*["']([^"']+)["']/i);
      const typeAttr = typeMatch ? ` type="${escapeAttr(typeMatch[1])}"` : "";
      return `<script${typeAttr} data-from="${escapeAttr(src)}">\n${target.content}\n</script>`;
    },
  );

  return out;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

// ────────────────────────────────────────────────────────────────────────────
// CRUD en Supabase (tabla generated_apps)
// ────────────────────────────────────────────────────────────────────────────

const TABLE = "generated_apps";

async function currentOwner(): Promise<string | null> {
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

/** Lista las apps del usuario (más recientes primero). */
export async function listApps(): Promise<GeneratedApp[]> {
  const supabase = createClient();
  const owner = await currentOwner();
  let q = supabase.from(TABLE).select("*").order("updated_at", { ascending: false });
  if (owner) q = q.eq("owner", owner);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(normalizeRow);
}

/** Carga una app por id. */
export async function getApp(id: string): Promise<GeneratedApp | null> {
  const supabase = createClient();
  const { data, error } = await supabase.from(TABLE).select("*").eq("id", id).single();
  if (error) {
    if ((error as any).code === "PGRST116") return null; // no rows
    throw error;
  }
  return data ? normalizeRow(data) : null;
}

/** Inserta o actualiza (upsert) una app y devuelve la versión persistida. */
export async function saveApp(app: GeneratedApp): Promise<GeneratedApp> {
  const supabase = createClient();
  const owner = app.owner ?? (await currentOwner());
  const now = new Date().toISOString();

  const row = {
    id: app.id,
    owner,
    name: app.name || "App sin título",
    files: app.files,
    meta: app.meta ?? {},
    shared: !!app.shared,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from(TABLE)
    .upsert(row, { onConflict: "id" })
    .select("*")
    .single();

  if (error) throw error;
  return normalizeRow(data);
}

/** Borra una app por id. */
export async function deleteApp(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from(TABLE).delete().eq("id", id);
  if (error) throw error;
}

function normalizeRow(row: any): GeneratedApp {
  const files: AppFile[] = Array.isArray(row?.files)
    ? row.files
        .filter((f: any) => f && typeof f.path === "string")
        .map((f: any) => ({
          path: f.path,
          content: typeof f.content === "string" ? f.content : "",
          language:
            typeof f.language === "string" && f.language ? f.language : languageForPath(f.path),
        }))
    : [];
  return {
    id: String(row?.id ?? uid()),
    owner: row?.owner ?? null,
    name: row?.name ?? "App sin título",
    files,
    meta: (row?.meta && typeof row.meta === "object" ? row.meta : {}) as AppMeta,
    shared: !!row?.shared,
    created_at: row?.created_at,
    updated_at: row?.updated_at,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Exportación + referencia para publicar
// ────────────────────────────────────────────────────────────────────────────

/** Descarga un blob como archivo (cliente). SSR-guard incluido. */
function download(filename: string, content: string, mime = "text/plain") {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFilename(name: string, fallback = "app"): string {
  const base = (name || fallback)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || fallback;
}

/**
 * Exporta la app:
 *  - Si es de un solo archivo HTML (resuelto/inline), descarga un index.html
 *    combinado y listo para abrir en cualquier navegador.
 *  - Si tiene varios archivos, descarga un bundle .json (todos los archivos) +
 *    cada archivo por separado.
 */
export function exportApp(app: GeneratedApp): void {
  const slug = safeFilename(app.name);
  const htmlFiles = app.files.filter((f) => f.path.toLowerCase().endsWith(".html"));
  const isSingleFile =
    app.files.length === 1 ||
    (htmlFiles.length === 1 && app.files.every((f) => f.path.toLowerCase().endsWith(".html")));

  if (isSingleFile && htmlFiles.length >= 1) {
    // index.html combinado (con assets locales inyectados inline).
    const combined = buildPreview(app.files);
    download(`${slug || "index"}.html`, combined, "text/html");
    return;
  }

  // Bundle JSON + cada archivo.
  const bundle = {
    name: app.name,
    meta: app.meta ?? {},
    files: app.files,
    exportedAt: new Date().toISOString(),
  };
  download(`${slug}-bundle.json`, JSON.stringify(bundle, null, 2), "application/json");
  for (const f of app.files) {
    download(basename(f.path), f.content, "text/plain");
  }
}

/** Referencia ligera para adjuntar a un post o al canvas. */
export function publishRef(app: GeneratedApp): PublishRef {
  return {
    kind: "generated_app",
    id: app.id,
    name: app.name,
    fileCount: app.files.length,
    shared: !!app.shared,
  };
}


// ────────────────────────────────────────────────────────────────────────────
// Despliegue en la red + ejecución en cerebro + referencia para adjuntar
// ────────────────────────────────────────────────────────────────────────────

/** Referencia de una app para adjuntar a una publicación o a la pizarra. */
export interface AppShareRef {
  type: "app";
  appId: string;
  name: string;
  /** Ruta interna donde la app se EJECUTA dentro de StarSeed. */
  url: string;
}

export interface DeployResult {
  ok: boolean;
  /** Ruta de la app en la red (cuando ok). */
  url?: string;
  /** Mensaje de error amable (cuando !ok). */
  error?: string;
}

export interface RunOnBrainResult {
  ok: boolean;
  /** Resultado devuelto por el servidor del cerebro (cuando ok). */
  result?: unknown;
  /** Mensaje de error amable (cuando !ok). */
  error?: string;
}

/** Tarea de hospedaje que se envía al servidor de cerebro. */
export interface HostAppTask {
  kind: "host_app";
  name: string;
  /** HTML autocontenido (vista previa construida con buildPreview). */
  html: string;
}

/**
 * Despliega la app EN LA RED de StarSeed: marca `shared = true` en la fila de
 * `generated_apps` (para que cualquiera con el enlace pueda abrirla, según RLS)
 * y devuelve la ruta interna donde la app se EJECUTA dentro de StarSeed
 * (`/app/{id}`). El destino real de "deploy en red" es esa ruta, que monta la
 * app en un iframe a pantalla completa.
 */
export async function deployApp(appId: string): Promise<DeployResult> {
  const supabase = createClient();
  try {
    const { error } = await supabase
      .from(TABLE)
      .update({ shared: true, updated_at: new Date().toISOString() })
      .eq("id", appId);
    if (error) return { ok: false, error: error.message };
    return { ok: true, url: `/app/${appId}` };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "No se pudo desplegar la app." };
  }
}

/**
 * Ejecuta la app en un servidor de cerebro. Construye el HTML autocontenido con
 * `buildPreview(app.files)` y lo envía a la runtime de cerebros mediante
 * `runOnServer`, con una tarea `{ kind:'host_app', name, html }`.
 *
 * Honestidad: el servidor del cerebro decide qué hace con la app (nuestro
 * servidor de referencia local_brain.py simplemente la acusa/registra). El
 * hospedaje REAL y ejecutable dentro de la red es la ruta `/app/{id}`.
 */
export async function runOnBrain(
  app: GeneratedApp,
  server: BrainServer,
  accountId?: string | null,
): Promise<RunOnBrainResult> {
  try {
    const html = buildPreview(app.files);
    const task: HostAppTask = { kind: "host_app", name: app.name, html };
    // runOnServer espera `task: string` → serializamos la tarea estructurada.
    const r: RunResult = await runOnServer(server, JSON.stringify(task), { name: app.name }, accountId);
    if (r.ok) return { ok: true, result: r.result };
    return { ok: false, error: r.error || "El servidor del cerebro no pudo procesar la app." };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "No se pudo ejecutar en el cerebro." };
  }
}

/**
 * Referencia ligera de la app para adjuntar a una publicación o a un canvas.
 * Apunta a la ruta interna donde la app se ejecuta (`/app/{id}`).
 */
export function appShareRef(app: GeneratedApp): AppShareRef {
  return {
    type: "app",
    appId: app.id,
    name: app.name,
    url: `/app/${app.id}`,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Destino nativa-macos (BAMA)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Convierte una GeneratedApp a AppParaPlan para usar con planBama de destino-nativo.
 */
function appParaPlan(app: GeneratedApp): AppParaPlan {
  return {
    name: app.name,
    files: app.files.map((f) => ({ path: f.path, content: f.content, language: f.language })),
    meta: {
      spec: app.meta.spec,
      notes: app.meta.notes,
      plugins: app.meta.plugins,
      connections: app.meta.connections,
    },
  };
}

/**
 * Genera el plan BAMA como paquete de datos estructurado (PaquetePlanBama).
 * Usa la implementación de destino-nativo.ts.
 */
export function generarPlanBama(app: GeneratedApp): PaquetePlanBama {
  return planBamaDestino(appParaPlan(app));
}

/**
 * Convierte el PaquetePlanBama a formato markdown (formato legacy para compatibilidad).
 */
export function planBamaAMarkdown(
  plan: PaquetePlanBama,
  plugins?: string[],
  connections?: string[],
  notes?: string
): string {
  const req = requisitosNativos();
  return `Plan de app nativa macOS (BAMA) para ${plan.app}:

1. Requisitos:
   - Xcode ${req.swift} o superior
   - macOS ${req.macOS} o superior
   - Swift ${req.swift}
   - SwiftUI: ${req.swiftUI ? "Sí" : "No"}
   - SwiftData: ${req.swiftData ? "Sí" : "No"}

2. Estructura del proyecto:
   - ${plan.archivos.total} archivos totales
   - ${plan.archivos.swift.length} archivos Swift

3. Notas:
   ${notes?.trim() || "Ninguna nota adicional"}

4. Plugins:
   ${plugins?.join(", ") || "Ninguno"}

5. Conexiones:
   ${connections?.join(", ") || "Ninguna"}

6. Destino: nativa-macos

---
Plan generado por StarSeed OS · Estudio de Apps con IA
Guárdalo como proyecto en la Librería (no se construye hasta que haya Xcode disponible).
`;
}

/**
 * Genera el plan BAMA en formato markdown (compatibilidad con código existente).
 * Usa la implementación de destino-nativo.ts internamente.
 */
export function planBama(app: GeneratedApp): string {
  const plan = generarPlanBama(app);
  return planBamaAMarkdown(plan, app.meta.plugins, app.meta.connections, app.meta.notes);
}

/**
 * Crea un paquete de proyecto de Librería (kind: "project") a partir del plan BAMA.
 * Este paquete se puede guardar en la Librería del usuario (starseed.library.mine.v1)
 * cuando falta Xcode para construir la app nativa.
 */
export function crearProyectoBibliotecaBama(app: GeneratedApp, entorno: EntornoNativo): LibraryPackageBama {
  const req = requisitosNativosDestino(entorno);
  const plan = generarPlanBama(app);

  return {
    id: `bama-${app.id}-${Date.now()}`,
    kind: "project",
    name: `${app.name} (BAMA)`,
    description: `Plan de app nativa macOS generado con BAMA. ${req.puedeConstruir ? "Listo para construir." : `Faltan: ${req.faltan.join(", ")}. Solo planificación.`}`,
    icon: "hammer",
    tags: ["bama", "native", "macos", "swiftui", "swiftdata", "ola-1104"],
    version: "1.0.0",
    author: "StarSeed OS",
    sourceRepoId: "starseed-os",
    free: true,
    payload: {
      route: "/appgen",
      planBama: plan,
      requisitos: req,
      appId: app.id,
      appName: app.name,
    },
    comingSoon: !req.puedeConstruir,
  };
}

/**
 * Paquete de proyecto BAMA para la Librería.
 */
export interface LibraryPackageBama {
  id: string;
  kind: "project";
  name: string;
  description: string;
  icon: string;
  tags: string[];
  version: string;
  author: string;
  sourceRepoId: string;
  free: boolean;
  payload: {
    route: string;
    planBama: PaquetePlanBama;
    requisitos: RequisitosNativos;
    appId: string;
    appName: string;
  };
  comingSoon?: boolean;
}

/**
 * Genera la app con un destino específico (ej: "nativa-macos").
 * Si el destino es "nativa-macos", añade el plan BAMA como archivo PLAN-BAMA.md.
 */
export async function generateWithDestino(
  spec: string,
  currentFiles: AppFile[] = [],
  opts: GenerateOptions = {},
  destino?: AppDestino,
): Promise<GenerateResult> {
  const messages = genPrompt(spec, currentFiles);
  const r = await chat({
    messages,
    temperature: 0.3,
    signal: opts.signal,
    onChunk: opts.onChunk,
  });
  const result = parseGenerated(r.text);

  if (destino === "nativa-macos") {
    const tempApp: GeneratedApp = {
      id: "temp",
      owner: null,
      name: "App nativa",
      files: result.files,
      meta: {
        spec,
        notes: result.notes,
        plugins: [],
        connections: [],
        requisitosNativos: requisitosNativosPorDefecto(),
      },
      shared: false,
    };
    result.files.push({
      path: "PLAN-BAMA.md",
      content: planBama(tempApp),
      language: "markdown",
    });
  }

  return result;
}

/**
 * Genera la app con destino nativa-macos y devuelve el plan BAMA estructurado
 * junto con la información de si se puede construir o solo planificar.
 * Si no se puede construir, el plan se prepara como proyecto de Librería.
 */
export async function generateNativaMacos(
  spec: string,
  currentFiles: AppFile[] = [],
  opts: GenerateOptions = {},
  entorno: EntornoNativo = ENTORNO_POR_DEFECTO,
): Promise<{
  result: GenerateResult;
  requisitos: RequisitosNativos;
  plan: PaquetePlanBama;
  proyectoBiblioteca?: LibraryPackageBama;
}> {
  const result = await generateWithDestino(spec, currentFiles, opts, "nativa-macos");
  const tempApp: GeneratedApp = {
    id: "temp",
    owner: null,
    name: "App nativa",
    files: result.files,
    meta: {
      spec,
      notes: result.notes,
      plugins: [],
      connections: [],
      requisitosNativos: requisitosNativosPorDefecto(),
    },
    shared: false,
    destino: "nativa-macos",
  };
  const requisitos = requisitosNativosDestino(entorno);
  const plan = generarPlanBama(tempApp);

  let proyectoBiblioteca: LibraryPackageBama | undefined;
  if (!requisitos.puedeConstruir) {
    proyectoBiblioteca = crearProyectoBibliotecaBama(tempApp, entorno);
  }

  return { result, requisitos, plan, proyectoBiblioteca };
}
