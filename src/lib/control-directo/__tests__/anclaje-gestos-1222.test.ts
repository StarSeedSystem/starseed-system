// @vitest-environment jsdom
/**
 * FFV1222B · Anclaje visual: la orden «point» en la sesión, con sus topes
 * (FF-GRA-22, FF-CAP-17..21, FF-CFG-21). La compuerta es la real; motores, reloj, captura y tabla son falsos:
 * sin red ni esperas. Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, expect, it } from "vitest";
import type { AjustesAnclaje, MotorAnclaje, RespuestaMotor } from "../anclaje";
import { ejecutarAnclajeGesto, esAnclajeVisual, esModoGuia, type OpcionesAnclajeGesto } from "../anclaje-gestos";
import type { CapturaAnclaje } from "../anclaje-privacidad";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { crearControlDirecto, type ControlDirecto, type OpcionesControlDirecto } from "../crear-control";
import { parsearLinea, tablaDeElementos, type ElementoTabla, type Orden } from "../gramatica";
import { ajustesPorDefecto } from "../perfil";
import { crearPlanificadorFalso, type DecisorFn } from "../sesion";
import type { InfoElemento } from "../tabla-elementos";

const CUADRO = { ancho: 1280, alto: 800 };
const captura: CapturaAnclaje = { imagen: "data:image/jpeg;base64,AA", ...CUADRO, contrasenasTapadas: true };
const boton = (title: string): InfoElemento => ({ role: "AXButton", title, x: 700, y: 100, w: 80, h: 20 });
/** El centro de `boton`. */
const CENTRO = "740 110";
const vision = (localizar: MotorAnclaje["localizar"] = async () => ({ x: 740, y: 110, confianza: 0.9 }) as RespuestaMotor): MotorAnclaje => ({ id: "falso", fuente: "vision-local", localizar });
const con = (anclaje: AjustesAnclaje["anclaje"] = {}) => (): AjustesAnclaje => ({ ...ajustesPorDefecto(), anclaje });
const tranquilo: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });

function orden(linea: string, elementos?: Record<number, ElementoTabla>): Orden {
  const p = parsearLinea(linea, { ...CUADRO, ...(elementos ? { elementos: tablaDeElementos(elementos) } : {}) });
  if (p?.tipo !== "orden") throw new Error(linea);
  return p;
}

interface Montaje {
  linea: string;
  infos?: InfoElemento[];
  motores?: MotorAnclaje[];
  /** ¿Cambia la pantalla al pulsar? */
  cambia?: boolean;
  ajustes?: () => AjustesAnclaje;
  alSalir?: (raw: string, c: ControlDirecto) => void;
  control?: OpcionesControlDirecto;
}

/** Una sesión con la compuerta real; el ejecutor solo anota lo que le llega. */
function montar({ linea, infos = [], motores = [], cambia = true, ajustes = con(), alSalir, control: extra }: Montaje) {
  const salidas: string[] = [];
  const pantalla = { version: 0 };
  const reloj = { t: 0 };
  const planificador = crearPlanificadorFalso([[linea], ["done"]]);
  const control: ControlDirecto = crearControlDirecto({
    modo: "conducir",
    planificador,
    decisor: tranquilo,
    ejecutor: async (a) => {
      const raw = a.orden?.raw ?? a.tipo;
      if (a.tipo !== "done") salidas.push(raw);
      if (cambia && raw.startsWith("click")) pantalla.version += 1;
      alSalir?.(raw, control);
      return { ok: true };
    },
    observar: () => ({ ...CUADRO, infos, firma: `v${pantalla.version}` }),
    esperarPantalla: async () => {},
    bloqueos: crearRegistroBloqueos(),
    reloj: () => reloj.t,
    anclaje: { motores, capturar: async () => captura, ajustes },
    ...extra,
  });
  const clics = () => salidas.filter((s) => s.startsWith("click"));
  return { control, salidas, clics, pantalla, reloj, planificador };
}
const PETICION = "prepara la nota de hoy";

