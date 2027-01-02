"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ASTRAURA · ACCESO A INTERNET (WEB) — auto-selección gratis/local-primero
 * ---------------------------------------------------------------------------
 * Da a Aurora la capacidad HONESTA de leer/traer páginas web usando
 * herramientas OPEN SOURCE, priorizando lo GRATIS/LOCAL/OSS y dejando lo de
 * clave (Firecrawl) como última opción. Auto-selecciona el mejor proveedor
 * DISPONIBLE por tarea/contexto (Comunismo de Abundancia · §3 metagenesis.md;
 * Ciberdelia: tecnología para expandir la conciencia, nunca para vigilar).
 *
 * HONESTIDAD RADICAL: Aurora en el navegador NO puede scrapear la web por sí
 * sola (CORS/anti-bot). Necesita que el usuario tenga corriendo un proveedor
 * (Crawl4AI/DeepCrawl/WebHarvest/Universal Scraper en local o self-host) o una
 * clave (Firecrawl). Si no hay NINGUNO configurado, la selección devuelve null
 * y Aurora pide al usuario que pegue la URL/el contenido (sin fingir que
 * navega). Toda la lógica es pura + SSR-safe: sin `window` degrada a "sin
 * proveedor" y Aurora sigue funcionando igual.
 *
 * Herramientas (URLs reales verificadas):
 *   · Crawl4AI       — https://github.com/unclecode/crawl4ai   (Python, LOCAL, OSS)
 *   · Obscura        — https://github.com/h4ckf0r0day/obscura (navegador headless en Rust, LOCAL, Apache-2.0)
 *   · DeepCrawl      — https://github.com/lumpinif/deepcrawl   (edge OSS: markdown + árbol de enlaces)
 *   · WebHarvest     — scraper OSS self-host (formatos agent-friendly, sortea anti-bot)
 *   · Universal Scraper — Python ligero (Cloudscraper + Selenium), export JSON/CSV (LOCAL, OSS)
 *   · Scrapling      — https://github.com/D4Vinci/Scrapling    (selectores auto-reparables + stealth, LOCAL, OSS)
 *   · Maxun          — https://github.com/getmaxun/maxun       (robots no-code, self-host, OSS)
 *   · Perplexica     — https://github.com/ItzCrazyKns/Vane     (renombrado "Vane"; IA + citas, self-host, OSS)
 *   · Firecrawl      — https://www.firecrawl.dev               (SOLO con clave; nunca por defecto)
 *
 * Persistencia (localStorage, soberana; SSR-safe y defensiva):
 *   · `starseed.astraura.webaccess.v1` → { [providerId]: { endpoint?, key? } }
 *     Los OSS/locales se activan pegando su `endpoint` (URL del servicio); el
 *     de clave (Firecrawl) se activa pegando su `key`.
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** Clase de proveedor de acceso web (transparencia sobre dónde corre). */
export type WebAccessKind = "local" | "oss-selfhost" | "keyed";

/** Un proveedor de acceso a internet que Aurora puede usar. */
export interface WebAccessProvider {
  /** Id estable (starseed.astraura.webaccess). */
  id: string;
  /** Etiqueta legible para el cerebro y los ajustes. */
  label: string;
  /** Dónde corre: local (tu equipo), self-host OSS, o de clave (nube). */
  kind: WebAccessKind;
  /** Repositorio OSS de referencia (si aplica). */
  repo?: string;
  /** URL base/servicio por defecto (si aplica). */
  baseUrl?: string;
  /** Gratis-primero: true en los OSS/locales; false en el de clave. */
  free: boolean;
  /** Para qué destaca (guía la auto-selección por tarea). */
  strengths: string[];
}

/* ───────────────────────── Catálogo de proveedores ───────────────────────── */
/**
 * Orden = preferencia por defecto (gratis/local/OSS primero, clave al final).
 * `selectWebAccessProvider` respeta este orden entre los DISPONIBLES.
 */
