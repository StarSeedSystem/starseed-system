/**
 * FF1221N1 · La puerta nativa de entrada PROPIA desde la web: comandos que Rust espera, puerto real del ejecutor,
 * traducción de los rechazos nativos, tabla nativa `#N` (nunca el valor de una contraseña), observación de la neurona
 * propia y que el ajuste NO viaja con la cuenta.
 *   NODE_ENV=test npx vitest run src/lib/control-directo/__tests__/puerta-propia-1221.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsearLinea, type Orden, type TablaElementos } from "../gramatica";
import { COMANDO_ENTRADA_PROPIA, ejecutarOrden, type ContextoEjecucion } from "../ejecutor";
import {
  ARCHIVO_PUERTA_PROPIA,
  COMANDOS_PUERTA_PROPIA,
  SIN_PUERTA,
  codigoDeMotivoNativo,
  MOTIVOS_NATIVOS,
  crearPuertoNativo,
  infosDeTablaNativa,
  leerEstadoPuertaPropia,
  leerTablaPropia,
  motivoLegible,
  normalizarEstado,
  normalizarTabla,
  ponerPuertaPropia,
  publicarTablaNativa,
  type Invocar,
  type TablaNativa,
} from "../puerta-propia";
import { crearControlDirecto, observarNeuronaPropia } from "../crear-control";
import { SYNCED_KEYS } from "@/lib/settings-sync";
import { exportarPerfilControl, leerAjustesControl } from "../perfil";

const raiz = join(__dirname, "..", "..", "..", "..");
const leer = (r: string) => readFileSync(join(raiz, r), "utf8");
const RUST = leer("native/src-tauri/src/control_entrada_propia.rs");

function linea(texto: string, elementos: TablaElementos | null = null): Orden {
  const p = parsearLinea(texto, { elementos });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${texto}`);
  return p;
}

const ESTADO_MAC = { concedida: true, parada: false, motor: "macos-cgevent", soporte: true, permiso_sistema: true, pantalla_bloqueada: false, foco_contrasena: false, vigia: true, pausa_ms: null };

const TABLA: TablaNativa & Record<string, unknown> = {
  tabla: "p3",
  app: "com.apple.Safari",
  recortada: false,
  filas: [
    { n: 1, rol: "AXButton", nombre: "Aceptar", x: 100, y: 50, w: 80, h: 20, habilitado: true, capa: "dialog", seguro: false },
    { n: 2, rol: "AXTextField", nombre: "Buscar", x: 200, y: 100, w: 300, h: 24, habilitado: true, seguro: false, valor: "gatos" },
    { n: 3, rol: "AXTextField", nombre: "Clave", x: 200, y: 140, w: 300, h: 24, habilitado: true, seguro: true, valor: "no-debe-salir" },
  ],
};

function invocadorFalso(respuestas: Record<string, unknown>): Invocar & { mock: { calls: unknown[][] } } {
  return vi.fn(async (cmd: string) => {
    const r = respuestas[cmd];
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as Invocar & { mock: { calls: unknown[][] } };
}

describe("comandos de la puerta propia: web y Rust dicen lo mismo", () => {
  for (const [nombre, args] of Object.entries(COMANDOS_PUERTA_PROPIA)) {
    it(`${nombre}(${args.join(", ")}) existe en Rust con esos argumentos y está registrado`, () => {
      const i = RUST.indexOf(`pub async fn ${nombre}(`);
      expect(i, nombre).toBeGreaterThan(-1);
      const firma = RUST.slice(i, RUST.indexOf(") ->", i));
      const todos = firma.slice(firma.indexOf("(") + 1).split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean);
      expect(todos.filter((a) => a !== "app" && a !== "webview")).toEqual([...args]);
      expect(firma, "solo la página principal").toContain("webview: tauri::Webview");
      const permiso = `allow-${nombre.replace(/_/g, "-")}`;
      expect(leer("native/src-tauri/src/lib.rs")).toContain(`control_entrada_propia::${nombre}`);
      expect(leer("native/src-tauri/build.rs")).toContain(`"${nombre}"`);
      expect(leer("native/src-tauri/capabilities/default.json")).toContain(`"${permiso}"`);
      expect(leer("architecture/permisos-y-control-del-dispositivo.md")).toContain(`\`${permiso}\``);
    });
  }
  it("el comando del sobre es el del contrato", () => {
    expect(COMANDO_ENTRADA_PROPIA).toBe("control_entrada_propia");
    expect(leer("native/src-tauri/src/control_entrada_propia_logica.rs")).toContain('pub const COMANDO: &str = "control_entrada_propia";');
  });
});

describe("estado: apagada de fábrica y ante la duda, apagada", () => {
  it("solo un true de verdad enciende; lo que no se sabe es null", () => {
    expect(normalizarEstado(ESTADO_MAC)).toMatchObject({ concedida: true, soporte: true, permisoSistema: true, vigia: true, pausaMs: null });
    expect(normalizarEstado({ ...ESTADO_MAC, concedida: "true", soporte: 1 })).toMatchObject({ concedida: false, soporte: false });
    expect(normalizarEstado({ ...ESTADO_MAC, permiso_sistema: null, pausa_ms: 1200 })).toMatchObject({ permisoSistema: null, pausaMs: 1200 });
    expect(normalizarEstado({ ...ESTADO_MAC, motor: "sin-soporte" }).soporte).toBe(false);
    expect(normalizarEstado(null)).toEqual(SIN_PUERTA);
    expect(normalizarEstado("x")).toEqual(SIN_PUERTA);
  });

  it("fuera de la app nativa no hay puerta ni se puede encender", async () => {
    expect(await leerEstadoPuertaPropia(null)).toEqual(SIN_PUERTA);
    expect(await ponerPuertaPropia(true, null)).toEqual({ ok: false, motivo: "solo-app-nativa" });
    expect(await leerTablaPropia(null)).toEqual({ ok: false, motivo: "puerta_apagada" });
  });

  it("encender lo pide a Rust (que enseña el diálogo nativo) y un «no» se dice", async () => {
    const inv = invocadorFalso({ control_puerta_propia_poner: ESTADO_MAC });
    expect(await ponerPuertaPropia(true, inv)).toMatchObject({ ok: true, estado: { concedida: true } });
    expect(inv).toHaveBeenCalledWith("control_puerta_propia_poner", { encender: true });
    const no = invocadorFalso({ control_puerta_propia_poner: new Error("no-confirmada") });
    expect(await ponerPuertaPropia(true, no)).toEqual({ ok: false, motivo: "no-confirmada" });
    const remota = vi.fn(async () => Promise.reject("sesion-remota-viva: cierra el control remoto")) as unknown as Invocar;
    expect(await ponerPuertaPropia(true, remota)).toEqual({ ok: false, motivo: "sesion-remota-viva" });
  });
});

describe("PuertoNativo real", () => {
  it("puertaPropia: concedida y con motor; una parada sigue existiendo (Rust dirá puerta_parada)", async () => {
    expect(await crearPuertoNativo(invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC })).puertaPropia()).toBe(true);
    expect(await crearPuertoNativo(invocadorFalso({ control_puerta_propia_estado: { ...ESTADO_MAC, parada: true } })).puertaPropia()).toBe(true);
    expect(await crearPuertoNativo(invocadorFalso({ control_puerta_propia_estado: { ...ESTADO_MAC, concedida: false } })).puertaPropia()).toBe(false);
    expect(await crearPuertoNativo(invocadorFalso({ control_puerta_propia_estado: { ...ESTADO_MAC, motor: "sin-soporte", soporte: false } })).puertaPropia()).toBe(false);
    expect(await crearPuertoNativo(invocadorFalso({ control_puerta_propia_estado: new Error("x") })).puertaPropia()).toBe(false);
    expect(await crearPuertoNativo(null).puertaPropia()).toBe(false);
  });

  const pantalla = { id: 1, x: 0, y: 0, anchoPt: 1512, altoPt: 982, escala: 2 };
  const ctx: ContextoEjecucion = { destino: "neurona-propia", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1280, alto: 831 }, pantalla };

  it("caso feliz: el sobre llega tal cual y se ejecuta con lo observado", async () => {
    const inv = invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC, control_entrada_propia: { ok: true, observado: { via: "hid-events", eventos: "3", raro: 7 } } });
    const r = await ejecutarOrden(linea("click 640 415"), ctx, { nativo: crearPuertoNativo(inv) }, { confirmado: true });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "nativo-propio", observado: { via: "hid-events", eventos: "3" } });
    expect(r.observado).not.toHaveProperty("raro");
    const llamada = inv.mock.calls.find((c) => c[0] === "control_entrada_propia")!;
    expect((llamada[1] as { sobre: { origen: string; eventos: unknown[] } }).sobre).toMatchObject({ v: 1, origen: "control-directo", modo: "conducir" });
  });

  it("los rechazos nativos se traducen a su código: contraseña, tu entrada, Esc×2, elemento cambiado", async () => {
    for (const [motivo, codigo] of [
      ["secure_field", "secure_field"],
      ["pausa_local", "input_nack"],
      ["puerta_parada", "stopped"],
      ["stale_target", "stale_target"],
      ["pantalla_bloqueada", "level_denied"],
      ["sin_soporte", "no_target_app"],
    ] as const) {
      const inv = invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC, control_entrada_propia: { ok: false, motivo } });
      const r = await ejecutarOrden(linea('type "hola"'), ctx, { nativo: crearPuertoNativo(inv) }, { confirmado: true });
      expect(r, motivo).toMatchObject({ ok: false, ejecutado: false, codigo });
      expect(r.motivo?.startsWith(`${motivo}:`), r.motivo).toBe(true);
    }
    expect(codigoDeMotivoNativo(undefined)).toBe("no_target_app");
    expect(codigoDeMotivoNativo("puerta_apagada")).toBe("native_gate_missing");
  });

  it("FF1221NR: own_window, sin_vigia y sesion_remota tienen su código y su texto", () => {
    expect(codigoDeMotivoNativo("own_window")).toBe("level_denied");
    expect(codigoDeMotivoNativo("sesion_remota")).toBe("level_denied");
    expect(codigoDeMotivoNativo("sin_vigia")).toBe("native_gate_missing");
    for (const m of ["own_window", "sin_vigia", "sesion_remota"]) {
      expect(MOTIVOS_NATIVOS[m], m).toBeTruthy();
    }
    expect(MOTIVOS_NATIVOS.own_window).toContain("StarSeed");
  });

  it("ante la duda (respuesta rara) no se da por ejecutado", async () => {
    const inv = invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC, control_entrada_propia: { ok: "true" } });
    const r = await ejecutarOrden(linea("click 1 1"), ctx, { nativo: crearPuertoNativo(inv) }, { confirmado: true });
    expect(r.ejecutado).toBe(false);
  });
});

describe("tabla nativa #N", () => {
  it("nunca deja pasar el valor de un campo seguro y descarta filas rotas", () => {
    const t = normalizarTabla({ ...TABLA, filas: [...TABLA.filas, { n: "x" }, null, { n: 9, rol: "AXButton", x: NaN, y: 0, w: 1, h: 1 }] })!;
    expect(t.filas).toHaveLength(3);
    expect(t.filas[2]).not.toHaveProperty("valor");
    expect(JSON.stringify(t)).not.toContain("no-debe-salir");
    // Una fila sin `seguro` cuenta como segura (falla cerrado).
    expect(normalizarTabla({ tabla: "p1", filas: [{ n: 1, rol: "AXTextField", nombre: "", x: 0, y: 0, w: 1, h: 1, valor: "v" }], recortada: false })!.filas[0].valor).toBeUndefined();
    expect(normalizarTabla({ tabla: "../x", filas: [] })).toBeNull();
    expect(normalizarTabla(null)).toBeNull();
  });

  it("pasa de puntos globales al cuadro del modelo y da las líneas y la tabla del parser", () => {
    const t = normalizarTabla(TABLA)!;
    const pantalla = { id: 1, x: 0, y: 0, anchoPt: 1000, altoPt: 500, escala: 2 };
    const infos = infosDeTablaNativa(t, pantalla, { ancho: 500, alto: 250 });
    expect(infos[0]).toMatchObject({ n: 1, role: "AXButton", title: "Aceptar", x: 50, y: 25, w: 40, h: 10, layer: "dialog" });
    const pub = publicarTablaNativa(t, { ancho: 500, alto: 250 }, pantalla);
    expect(pub.lineas[0]).toBe('#1 button "Aceptar" (in open dialog) @70,30');
    expect(pub.lineas[1]).toContain('= "gatos"');
    expect(pub.lineas.join("\n")).not.toContain("no-debe-salir");
    expect(pub.gramatica.table).toBe("p3");
    const o = linea('type #2 "hola"', pub.gramatica);
    expect(o.verbo).toBe("el_type");
    expect((o.args as { table?: string | null }).table).toBe("p3");
  });

  it("la observación de la neurona propia usa la tabla nativa; sin puerta, no hay observación", async () => {
    const inv = invocadorFalso({ control_tabla_elementos_propia: { ok: true, tabla: TABLA } });
    const obs = await observarNeuronaPropia(inv, { pantalla: { id: 1, x: 0, y: 0, anchoPt: 1000, altoPt: 500, escala: 2 } });
    expect(obs).toMatchObject({ ancho: 1000, alto: 500, app: "com.apple.Safari", recortada: false, foco: null });
    expect(obs!.elementos).toHaveLength(3);
    const no = invocadorFalso({ control_tabla_elementos_propia: { ok: false, motivo: "puerta_apagada" } });
    expect(await observarNeuronaPropia(no, {})).toBeNull();
  });

  it("crearControlDirecto en la neurona propia usa la puerta real y su tabla", async () => {
    const inv = invocadorFalso({
      control_puerta_propia_estado: ESTADO_MAC,
      control_tabla_elementos_propia: { ok: true, tabla: TABLA },
      control_entrada_propia: { ok: true },
    });
    const control = crearControlDirecto({ destino: "neurona-propia", modo: "conducir", invocarNativo: inv, pantalla: { id: 1, x: 0, y: 0, anchoPt: 1000, altoPt: 500, escala: 2 } });
    const r = await control.ejecutor.ejecutar(linea("press #1", publicarTablaNativa(normalizarTabla(TABLA)!, { ancho: 1000, alto: 500 }).gramatica), { confirmado: true });
    expect(r).toMatchObject({ ejecutado: true, via: "nativo-propio" });
    const sobre = (inv.mock.calls.find((c) => c[0] === "control_entrada_propia")![1] as { sobre: { elemento: unknown } }).sobre;
    expect(sobre.elemento).toEqual({ tabla: "p3", n: 1, accion: "press" });
    // Sin invocador (navegador), lo de siempre: no hay puerta y se dice.
    const sin = crearControlDirecto({ destino: "neurona-propia", modo: "conducir", invocarNativo: null });
    expect((await sin.ejecutor.ejecutar(linea("click 1 1"), { confirmado: true })).codigo).toBe("native_gate_missing");
  });
});

describe("FF1221NI · tabla nativa en cada sistema y detalle de los rechazos", () => {
  const pantalla = { id: 1, x: 0, y: 0, anchoPt: 1000, altoPt: 500, escala: 1 };
  const ctx: ContextoEjecucion = { destino: "neurona-propia", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1000, alto: 500 }, pantalla };

  it("Linux en Wayland: rectángulos de ventana sin posición en pantalla; no se finge, pero #N sigue valiendo", () => {
    const t = normalizarTabla({ ...TABLA, tabla: "l4", coordenadas: "ventana" })!;
    expect(t.coordenadas).toBe("ventana");
    const infos = infosDeTablaNativa(t, pantalla, { ancho: 500, alto: 250 });
    // Sin posición: ningún clic por coordenadas «cae» sobre estas filas (la compuerta no se fía de un sitio inventado).
    for (const i of infos) expect([i.x, i.y, i.w, i.h].every(Number.isFinite), JSON.stringify(i)).toBe(false);
    const pub = publicarTablaNativa(t, { ancho: 500, alto: 250 }, pantalla);
    expect(pub.lineas[0]).toBe('#1 button "Aceptar" (in open dialog) (no screen position: use #1)');
    for (const l of pub.lineas) expect(l).not.toMatch(/@-?\d+,-?\d+/);
    expect(pub.lineas.join("\n")).not.toContain("no-debe-salir");
    const o = linea("press #1", pub.gramatica);
    expect(o.verbo).toBe("el_press");
    expect((o.args as { table?: string | null }).table).toBe("l4");
  });

  it("X11, Windows y Android: coordenadas globales como en macOS; un valor desconocido de coordenadas falla cerrado", () => {
    for (const id of ["l2", "w5", "a9"]) {
      const t = normalizarTabla({ ...TABLA, tabla: id })!;
      expect(t.coordenadas).toBeUndefined();
      expect(publicarTablaNativa(t, { ancho: 500, alto: 250 }, { ...pantalla, anchoPt: 1000, altoPt: 500 }).lineas[0]).toBe('#1 button "Aceptar" (in open dialog) @70,30');
    }
    // Algo que no es «pantalla» ni «ventana»: no se sabe en qué espacio está, así que tampoco se da posición.
    const raro = normalizarTabla({ ...TABLA, coordenadas: "otra-cosa" })!;
    expect(raro.coordenadas).toBe("ventana");
  });

  it("observar la neurona propia en Wayland da filas sin posición", async () => {
    const inv = invocadorFalso({ control_tabla_elementos_propia: { ok: true, tabla: { ...TABLA, tabla: "l9", coordenadas: "ventana" } } });
    const obs = await observarNeuronaPropia(inv, { pantalla });
    const lineas = obs?.elementos ?? [];
    expect(lineas.length).toBe(3);
    expect(lineas.every((l) => l.includes("no screen position"))).toBe(true);
    expect(obs!.tabla!.table).toBe("l9");
  });

  it("un rechazo con detalle lo enseña tras el motivo, corto y en una línea", async () => {
    const inv = invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC, control_entrada_propia: { ok: false, motivo: "stale_target", detalle: "stale_target: label changed\nsegunda" + "x".repeat(400) } });
    const r = await ejecutarOrden(linea("click 1 1"), ctx, { nativo: crearPuertoNativo(inv) }, { confirmado: true });
    expect(r).toMatchObject({ ok: false, ejecutado: false, codigo: "stale_target" });
    expect(r.motivo?.startsWith("stale_target:"), r.motivo).toBe(true);
    expect(r.motivo).toContain("(stale_target: label changed)");
    expect(r.motivo).not.toContain("segunda");
    const sin = invocadorFalso({ control_puerta_propia_estado: ESTADO_MAC, control_entrada_propia: { ok: false, motivo: "fallo_sistema", detalle: 7 } });
    const r2 = await ejecutarOrden(linea("click 1 1"), ctx, { nativo: crearPuertoNativo(sin) }, { confirmado: true });
    expect(r2.motivo).toBe(motivoLegible("fallo_sistema"));
    expect(motivoLegible("sin_soporte", "wayland: sin inyección")).toBe(`${motivoLegible("sin_soporte")} (wayland: sin inyección)`);
  });
});

describe("el ajuste de la puerta propia NO viaja con la cuenta", () => {
  it("ninguna clave de SYNCED_KEYS es de la puerta propia", () => {
    for (const k of SYNCED_KEYS as readonly string[]) expect(k, k).not.toMatch(/puerta.?propia|entrada.?propia|native.?gate/i);
    expect(SYNCED_KEYS as readonly string[]).not.toContain(ARCHIVO_PUERTA_PROPIA);
  });

  it("ni localStorage ni los perfiles de control la llevan", () => {
    const fuente = leer("src/lib/control-directo/puerta-propia.ts");
    expect(fuente).not.toMatch(/localStorage|sessionStorage|guardarAjustesControl/);
    const perfil = exportarPerfilControl(leerAjustesControl(), "p", "2026-12-21T00:00:00.000Z");
    expect(perfil).not.toMatch(/puerta.?propia|concedida/i);
    expect(leer("src/lib/settings-sync.ts")).not.toMatch(/puerta.?propia/i);
  });
});