describe("qué clase de «point» es", () => {
  it("con instrucción busca y pulsa; con X Y o con #N solo señala", () => {
    const tipos = [orden('point "el botón Publicar"'), orden('point 500 300 "botón"'), orden("point #1", { 1: boton("Publicar") })];
    expect(tipos.map(esAnclajeVisual)).toEqual([true, false, false]);
    expect(tipos.map(esModoGuia)).toEqual([false, true, true]);
  });
});

describe("la sesión ejecuta point \"instrucción\"", () => {
  it("con el elemento en la tabla no usa la visión: señala y luego pulsa una vez", async () => {
    let miradas = 0;
    const m = montar({ linea: 'point "el botón Archivar"', infos: [boton("Archivar")], motores: [vision(async () => ((miradas += 1), null))] });
    const r = await m.control.ejecutar(PETICION);
    expect(r.final).toBe("done");
    expect(m.salidas).toEqual([`point ${CENTRO} "el botón Archivar"`, `click ${CENTRO}`]);
    expect(miradas).toBe(0);
    expect(r.confirmadas).toContain('point "el botón Archivar" (ok)');
  });

  it("«Borrar todo» encontrado por visión pide la misma confirmación que por la tabla, aunque la instrucción no lo diga", async () => {
    const infos = [boton("Borrar todo")];
    const directo = montar({ linea: `click ${CENTRO}`, infos });
    await directo.control.ejecutar(PETICION);
    const m = montar({ linea: 'point "el icono rojo"', infos, motores: [vision()] });
    expect((await m.control.ejecutar(PETICION)).final).toBe("needs_confirmation");
    expect(m.clics()).toEqual([]);
    expect(m.control.resultado.pendiente).toMatchObject({ linea: `click ${CENTRO}`, razon: directo.control.resultado.pendiente?.razon });
    expect((await m.control.confirmar(true)).final).toBe("done");
    expect(m.clics()).toEqual([`click ${CENTRO}`]);
  });

  it("si bajo el punto no hay nada en la tabla, la instrucción también cuenta para preguntar; un «no» no pulsa", async () => {
    const m = montar({ linea: 'point "el botón Borrar todo"', motores: [vision()] });
    expect((await m.control.ejecutar(PETICION)).final).toBe("needs_confirmation");
    await m.control.confirmar(false);
    expect(m.clics()).toEqual([]);
  });

  it("si la pantalla no cambia pulsa como mucho dos veces, y los topes de los ajustes valen", async () => {
    const pulsar = async (pulsaciones: number) => {
      const m = montar({ linea: 'point "Archivar"', infos: [boton("Archivar")], cambia: false, ajustes: con({ pulsaciones }) });
      const r = await m.control.ejecutar(PETICION);
      return [m.clics().length, r.plan.find((l) => l.linea.startsWith("point"))?.codigo];
    };
    expect(await pulsar(5)).toEqual([2, "sin_cambio_despues_de_pulsar"]);
    expect(await pulsar(1)).toEqual([1, "sin_cambio_despues_de_pulsar"]);
  });

  it("sin firma de la pantalla no se puede comparar: no pulsa otra vez a ciegas", async () => {
    const m = montar({ linea: 'point "Archivar"', control: { observar: () => ({ ...CUADRO, infos: [boton("Archivar")] }) } });
    await m.control.ejecutar(PETICION);
    expect(m.clics()).toHaveLength(1);
  });

  it("tu entrada entre encontrar y pulsar lo para en el acto; al reanudar vuelve a buscar", async () => {
    let interrumpe = true;
    const m = montar({
      linea: 'point "Archivar"',
      infos: [boton("Archivar")],
      alSalir: (raw, c) => {
        if (!interrumpe || !raw.startsWith("point")) return;
        interrumpe = false;
        c.registrarEntradaUsuario();
      },
    });
    expect((await m.control.ejecutar(PETICION)).final).toBe("paused");
    expect(m.clics()).toEqual([]);
    expect(m.control.resultado.pendiente?.linea).toBe('point "Archivar"');
    m.reloj.t += 2000;
    expect((await m.control.reanudar()).final).toBe("done");
    expect(m.clics()).toEqual([`click ${CENTRO}`]);
  });

  it("Esc dos veces corta una búsqueda que no contesta", async () => {
    const m = montar({
      linea: 'point "el icono rojo"',
      motores: [vision(() => {
        m.control.registrarEsc();
        m.control.registrarEsc();
        return new Promise(() => {});
      })],
    });
    expect((await m.control.ejecutar(PETICION)).final).toBe("stopped");
    expect(m.salidas).toEqual([]);
  });

  it("si la pantalla cambia mientras busca, ese punto no se pulsa", async () => {
    const m = montar({
      linea: 'point "el icono rojo"',
      motores: [vision(async () => {
        m.pantalla.version += 1;
        return { x: 740, y: 110, confianza: 0.9 };
      })],
    });
    const r = await m.control.ejecutar(PETICION);
    expect(m.clics()).toEqual([]);
    expect(r.plan.find((l) => l.linea.startsWith("point"))?.codigo).toBe("target_changed");
  });

  it("en modo guía solo señala; en ensayo no sale nada", async () => {
    const guia = montar({ linea: 'point "Borrar todo"', infos: [boton("Borrar todo")], control: { modo: "guia" } });
    expect((await guia.control.ejecutar(PETICION)).final).toBe("done");
    expect(guia.salidas).toEqual([`point ${CENTRO} "Borrar todo"`]);
    const ensayo = montar({ linea: 'point "Archivar"', infos: [boton("Archivar")], control: { modo: "ensayo" } });
    await ensayo.control.ejecutar(PETICION);
    expect(ensayo.salidas).toEqual([]);
  });

  it("sin visión lo dice y no pulsa; el modelo solo conoce «point» si hay con qué buscar", async () => {
    const sin = montar({ linea: 'point "el icono rojo"' });
    const r = await sin.control.ejecutar(PETICION);
    expect(r.plan.find((l) => l.linea.startsWith("point"))).toMatchObject({ ejecutada: false, codigo: "sin_motor" });
    expect(sin.salidas).toEqual([]);
    expect(sin.planificador.llamadas[0].sistema).not.toContain("Pointer lane");
    const conVision = montar({ linea: "done", motores: [vision()] });
    await conVision.control.ejecutar(PETICION);
    expect(conVision.planificador.llamadas[0].sistema).toContain("Pointer lane");
  });
});