export const WEB_ACCESS_PROVIDERS: WebAccessProvider[] = [
  {
    id: "crawl4ai",
    label: "Crawl4AI (local)",
    kind: "local",
    repo: "https://github.com/unclecode/crawl4ai",
    free: true,
    strengths: ["markdown", "llm", "scraping", "articulo", "general", "local"],
  },
  {
    // El único que este archivo sabe usar de verdad: ver `leerConObscura`.
    id: "obscura",
    label: "Obscura (navegador ligero local)",
    kind: "local",
    repo: "https://github.com/h4ckf0r0day/obscura",
    free: true,
    strengths: ["javascript", "spa", "navegador", "ligero"],
  },
  {
    id: "deepcrawl",
    label: "DeepCrawl (OSS · edge)",
    kind: "oss-selfhost",
    repo: "https://github.com/lumpinif/deepcrawl",
    free: true,
    strengths: ["markdown", "enlaces", "mapa", "crawl", "sitio", "edge"],
  },
  {
    id: "webharvest",
    label: "WebHarvest (OSS · self-host)",
    kind: "oss-selfhost",
    free: true,
    strengths: ["anti-bot", "dinamico", "agentes", "scraping", "protegido"],
  },
  {
    id: "universal-scraper",
    label: "Universal Scraper (local)",
    kind: "local",
    free: true,
    strengths: ["json", "csv", "datos", "tabla", "estructurado", "local"],
  },
  {
    id: "scrapling",
    label: "Scrapling (local · adaptativo)",
    kind: "local",
    repo: "https://github.com/D4Vinci/Scrapling",
    free: true,
    strengths: ["adaptativo", "auto-reparable", "stealth", "anti-deteccion", "cambia", "estructura"],
  },
  {
    id: "maxun",
    label: "Maxun (OSS · robots no-code)",
    kind: "oss-selfhost",
    repo: "https://github.com/getmaxun/maxun",
    free: true,
    strengths: ["robots", "no-code", "monitorizacion", "recurrente", "entrenar", "vigilar"],
  },
  {
    // Motor de BÚSQUEDA con IA (no solo fetch de una URL): dado un endpoint
    // configurado, participa en el mismo catálogo/auto-selección que sus
    // hermanos OSS de arriba (mismo patrón que Scrapling/Maxun). Su invocación
    // REAL (con citas) vive en `lib/integrations` (tool `ai_search`, conector
    // "perplexica") — esta entrada solo permite que Aurora la describa/elija
    // como motor disponible para tareas de tipo "responder con fuentes".
    // Renombrado a "Vane" por su autor en 2026 (mismo repo/proyecto).
    id: "perplexica",
    label: "Perplexica / Vane (IA · búsqueda con citas)",
    kind: "oss-selfhost",
    repo: "https://github.com/ItzCrazyKns/Vane",
    free: true,
    strengths: ["buscar", "pregunta", "responder", "citas", "resumen", "investigacion", "ia"],
  },
  {
    id: "firecrawl",
    label: "Firecrawl (con clave)",
    kind: "keyed",
    baseUrl: "https://api.firecrawl.dev",
    free: false,
    strengths: ["markdown", "crawl", "sitio", "gestionado", "nube"],
  },
  {
    id: "blood-browser",
    label: "blood-browser (navegador ligero sin Chromium)",
    kind: "local",
    repo: "https://github.com/context-dot-dev/blood-browser",
    free: true,
    strengths: ["javascript", "spa", "markdown", "captura", "pdf", "automatizacion", "mcp", "sin-chromium"],
  },
];

/* ───────────────────────── Config del usuario (SSR-safe) ───────────────────────── */

/** Clave de almacenamiento de la config de acceso web (soberana). */
export const WEB_ACCESS_KEY = "starseed.astraura.webaccess.v1";

/** Config por proveedor: endpoint (OSS/local) y/o clave (keyed). */
export interface WebAccessConfigEntry {
  endpoint?: string;
  key?: string;
}

