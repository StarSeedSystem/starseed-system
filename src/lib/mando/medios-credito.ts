// src/lib/mando/medios-credito.ts
// Módulo puro: resume medios y créditos para Genesis (Cloudroom, Codex, Claude, Oracle)
// Sin fs, sin fetch, sin React, sin Node

export interface FilaMedio {
  id: string;
  nombre: string;
  plan: string;
  etiqueta: string;
  usadoPct: number;
  reinicia: string | null;
  fuente: string;
  ok: boolean;
  obsoleto: boolean;
}

export interface DetalleCloudroom {
  creditos: { usado: number; limite: number; restante: number; pct: number; reinicia: string; extra: number } | null;
  ritmoPorDia: number | null;
  diasRestantes: number | null;
  porTarea: { tarea: string; ola: string; harness: string; modelo: string; creditos: number; resultado: string }[];
  catalogo: { harness: string; modelos: number }[];
  ultimos7: number | null;
  antes7: number | null;
  fuente: string;
  ok: boolean;
  error: string | null;
}

export interface MediosCredito { medios: FilaMedio[]; cloudroom: DetalleCloudroom | null; ok: boolean; }

function esObj(v: unknown): v is Record<string, unknown> { return typeof v === "object" && v !== null; }
function num(o: unknown, k: string): number | null { return esObj(o) && typeof o[k] === "number" && !Number.isNaN(o[k]) ? o[k] : null; }
function str(o: unknown, k: string): string | null { return esObj(o) && typeof o[k] === "string" ? o[k] : null; }
function bol(o: unknown, k: string): boolean | null { return esObj(o) && typeof o[k] === "boolean" ? o[k] : null; }
function arr(o: unknown, k: string): unknown[] | null { return esObj(o) && Array.isArray(o[k]) ? o[k] : null; }
function obj(o: unknown, k: string): Record<string, unknown> | null { return esObj(o) && esObj(o[k]) ? o[k] : null; }
function parseFecha(f: string | null): number | null { if (!f) return null; const t = Date.parse(f); return Number.isNaN(t) ? null : t; }
function diasRest(r: string | null, a: number): number | null { const f = parseFecha(r); if (!f) return null; const d = f - a; return d <= 0 ? 0 : Math.ceil(d / 86400000); }
function ritmo(rest: number, d: number | null): number | null { return d && d > 0 && rest > 0 ? Math.floor(rest / d) : null; }
function resultado(est: unknown): string { if (typeof est !== "string") return "desconocido"; if (est === "commit" || est === "hecho") return "integrada"; if (est === "bloqueada") return "bloqueada"; if (est.startsWith("fallo")) return "fallo"; if (est === "pendiente" || est === "reasignada") return "pendiente"; return "desconocido"; }

function filaMedio(e: unknown, id: string): FilaMedio | null {
  if (!esObj(e) || str(e, "id") !== id) return null;
  const v = arr(e, "ventanas"); const u = v && v[0] && esObj(v[0]) ? num(v[0], "usado_pct") ?? 0 : 0;
  const r = v && v[0] && esObj(v[0]) ? str(v[0], "reinicia") : null;
  return { id, nombre: str(e, "nombre") ?? id, plan: str(e, "plan") ?? "", etiqueta: str(e, "etiqueta") ?? str(e, "nombre") ?? id, usadoPct: u, reinicia: r, fuente: str(e, "fuente") ?? "desconocida", ok: bol(e, "ok") ?? false, obsoleto: bol(e, "obsoleto") ?? false };
}

function detalleCloudroom(m: unknown, reg: unknown, pro: unknown, a: number): DetalleCloudroom | null {
  if (!esObj(m)) return null;
  const ex = obj(m, "extras"); if (!ex) return null;
  let fuente: DetalleCloudroom["fuente"] = "extras.creditos";
  let cd = obj(ex, "creditos");
  if (!cd) { const v = arr(m, "ventanas"); if (v) for (const w of v) if (esObj(w)) { const id = str(w, "id"); if (id === "creditos_cloud" || id === "cloudroom_30d") { cd = w; fuente = id === "creditos_cloud" ? "ventana.creditos_cloud" : "ventana.cloudroom_30d"; break; } } }
  if (!cd) { fuente = "estimado por hilos"; if (!obj(ex, "por_hilo")) return null; }
  const u = num(cd, "usado") ?? 0, l = num(cd, "limite") ?? 1000, rest = num(cd, "restante") ?? Math.max(0, l - u);
  const p = num(cd, "pct") ?? (l > 0 ? Math.round(u / l * 100) : 0), rein = str(cd, "reinicia"), ext = num(cd, "extra") ?? 0;
  const d = num(cd, "dias"), u7 = num(cd, "ultimos7"), a7 = num(cd, "antes7");
  const dr = d !== null ? d : diasRest(rein, a), rp = ritmo(rest, dr);
  const ph = cd ? obj(cd, "por_hilo") : obj(ex, "por_hilo");
  const pt: DetalleCloudroom["porTarea"] = [];
  if (ph && esObj(reg) && esObj(pro)) for (const [h, dh] of Object.entries(ph)) if (esObj(dh)) { const hn = str(dh, "harness") ?? "", mo = str(dh, "modelo") ?? "", cr = num(dh, "creditos") ?? 0; const rh = reg[h]; const ta = str(rh as unknown, "tarea") ?? "", ol = str(rh as unknown, "ola") ?? "", re = resultado(str(pro[ta as string] as unknown, "estado")); pt.push({ tarea: ta, ola: ol, harness: hn, modelo: mo, creditos: cr, resultado: re }); }
  else if (ph) for (const [, dh] of Object.entries(ph)) if (esObj(dh)) pt.push({ tarea: "", ola: "", harness: str(dh, "harness") ?? "", modelo: str(dh, "modelo") ?? "", creditos: num(dh, "creditos") ?? 0, resultado: "desconocido" });
  const cat: DetalleCloudroom["catalogo"] = []; const ag = arr(ex, "agentes"); if (ag) for (const a of ag) if (esObj(a)) { const h = str(a, "harness") ?? ""; const m = arr(a, "modelos"); if (h) cat.push({ harness: h, modelos: m ? m.length : 0 }); }
  return { creditos: { usado: u, limite: l, restante: rest, pct: p, reinicia: rein ?? "", extra: ext }, ritmoPorDia: rp, diasRestantes: dr, porTarea: pt, catalogo: cat, ultimos7: u7, antes7: a7, fuente, ok: true, error: null };
}

export function resumirMediosCredito(e: { medidores: unknown; registro: unknown; progreso: unknown }, a: number): MediosCredito {
  const { medidores, registro, progreso } = e; const m: FilaMedio[] = []; let cr: DetalleCloudroom | null = null;
  if (!esObj(medidores)) return { medios: [], cloudroom: null, ok: false };
  for (const id of ["claude", "codex", "oracle", "cloudroom"]) { const md = medidores[id as keyof typeof medidores]; const f = filaMedio(md, id); if (f) { m.push(f); if (id === "cloudroom") cr = detalleCloudroom(md, registro, progreso, a); } }
  const core = m.filter(x => ["claude", "codex", "oracle"].includes(x.id) && x.ok); return { medios: m, cloudroom: cr, ok: cr !== null || core.length >= 2 };
}