describe("ejecutarAnclajeGesto", () => {
  const gesto = (extra: Partial<OpcionesAnclajeGesto>) => {
    const pasos: string[] = [];
    const paso = (nombre: string) => async () => (pasos.push(nombre), { ok: true });
    const opciones: OpcionesAnclajeGesto = {
      instruccion: "Archivar", tabla: { entradas: [{ info: boton("Archivar") }], recortada: false, cuadro: CUADRO }, captura: null, motores: [],
      ajustes: con()(), ctxEjecucion: {}, senalar: paso("señala"), pulsar: paso("pulsa"), pantallaCambio: async () => true, ...extra,
    };
    return ejecutarAnclajeGesto(opciones).then((r) => ({ r, pasos }));
  };

  it("señala antes de pulsar y dice de dónde salió el punto", async () => {
    const { r, pasos } = await gesto({});
    expect(pasos).toEqual(["señala", "pulsa"]);
    expect(r).toMatchObject({ ok: true, intentos: 1, fuente: "tabla", punto: { x: 740, y: 110 } });
  });

  it("con la parada o tu entrada activas no pulsa", async () => {
    for (const ctxEjecucion of [{ dobleEscActivo: true }, { entradaUsuarioActiva: true }]) {
      const { r, pasos } = await gesto({ ctxEjecucion });
      expect(pasos).toEqual(["señala"]);
      expect(r).toMatchObject({ ok: false, intentos: 0, motivo: "interrumpido" });
    }
  });
});