/** Mapa completo de config: { [providerId]: { endpoint?, key? } }. */
export type WebAccessConfig = Record<string, WebAccessConfigEntry>;

function isClient(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

/** Lee la config de acceso web (o {} si no hay navegador/datos). Nunca lanza. */
export function readWebAccessConfig(): WebAccessConfig {
  if (!isClient()) return {};
  try {
    const raw = window.localStorage.getItem(WEB_ACCESS_KEY);
    const obj = raw ? (JSON.parse(raw) as unknown) : null;
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    const out: WebAccessConfig = {};
    for (const [id, entry] of Object.entries(obj as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const endpoint = typeof e.endpoint === "string" ? e.endpoint.trim() : "";
      const key = typeof e.key === "string" ? e.key.trim() : "";
      out[id] = {};
      if (endpoint) out[id].endpoint = endpoint;
      if (key) out[id].key = key;
    }
    return out;
  } catch {
    return {};
  }
}

/** Guarda (fusiona) la config de un proveedor. Defensivo; nunca lanza. */
export function saveWebAccessConfig(providerId: string, patch: WebAccessConfigEntry): void {
  if (!isClient() || !providerId) return;
  try {
    const cfg = readWebAccessConfig();
    const cur = cfg[providerId] || {};
    const next: WebAccessConfigEntry = { ...cur };
    if (typeof patch.endpoint === "string") {
      const v = patch.endpoint.trim();
      if (v) next.endpoint = v; else delete next.endpoint;
    }
    if (typeof patch.key === "string") {
      const v = patch.key.trim();
      if (v) next.key = v; else delete next.key;
    }
    cfg[providerId] = next;
    window.localStorage.setItem(WEB_ACCESS_KEY, JSON.stringify(cfg));
  } catch {
    /* cuota / modo privado: degradamos en silencio */
  }
}

/** Resuelve un proveedor por id (o undefined). */
export function findWebAccessProvider(id: string): WebAccessProvider | undefined {
  return WEB_ACCESS_PROVIDERS.find((p) => p.id === id);
}

/**
 * ¿Está ESTE proveedor disponible para usarse ahora mismo?
 *   · local/oss-selfhost → disponible si tiene `endpoint` configurado
 *     (Aurora no puede llamar a un servicio local/self-host sin su URL).
 *   · keyed (Firecrawl)  → disponible si tiene `key` guardada.
 * Función pura sobre la config leída (para poder testear la selección).
 */
export function isProviderAvailable(p: WebAccessProvider, cfg: WebAccessConfig): boolean {
  const entry = cfg[p.id];
  if (!entry) return false;
  if (p.kind === "keyed") return !!(entry.key && entry.key.length);
  // local u oss-selfhost: necesita endpoint (o baseUrl por defecto configurado).
  return !!(entry.endpoint && entry.endpoint.length);
}

/** Proveedores disponibles ahora mismo, en orden de preferencia del catálogo. */
export function availableWebAccessProviders(): WebAccessProvider[] {
  const cfg = readWebAccessConfig();
  return WEB_ACCESS_PROVIDERS.filter((p) => isProviderAvailable(p, cfg));
}

/** Endpoints configurados (id → endpoint) de los proveedores OSS/locales. */
export function configuredWebEndpoints(): Record<string, string> {
  const cfg = readWebAccessConfig();
  const out: Record<string, string> = {};
  for (const p of WEB_ACCESS_PROVIDERS) {
    const entry = cfg[p.id];
    if (entry && entry.endpoint) out[p.id] = entry.endpoint;
  }
  return out;
}

/* ───────────────────────── Auto-selección por tarea ───────────────────────── */

/**
 * Elige el MEJOR proveedor DISPONIBLE para la tarea/contexto:
 *   1) Filtra a los disponibles (config presente: endpoint para OSS/local,
 *      key para keyed).
 *   2) Prefiere GRATIS/LOCAL/OSS antes que el de clave (Firecrawl al final).
 *   3) Dentro de ese orden, si `taskHint` casa con las `strengths` de un
 *      proveedor gratis, lo asciende (auto-selección por tarea/contexto).
 *   4) Devuelve `null` si NO hay ninguno configurado — honesto: el navegador
 *      de Aurora no puede scrapear sin un proveedor corriendo, así que la capa
 *      superior pedirá al usuario que pegue la URL/el contenido.
 */
export function selectWebAccessProvider(taskHint?: string): { id: string; label: string } | null {
  const cfg = readWebAccessConfig();
  const available = WEB_ACCESS_PROVIDERS.filter((p) => isProviderAvailable(p, cfg));
  if (!available.length) return null;

  const hint = String(taskHint ?? "").toLowerCase();

  // Partición gratis-primero: OSS/locales (free) antes que los de clave.
  const freeOnes = available.filter((p) => p.free);
  const keyedOnes = available.filter((p) => !p.free);

  // Dentro de los gratis, si el hint casa con las strengths de alguno, ese gana.
  if (hint && freeOnes.length) {
    const matched = freeOnes.find((p) => p.strengths.some((s) => hint.includes(s)));
    if (matched) return { id: matched.id, label: matched.label };
  }

  // Si no hubo match por tarea: primer gratis en orden de catálogo; si no hay
  // ninguno gratis, el primero de clave (Firecrawl como red de seguridad).
  const chosen = freeOnes[0] || keyedOnes[0] || null;
  return chosen ? { id: chosen.id, label: chosen.label } : null;
}

/* ───────────────────────── Línea de estado para el cerebro ───────────────────────── */

/**
 * Frase corta y honesta para el system prompt de Aurora, p.ej.
 *   "Acceso web: Crawl4AI (local) disponible."
 *   "Acceso web: sin proveedor configurado — pide al usuario que pegue la
 *    URL/el contenido."
 * Nunca lanza; sin navegador reporta "sin proveedor".
 */
export function webAccessStatusLine(): string {
  const chosen = selectWebAccessProvider();
  if (!chosen) {
    return "Acceso web: sin proveedor configurado — pide al usuario que pegue la URL/el contenido.";
  }
  return `Acceso web: ${chosen.label} disponible (se auto-selecciona la mejor herramienta gratis/local por tarea).`;
}

/* ───────────────────────── Resolución por categoría (provider-resolution) ───────────────────────── */

/**
 * Proveedor de "web-fetch" (rastreo/lectura de páginas) resuelto por el motor
 * de categorías de Astraura (`ai/astraura/provider-resolution.ts`): prefiere
 * el servicio de marca del usuario (Firecrawl) cuando su modo de conectores
 * lo prioriza y está sano; si no, cae al auto-selector gratis/OSS de ARRIBA
 * (`selectWebAccessProvider`), que sigue siendo el motor real de este
 * archivo. Import PEREZOSO a propósito: `provider-resolution.ts` importa este
 * archivo de forma estática (para su default de "web-fetch"), así que este
 * lado usa `import()` para no cerrar un ciclo estático (mismo patrón que
 * `availability.ts` al importar `./router`). Nunca lanza.
 */
export async function resolveWebFetchProvider(
  taskHint?: string,
): Promise<{ id: string; label: string; origin: "own" | "default"; healthy: boolean } | null> {
  try {
    const mod = await import("./provider-resolution");
    const resolved = mod.resolveProvider("web-fetch", { taskHint });
    return { id: resolved.id, label: resolved.label, origin: resolved.origin, healthy: resolved.healthy };
  } catch {
    /* defensivo: cae al selector clásico de arriba */
  }
  const classic = selectWebAccessProvider(taskHint);
  return classic ? { ...classic, origin: "default", healthy: true } : null;
}

/* ───────────────────────── Obscura: lectura real de una página ───────────────────────── */
// Habla con `obscura mcp --http` (JSON-RPC). Ese servidor solo acepta páginas
// cuyo origen se haya permitido al arrancarlo, y fuera del propio aparato exige
// una clave. Aquí nunca se instala ni se arranca nada: solo se le pregunta.

const OBSCURA_PUERTO = 3939;
/** Servidor de Obscura en este mismo aparato, tal como lo deja `guiaObscura`. */
export const OBSCURA_LOCAL = `http://127.0.0.1:${OBSCURA_PUERTO}/mcp`;
const OBSCURA_MAX_LETRAS = 20_000;
const OBSCURA_ESPERA_MS = 45_000;

export type LecturaObscura =
  | { ok: true; texto: string; servidor: string }
  | { ok: false; motivo: "sin-servidor" | "clave" | "pagina"; error: string };

/** Dirección completa del servidor, o null si no es una dirección web válida. */
export function direccionObscura(valor: string): string | null {
  try {
    const u = new URL(valor.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.pathname === "/") u.pathname = "/mcp";
    return u.toString();
  } catch {
    return null;
  }
}

interface RespuestaMcp {
  id?: number;
  result?: { isError?: boolean; content?: { type?: string; text?: string }[] };
  error?: { message?: string };
}

/**
 * Abre la página (ejecutando su JavaScript) y devuelve su texto en Markdown.
 * Prueba el servidor que la persona guardó y después el de este aparato. Abrir
 * y leer viajan en UNA petición: la pestaña del servidor es compartida y otra
 * lectura no debe colarse en medio. Nunca lanza.
 */
export async function leerConObscura(url: string): Promise<LecturaObscura> {
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, motivo: "pagina", error: "Obscura solo abre direcciones que empiezan por http o https." };
  }
  const propio = readWebAccessConfig().obscura;
  const guardado = propio?.endpoint ? direccionObscura(propio.endpoint) : null;
  const llamada = (id: number, name: string, args: object) => ({
    jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args },
  });
  const cuerpo = JSON.stringify([
    llamada(1, "browser_navigate", { url }),
    llamada(2, "browser_markdown", { max_chars: OBSCURA_MAX_LETRAS }),
  ]);
  let fallo: LecturaObscura = {
    ok: false, motivo: "sin-servidor", error: "Obscura no está en marcha en este aparato ni en otro que hayas indicado.",
  };
  for (const servidor of new Set([guardado, OBSCURA_LOCAL])) {
    if (!servidor) continue;
    // La clave solo viaja al servidor para el que se guardó.
    const clave = servidor === guardado ? propio?.key : undefined;
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), OBSCURA_ESPERA_MS);
    try {
      const res = await fetch(servidor, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(clave ? { Authorization: `Bearer ${clave}` } : {}) },
        body: cuerpo,
        signal: corte.signal,
      });
      if (res.status === 401) {
        fallo = { ok: false, motivo: "clave", error: "El servidor de Obscura pide una clave o la guardada no es la suya." };
        continue;
      }
      const datos = (await res.json()) as unknown;
      if (!res.ok || !Array.isArray(datos)) continue;
      const [abrir, leer] = [1, 2].map((id) => (datos as RespuestaMcp[]).find((r) => r?.id === id));
      const textoDe = (r?: RespuestaMcp) => r?.result?.content?.find((c) => c.type === "text")?.text?.trim() ?? "";
      const mal = [abrir, leer].find((r) => !r?.result || r.result.isError);
      if (mal || !abrir || !leer) {
        return { ok: false, motivo: "pagina", error: mal?.error?.message || textoDe(mal) || "Obscura no pudo abrir esta página." };
      }
      const texto = textoDe(leer);
      return texto
        ? { ok: true, texto, servidor }
        : { ok: false, motivo: "pagina", error: "Obscura abrió la página, pero no tiene texto que leer." };
    } catch {
      if (corte.signal.aborted) {
        return { ok: false, motivo: "pagina", error: "La página tardó demasiado en abrirse con Obscura." };
      }
      /* no contesta: se prueba el siguiente servidor */
    } finally {
      clearTimeout(reloj);
    }
  }
  return fallo;
}

