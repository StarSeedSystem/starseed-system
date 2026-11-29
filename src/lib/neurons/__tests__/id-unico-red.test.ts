/**
 * NEU1128B · ID único de aparato en toda la red. Puras del módulo, flujo contra un servidor simulado
 * (reservar / ocupado / pendiente / sin función) y revisión del SQL de la migración (sin aplicarla).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ID_APARATO_MAX,
  IDS_RESERVADOS,
  MENSAJE_OCUPADO,
  comprobarIdLibre,
  confirmarIdPendiente,
  conflictosDeId,
  idCanonico,
  limpiarIdAparato,
  reservarIdAparato,
  sugerenciasId,
  validarIdAparato,
  type PuertoRegistroId,
  type RespuestaPuerto,
} from "../id-unico-red";
import { aparatosDe, conflictosEntreAparatos, entradaViva, leerMapaAparatos } from "../aparatos-de-neurona";

/** Servidor simulado con la misma semántica que `reservar_aparato_id`. `modo` simula internet / migración. */
function servidor(modo: { v: "ok" | "sin-red" | "sin-funcion" } = { v: "ok" }, ajenos: string[] = []) {
  const filas = new Map<string, string>(); // canónico → sync
  for (const a of ajenos) filas.set(idCanonico(a), "ajeno");
  const puerto: PuertoRegistroId = {
    async libre(id): Promise<RespuestaPuerto<boolean>> {
      if (modo.v === "sin-red") return { tipo: "sin-red" };
      if (modo.v === "sin-funcion") return { tipo: "sin-funcion" };
      return { tipo: "ok", valor: !filas.has(idCanonico(id)) };
    },
    async reservar(id, sync): Promise<RespuestaPuerto<{ ok: boolean; motivo?: string }>> {
      if (modo.v === "sin-red") return { tipo: "sin-red" };
      if (modo.v === "sin-funcion") return { tipo: "sin-funcion" };
      const c = idCanonico(id);
      const dueño = filas.get(c);
      if (dueño && dueño !== sync) return { tipo: "ok", valor: { ok: false, motivo: "ocupado" } };
      for (const [k, v] of filas) if (v === sync && k !== c) filas.delete(k);
      filas.set(c, sync);
      return { tipo: "ok", valor: { ok: true } };
    },
  };
  return { puerto, filas };
}