/* ───────────────────────── blood-browser: lectura real de una página ───────────────────────── */
// Habla con el servidor MCP de blood-browser (JSON-RPC). Ese servidor solo acepta
// páginas cuyo origen se haya permitido al arrancarlo, y fuera del propio aparato
// exige una clave. Aquí nunca se instala ni se arranca nada: solo se le pregunta.

const BLOOD_BROWSER_PUERTO = 3940;
/** Servidor de blood-browser en este mismo aparato, tal como lo deja `guiaBloodBrowser`. */
export const BLOOD_BROWSER_LOCAL = `http://127.0.0.1:${BLOOD_BROWSER_PUERTO}/mcp`;
const BLOOD_BROWSER_MAX_LETRAS = 20_000;
const BLOOD_BROWSER_ESPERA_MS = 45_000;

export type LecturaBloodBrowser =
  | { ok: true; texto: string; servidor: string }
  | { ok: false; motivo: "sin-servidor" | "clave" | "pagina"; error: string };

/** Dirección completa del servidor, o null si no es una dirección web válida. */
export function direccionBloodBrowser(valor: string): string | null {
  try {
    const u = new URL(valor.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.pathname === "/") u.pathname = "/mcp";
    return u.toString();
  } catch {
    return null;
  }
}

interface RespuestaMcp {
  id?: number;
  result?: { isError?: boolean; content?: { type?: string; text?: string }[] };
  error?: { message?: string };
}