describe("forma canónica y reglas", () => {
  it("compara en canónico: NFKC, minúsculas, extremos sin espacio, espacios internos a guion", () => {
    expect(idCanonico("  Mi  Tableta ")).toBe("mi-tableta");
    expect(idCanonico("ＡＢＣ")).toBe("abc"); // NFKC: anchos completos
    expect(idCanonico("Ｍaggá")).toBe(idCanonico("maggá"));
  });

  it("acepta cualquier letra, número o emoji, de 1 a 40", () => {
    for (const id of ["a", "Teléfono rojo", "日本語-01", "🔥🔥", "x".repeat(ID_APARATO_MAX), "🙂".repeat(ID_APARATO_MAX)]) {
      expect(validarIdAparato(id).ok, id).toBe(true);
    }
    const v = validarIdAparato("Mi Tableta");
    expect(v.ok && v.visible).toBe("Mi Tableta"); // se guarda como lo escribió
    expect(v.ok && v.canonico).toBe("mi-tableta");
  });

  it("rechaza vacío, largo, control y reservados", () => {
    expect(validarIdAparato("   ")).toMatchObject({ ok: false, motivo: "vacio" });
    expect(validarIdAparato("x".repeat(41))).toMatchObject({ ok: false, motivo: "largo" });
    expect(validarIdAparato("a\u0007b")).toMatchObject({ ok: false, motivo: "control" });
    expect(validarIdAparato("a\nb")).toMatchObject({ ok: false, motivo: "control" });
    expect(validarIdAparato("  Admin ")).toMatchObject({ ok: false, motivo: "reservado" });
    expect(validarIdAparato("Genesis")).toMatchObject({ ok: false, motivo: "reservado" });
  });

  it("limpiarIdAparato quita control y recorta a 40 caracteres sin partir un emoji", () => {
    expect(limpiarIdAparato(" a\u0000b ")).toBe("ab");
    const largo = limpiarIdAparato("🙂".repeat(60));
    expect(Array.from(largo)).toHaveLength(ID_APARATO_MAX);
    expect(largo).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});

describe("sugerencias", () => {
  it("sufijo corto, deterministas, válidas y sin repetir ocupados", () => {
    const a = sugerenciasId("tableta", { semilla: "s1" });
    expect(a).toHaveLength(3);
    expect(sugerenciasId("tableta", { semilla: "s1" })).toEqual(a);
    expect(new Set(a.map(idCanonico)).size).toBe(3);
    for (const s of a) {
      expect(s.startsWith("tableta-")).toBe(true);
      expect(validarIdAparato(s).ok).toBe(true);
    }
    const sin = sugerenciasId("tableta", { semilla: "s1", ocupados: [a[0].toUpperCase()] });
    expect(sin.map(idCanonico)).not.toContain(idCanonico(a[0]));
  });

  it("deja sitio al sufijo cuando el ID ya mide 40", () => {
    for (const s of sugerenciasId("x".repeat(40))) expect(Array.from(s).length).toBeLessThanOrEqual(ID_APARATO_MAX);
  });
});

describe("flujo contra el servidor simulado", () => {
  it("libre → se reserva; mismo aparato puede cambiar su ID (suelta el anterior)", async () => {
    const { puerto, filas } = servidor();
    expect(await reservarIdAparato(puerto, { id: "Tableta Roja", sync: "s1" })).toEqual({ estado: "reservado", visible: "Tableta Roja" });
    expect(await reservarIdAparato(puerto, { id: "tablet-2", sync: "s1" })).toMatchObject({ estado: "reservado" });
    expect([...filas.keys()]).toEqual(["tablet-2"]);
    // Y el anterior queda libre para otro.
    expect(await comprobarIdLibre(puerto, "Tableta Roja")).toBe("libre");
  });

  it("ocupado → NO se guarda, mensaje exacto y sugerencias libres", async () => {
    const { puerto } = servidor({ v: "ok" }, ["Movil-Rojo"]);
    const r = await reservarIdAparato(puerto, { id: "movil rojo".replace(" ", "-"), sync: "s1" });
    expect(r.estado).toBe("ocupado");
    if (r.estado !== "ocupado") return;
    expect(r.mensaje).toBe(MENSAJE_OCUPADO);
    expect(r.mensaje).toBe("Ese ID ya lo usa otro aparato de la red");
    expect(r.sugerencias.length).toBeGreaterThan(0);
    for (const s of r.sugerencias) expect(await comprobarIdLibre(puerto, s)).toBe("libre");
  });

  it("dos aparatos no pueden quedarse con el mismo ID aunque cambien mayúsculas o espacios", async () => {
    const { puerto } = servidor();
    expect((await reservarIdAparato(puerto, { id: "Mi Tableta", sync: "s1" })).estado).toBe("reservado");
    expect((await reservarIdAparato(puerto, { id: " mi  tableta ", sync: "s2" })).estado).toBe("ocupado");
  });

  it("inválido no llega al servidor", async () => {
    const { puerto, filas } = servidor();
    expect(await reservarIdAparato(puerto, { id: "root", sync: "s1" })).toMatchObject({ estado: "invalido" });
    expect(filas.size).toBe(0);
  });

  it("sin internet → pendiente; al volver se confirma", async () => {
    const modo = { v: "sin-red" as "ok" | "sin-red" | "sin-funcion" };
    const { puerto } = servidor(modo);
    expect(await reservarIdAparato(puerto, { id: "sin-wifi", sync: "s1" })).toEqual({ estado: "pendiente", visible: "sin-wifi" });
    const pendiente = { id: "sin-wifi", sync: "s1" };
    expect(await confirmarIdPendiente(puerto, pendiente)).toEqual({ estado: "aun-pendiente" });
    modo.v = "ok";
    expect(await confirmarIdPendiente(puerto, pendiente)).toEqual({ estado: "confirmado", visible: "sin-wifi" });
  });

  it("pendiente que ahora está ocupado → avisa para elegir otro; nunca cambia solo", async () => {
    const { puerto } = servidor({ v: "ok" }, ["sin-wifi"]);
    const r = await confirmarIdPendiente(puerto, { id: "sin-wifi", sync: "s1" });
    expect(r.estado).toBe("elegir-otro");
    if (r.estado === "elegir-otro") {
      expect(r.visible).toBe("sin-wifi");
      expect(r.sugerencias.length).toBeGreaterThan(0);
    }
    expect(await confirmarIdPendiente(puerto, null)).toEqual({ estado: "nada" });
  });

  it("migración sin aplicar → «sin-registro» y «desconocido»: funciona como hoy, sin molestar", async () => {
    const { puerto } = servidor({ v: "sin-funcion" });
    expect(await reservarIdAparato(puerto, { id: "lo-que-sea", sync: "s1" })).toEqual({ estado: "sin-registro", visible: "lo-que-sea" });
    expect(await comprobarIdLibre(puerto, "lo-que-sea")).toBe("desconocido");
    expect(await confirmarIdPendiente(puerto, { id: "lo-que-sea", sync: "s1" })).toEqual({ estado: "confirmado", visible: "lo-que-sea" });
  });

  it("nunca lanza aunque el puerto reviente", async () => {
    const roto: PuertoRegistroId = {
      libre: async () => { throw new Error("x"); },
      reservar: async () => { throw new Error("x"); },
    };
    expect(await reservarIdAparato(roto, { id: "ok-1", sync: "s" })).toEqual({ estado: "pendiente", visible: "ok-1" });
    expect(await comprobarIdLibre(roto, "ok-1")).toBe("desconocido");
  });
});

describe("conflicto por la malla (sin internet)", () => {
  it("los dos lo muestran; gana quien reservó antes", () => {
    const c = conflictosDeId([
      { sync: "a", idUnico: "Tableta", desde: 100, reservadoEn: 500 },
      { sync: "b", idUnico: "tableta", desde: 50, reservadoEn: 400 },
      { sync: "c", idUnico: "otro" },
    ]);
    expect(c.a).toMatchObject({ conflicto: true, gana: false, con: ["b"] });
    expect(c.b).toMatchObject({ conflicto: true, gana: true, con: ["a"] });
    expect(c.c).toBeUndefined();
  });

  it("si ninguno reservó, gana el de «desde» más antiguo; sin datos, el sync menor", () => {
    const c = conflictosDeId([
      { sync: "a", idUnico: "x", desde: 200 },
      { sync: "b", idUnico: "X", desde: 100 },
    ]);
    expect(c.b.gana).toBe(true);
    expect(c.a.gana).toBe(false);
    const d = conflictosDeId([{ sync: "z", idUnico: "x" }, { sync: "m", idUnico: "x" }]);
    expect(d.m.gana).toBe(true);
  });

  it("un reservado gana a uno sin reservar aunque este sea más antiguo", () => {
    const c = conflictosDeId([
      { sync: "a", idUnico: "x", desde: 1 },
      { sync: "b", idUnico: "x", desde: 999, reservadoEn: 1000 },
    ]);
    expect(c.b.gana).toBe(true);
  });

  it("solo aviso: nada se renombra y los vacíos no cuentan", () => {
    const entrada = [{ sync: "a", idUnico: "x" }, { sync: "b", idUnico: "x" }, { sync: "c", idUnico: "" }, { sync: "d" }];
    const copia = JSON.parse(JSON.stringify(entrada));
    conflictosDeId(entrada);
    expect(entrada).toEqual(copia);
    expect(Object.keys(conflictosDeId(entrada)).sort()).toEqual(["a", "b"]);
  });

  it("llega desde las entradas de la neurona (idReservado y desde viajan en capabilities.aparatos)", () => {
    const a = entradaViva({ idUnico: "Mi Tableta", idReservado: 700 }, 1000);
    const b = entradaViva({ idUnico: "mi-tableta", desde: 10 }, 1000);
    const caps = { aparatos: { "aaaaaa-sync-1": a, "bbbbbb-sync-2": b } };
    expect(leerMapaAparatos(caps)["aaaaaa-sync-1"].idReservado).toBe(700);
    expect(leerMapaAparatos(caps)["bbbbbb-sync-2"].idReservado).toBeUndefined();
    const c = conflictosEntreAparatos(aparatosDe(caps));
    expect(c["aaaaaa-sync-1"]).toMatchObject({ conflicto: true, gana: true });
    expect(c["bbbbbb-sync-2"]).toMatchObject({ conflicto: true, gana: false });
  });

  it("un ID con emoji de 40 caracteres sobrevive al viaje por capabilities", () => {
    const id = "🙂".repeat(40);
    const caps = { aparatos: { "aaaaaa-sync-1": entradaViva({ idUnico: id }, 1000) } };
    expect(leerMapaAparatos(caps)["aaaaaa-sync-1"].idUnico).toBe(id);
  });
});

describe("revisión del SQL de la migración (sin aplicarla)", () => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const sql = readFileSync(join(dir, "20261128120000_aparato_ids.sql"), "utf8");
  const rollback = readFileSync(join(process.cwd(), "supabase", "reversas", "20261128120000_aparato_ids_rollback.sql"), "utf8");
  const sinComentarios = sql.replace(/--.*$/gm, "");

  it("tabla con las columnas pedidas, PK canónica y RLS", () => {
    expect(sinComentarios).toMatch(/CREATE TABLE IF NOT EXISTS public\.aparato_ids/);
    for (const col of ["id_canonico text PRIMARY KEY", "id_visible", "owner", "sync_id", "neurona_id", "creado", "visto"]) {
      expect(sinComentarios).toContain(col);
    }
    expect(sinComentarios).toMatch(/owner\s+uuid NOT NULL REFERENCES auth\.users\(id\)/);
    expect(sinComentarios).toMatch(/ALTER TABLE public\.aparato_ids ENABLE ROW LEVEL SECURITY/);
    expect(sinComentarios).toMatch(/REVOKE ALL ON public\.aparato_ids FROM anon/);
  });

  it("permisos: authenticated solo lee y borra lo suyo; escribir solo por la función", () => {
    expect(sinComentarios).toMatch(/GRANT SELECT, DELETE ON public\.aparato_ids TO authenticated/);
    expect(sinComentarios).not.toMatch(/GRANT[^;]*\b(INSERT|UPDATE)\b[^;]*ON public\.aparato_ids/i);
    expect(sinComentarios).not.toMatch(/GRANT ALL[^;]*aparato_ids/i);
    expect(sinComentarios).not.toMatch(/CREATE POLICY aparato_ids_(insert|update)/);
    expect(sinComentarios).toMatch(/REVOKE ALL ON public\.aparato_ids FROM authenticated/);
    expect(sinComentarios).toMatch(/GRANT EXECUTE ON FUNCTION public\.aparato_id_libre\(text\) TO authenticated/);
    expect(sinComentarios).toMatch(/GRANT EXECUTE ON FUNCTION public\.reservar_aparato_id\(text, text, uuid\) TO authenticated/);
    expect(sinComentarios).not.toMatch(/GRANT EXECUTE[^;]*TO (anon|PUBLIC)/i);
  });

  it("RLS: select y delete SOLO de sus filas", () => {
    for (const op of ["select", "delete"]) {
      expect(sinComentarios).toMatch(new RegExp(`CREATE POLICY aparato_ids_${op} ON public\\.aparato_ids`));
    }
    const politicas = sinComentarios.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    expect(politicas).toHaveLength(2);
    for (const p of politicas) {
      expect(p).toContain("owner = auth.uid()");
      expect(p).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    }
  });

  it("las dos funciones son security definer con search_path fijo y permisos solo para authenticated", () => {
    for (const fn of ["aparato_id_libre", "reservar_aparato_id"]) {
      const m = sinComentarios.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\([\\s\\S]*?END\\s*\\$\\$;`));
      expect(m, fn).not.toBeNull();
      expect(m![0]).toMatch(/SECURITY DEFINER/);
      expect(m![0]).toMatch(/SET search_path = public, pg_temp/);
      expect(sinComentarios).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO authenticated`));
      expect(sinComentarios).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon`));
    }
    expect(sinComentarios).toMatch(/aparato_id_libre\(p_id text\)\s*RETURNS boolean/);
    expect(sinComentarios).toMatch(/reservar_aparato_id\(p_id text, p_sync text, p_neurona uuid[^)]*\)\s*RETURNS jsonb/);
  });

  it("reservar: renombrar con ON CONFLICT (owner, sync_id), comprobando antes que no lo tiene otro", () => {
    const f = sinComentarios.match(/FUNCTION public\.reservar_aparato_id[\s\S]*?END\s*\$\$;/)![0];
    expect(f).toMatch(/ON CONFLICT \(owner, sync_id\) DO UPDATE/);
    expect(f).toMatch(/SET id_canonico = EXCLUDED\.id_canonico/);
    expect(f).toMatch(/id_visible\s*=\s*EXCLUDED\.id_visible/);
    expect(f).toMatch(/neurona_id\s*=\s*EXCLUDED\.neurona_id/);
    expect(f).not.toMatch(/ON CONFLICT \(id_canonico\)/);
    // La comprobación de «lo tiene otro» va ANTES del INSERT.
    const iOtro = f.indexOf("owner <> v_uid OR sync_id <> p_sync");
    expect(iOtro).toBeGreaterThan(0);
    expect(f.indexOf("INSERT INTO public.aparato_ids")).toBeGreaterThan(iOtro);
    // Carrera por la clave primaria: sigue devolviendo ocupado.
    expect(f).toMatch(/WHEN unique_violation THEN[\s\S]*'motivo', 'ocupado'/);
    expect(f).toMatch(/'demasiado-rapido'/);
    expect(f).toMatch(/>= 10/);
  });

  it("reservar: tope de filas por cuenta (200) y sin DELETE interno", () => {
    const f = sinComentarios.match(/FUNCTION public\.reservar_aparato_id[\s\S]*?END\s*\$\$;/)![0];
    expect(f).toMatch(/v_max_filas constant int := 200/);
    expect(f).toMatch(/'tope-cuenta'/);
    expect(f).not.toMatch(/DELETE FROM/);
  });

  it("la reversa vive FUERA de supabase/migrations", () => {
    expect(existsSync(join(dir, "20261128120000_aparato_ids_rollback.sql"))).toBe(false);
    expect(readdirSync(dir).some((n) => n.startsWith("20261128120000_aparato_ids") && /rollback|reversa/i.test(n))).toBe(false);
    expect(existsSync(join(process.cwd(), "supabase", "reversas", "20261128120000_aparato_ids_rollback.sql"))).toBe(true);
  });

  it("libre no revela de quién es: solo devuelve boolean, sin SELECT de columnas ajenas", () => {
    const f = sinComentarios.match(/FUNCTION public\.aparato_id_libre[\s\S]*?END\s*\$\$;/)![0];
    expect(f).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.aparato_ids WHERE id_canonico = v_canon\)/);
    expect(f).not.toMatch(/owner|sync_id/);
  });

  it("idempotente, sin tocar tablas existentes y con reversa que borra solo lo creado", () => {
    expect(sinComentarios).not.toMatch(/ALTER TABLE (?!public\.aparato_ids)|DROP TABLE|TRUNCATE/i);
    const tablas = (sinComentarios.match(/(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g) ?? []).map((t) => t.split(".")[1]);
    expect(new Set(tablas)).toEqual(new Set(["aparato_ids"]));
    for (const create of sinComentarios.match(/CREATE (TABLE|UNIQUE INDEX|INDEX)[^\n]*/g) ?? []) expect(create).toMatch(/IF NOT EXISTS/);
    expect(sinComentarios).toMatch(/DROP POLICY IF EXISTS/);
    expect(sinComentarios).toMatch(/CREATE OR REPLACE FUNCTION/);
    expect(rollback).toMatch(/DROP FUNCTION IF EXISTS public\.reservar_aparato_id/);
    expect(rollback).toMatch(/DROP FUNCTION IF EXISTS public\.aparato_id_libre/);
    expect(rollback).toMatch(/DROP TABLE IF EXISTS public\.aparato_ids/);
    expect(rollback.replace(/--.*$/gm, "").match(/DROP TABLE/g)).toHaveLength(1);
  });

  it("la forma canónica del SQL es la del cliente (NFKC, minúsculas, extremos, espacios a guion)", () => {
    const f = sinComentarios.match(/FUNCTION public\.aparato_id_canonico[\s\S]*?\$\$;/)![0];
    expect(f).toMatch(/normalize\(.*NFKC\)/);
    expect(f).toMatch(/lower\(/);
    expect(f).toMatch(/'\^\\s\+\|\\s\+\$'/);
    expect(f).toMatch(/'\\s\+', '-'/);
    expect(f).toMatch(/IMMUTABLE/);
  });

  it("los ids reservados del SQL son los del cliente", () => {
    const reservados = (sinComentarios.match(/ARRAY\[([^\]]+)\]/)![1].match(/'([^']+)'/g) ?? []).map((s) => s.replace(/'/g, ""));
    expect(new Set(reservados)).toEqual(new Set(IDS_RESERVADOS));
    // Las dos funciones llevan la misma lista.
    expect(sinComentarios.match(/ARRAY\['admin'/g)).toHaveLength(2);
  });
});