/**
 * Abre la página (ejecutando su JavaScript) y devuelve su texto en Markdown.
 * Prueba el servidor que la persona guardó y después el de este aparato. Abrir
 * y leer viajan en UNA petición: la pestaña del servidor es compartida y otra
 * lectura no debe colarse en medio. Nunca lanza.
 */
export async function leerConBloodBrowser(url: string): Promise<LecturaBloodBrowser> {
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, motivo: "pagina", error: "blood-browser solo abre direcciones que empiezan por http o https." };
  }
  const propio = readWebAccessConfig()["blood-browser"];
  const guardado = propio?.endpoint ? direccionBloodBrowser(propio.endpoint) : null;
  const llamada = (id: number, name: string, args: object) => ({
    jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args },
  });
  const cuerpo = JSON.stringify([
    llamada(1, "browser_navigate", { url }),
    llamada(2, "browser_markdown", { max_chars: BLOOD_BROWSER_MAX_LETRAS }),
  ]);
  let fallo: LecturaBloodBrowser = {
    ok: false, motivo: "sin-servidor", error: "blood-browser no está en marcha en este aparato ni en otro que hayas indicado.",
  };
  for (const servidor of new Set([guardado, BLOOD_BROWSER_LOCAL])) {
    if (!servidor) continue;
    const clave = servidor === guardado ? propio?.key : undefined;
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), BLOOD_BROWSER_ESPERA_MS);
    try {
      const res = await fetch(servidor, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(clave ? { Authorization: `Bearer ${clave}` } : {}) },
        body: cuerpo,
        signal: corte.signal,
      });
      if (res.status === 401) {
        fallo = { ok: false, motivo: "clave", error: "El servidor de blood-browser pide una clave o la guardada no es la suya." };
        continue;
      }
      const datos = (await res.json()) as unknown;
      if (!res.ok || !Array.isArray(datos)) continue;
      const [abrir, leer] = [1, 2].map((id) => (datos as RespuestaMcp[]).find((r) => r?.id === id));
      const textoDe = (r?: RespuestaMcp) => r?.result?.content?.find((c) => c.type === "text")?.text?.trim() ?? "";
      const mal = [abrir, leer].find((r) => !r?.result || r.result.isError);
      if (mal || !abrir || !leer) {
        return { ok: false, motivo: "pagina", error: mal?.error?.message || textoDe(mal) || "blood-browser no pudo abrir esta página." };
      }
      const texto = textoDe(leer);
      return texto
        ? { ok: true, texto, servidor }
        : { ok: false, motivo: "pagina", error: "blood-browser abrió la página, pero no tiene texto que leer." };
    } catch {
      if (corte.signal.aborted) {
        return { ok: false, motivo: "pagina", error: "La página tardó demasiado en abrirse con blood-browser." };
      }
    } finally {
      clearTimeout(reloj);
    }
  }
  return fallo;
}

/** Orden para descargar y arrancar blood-browser, o null si el aparato no puede con él. */
export function guiaBloodBrowser(os: string, origen: string): string | null {
  const base = "https://github.com/context-dot-dev/blood-browser/releases/latest/download";
  const servir = `mcp --http --port ${BLOOD_BROWSER_PUERTO}`;
  if (os === "windows") {
    return `mkdir -Force "$HOME\\blood-browser" | Out-Null; cd "$HOME\\blood-browser"; curl.exe -LO ${base}/blood-browser-x86_64-windows.zip; tar -xf blood-browser-x86_64-windows.zip; $env:BLOOD_BROWSER_MCP_ALLOWED_ORIGINS="${origen}"; .\\blood-browser.exe ${servir}`;
  }
  if (os !== "macos" && os !== "linux") return null;
  return `mkdir -p ~/blood-browser && cd ~/blood-browser && curl -fL ${base}/blood-browser-$(uname -m | sed s/arm64/aarch64/)-${os}.tar.gz | tar xz && BLOOD_BROWSER_MCP_ALLOWED_ORIGINS="${origen}" ./blood-browser ${servir}`;
}

/**
 * Lee una URL usando el mejor proveedor de acceso web DISPONIBLE (gratis/local/OSS primero).
 * Auto-selecciona según `taskHint` y llama a la función de lectura correspondiente.
 * Devuelve null si no hay ningún proveedor configurado (honesto: Aurora pide la URL/el contenido).
 */
export async function leerConWebAccess(
  url: string,
  taskHint?: string,
): Promise<LecturaObscura | LecturaBloodBrowser | { ok: false; motivo: "sin-proveedor"; error: string }> {
  const chosen = selectWebAccessProvider(taskHint);
  if (!chosen) {
    return { ok: false, motivo: "sin-proveedor", error: "No hay proveedor de acceso web configurado." };
  }
  switch (chosen.id) {
    case "obscura":
      return leerConObscura(url);
    case "blood-browser":
      return leerConBloodBrowser(url);
    default:
      return { ok: false, motivo: "pagina", error: `Proveedor "${chosen.id}" no tiene lector implementado.` };
  }
}

/** Orden para descargar y arrancar Obscura, o null si el aparato no puede con él. */
export function guiaObscura(os: string, origen: string): string | null {
  const base = "https://github.com/h4ckf0r0day/obscura/releases/latest/download";
  const servir = `mcp --http --port ${OBSCURA_PUERTO}`;
  if (os === "windows") {
    return `mkdir -Force "$HOME\\obscura" | Out-Null; cd "$HOME\\obscura"; curl.exe -LO ${base}/obscura-x86_64-windows.zip; tar -xf obscura-x86_64-windows.zip; $env:OBSCURA_MCP_ALLOWED_ORIGINS="${origen}"; .\\obscura.exe ${servir}`;
  }
  if (os !== "macos" && os !== "linux") return null;
  return `mkdir -p ~/obscura && cd ~/obscura && curl -fL ${base}/obscura-$(uname -m | sed s/arm64/aarch64/)-${os}.tar.gz | tar xz && OBSCURA_MCP_ALLOWED_ORIGINS="${origen}" ./obscura ${servir}`;
}
