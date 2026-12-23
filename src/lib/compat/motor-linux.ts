/*
 * Programas de otros sistemas (CMP1223A) · el Linux integrado. Un PC de Intel de 32 bits emulado con v86
 * (WebAssembly) dentro de la página: corre igual en la web, Android, iPhone, Mac, Windows y Linux, sin instalar
 * nada, sin internet dentro y viendo solo los archivos que se le pasan.
 * Los archivos viven en public/otros-sistemas y se construyen con scripts/compat/linux-integrado/construir.sh.
 * Solo navegador; se carga a demanda (nunca desde el layout raíz).
 */

const BASE = "/otros-sistemas/";
const MEMORIA_MB = 128;
const ESPERA_ARRANQUE_MS = 60_000;

interface Emulador {
  add_listener(evento: string, cb: (dato: number) => void): void;
  serial_send_bytes(puerto: number, datos: Uint8Array): void;
  create_file(ruta: string, datos: Uint8Array): Promise<void>;
  read_file(ruta: string): Promise<Uint8Array>;
  destroy(): Promise<void>;
}

interface Manifiesto {
  archivos: Record<string, { bytes: number; sha256: string }>;
}

export interface FinPrograma {
  codigo: number;
  /** Nombres (dentro de la carpeta de intercambio) de lo que cambió o se creó. */
  cambiados: string[];
}

export interface LinuxIntegrado {
  /** Manda teclas a la terminal. */
  teclear(texto: string): void;
  /** Copia el archivo dentro, lo abre y espera a que termine. */
  abrir(nombre: string, datos: Uint8Array): Promise<FinPrograma>;
  leer(nombre: string): Promise<Uint8Array>;
  parar(): Promise<void>;
}

/** Nombre seguro dentro del Linux: sin tildes, espacios ni signos que la terminal interprete. Conserva la extensión. */
export function nombreInterno(nombre: string): string {
  const base = (nombre.split(/[\\/]/).pop() ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const limpio = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[-.]+/, "");
  return limpio.slice(-80).replace(/^[-.]+/, "") || "programa";
}

/** Lee los avisos de la segunda línea serie («@listo», «@archivo x», «@fin n»). Devuelve lo que quedó a medias. */
export function leerAvisos(texto: string, cb: { listo(): void; archivo(n: string): void; fin(c: number): void }): string {
  const lineas = texto.split("\n");
  const resto = lineas.pop() ?? "";
  for (const cruda of lineas) {
    const l = cruda.replace(/\r$/, "");
    if (l === "@listo") cb.listo();
    else if (l.startsWith("@archivo ")) cb.archivo(l.slice(9));
    else if (/^@fin \d+$/.test(l)) cb.fin(Number(l.slice(5)));
  }
  return resto;
}

async function bajar(nombre: string, m: Manifiesto): Promise<ArrayBuffer> {
  const r = await fetch(BASE + nombre);
  if (!r.ok) throw new Error(`No se pudo cargar una parte del Linux integrado (${nombre}).`);
  const datos = await r.arrayBuffer();
  const esperado = m.archivos[nombre];
  if (!esperado || datos.byteLength !== esperado.bytes) throw new Error(`Una parte del Linux integrado llegó incompleta (${nombre}).`);
  // `crypto.subtle` no existe en http fuera de localhost: ahí basta el tamaño.
  if (globalThis.crypto?.subtle) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", datos));
    const hex = Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
    if (hex !== esperado.sha256) throw new Error(`Una parte del Linux integrado llegó dañada (${nombre}).`);
  }
  return datos;
}

export async function arrancarLinux(o: { onSalida: (texto: string) => void }): Promise<LinuxIntegrado> {
  const respuesta = await fetch(BASE + "manifiesto.json");
  if (!respuesta.ok) throw new Error("Falta el Linux integrado en esta versión de StarSeed OS.");
  const m = (await respuesta.json()) as Manifiesto;
  const [modulo, bios, vga, nucleo, base] = await Promise.all([
    import(/* webpackIgnore: true */ `${BASE}libv86.mjs`) as Promise<{ V86: new (opciones: Record<string, unknown>) => Emulador }>,
    bajar("seabios.bin", m), bajar("vgabios.bin", m), bajar("nucleo.bin", m), bajar("base.cpio.xz", m),
  ]);
  const emu = new modulo.V86({
    wasm_path: `${BASE}v86.wasm`,
    memory_size: MEMORIA_MB * 1024 * 1024,
    vga_memory_size: 2 * 1024 * 1024,
    bios: { buffer: bios },
    vga_bios: { buffer: vga },
    bzimage: { buffer: nucleo },
    initrd: { buffer: base },
    cmdline: "console=ttyS0 quiet loglevel=1 tsc=reliable random.trust_cpu=on",
    filesystem: {},
    uart1: true,
    autostart: true,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
  });

  const deco = new TextDecoder();
  let pendiente: number[] = [];
  let avisado = false;
  emu.add_listener("serial0-output-byte", (b) => {
    pendiente.push(b);
    if (avisado) return;
    avisado = true;
    // La salida llega octeto a octeto: se entrega por tandas para no repintar miles de veces.
    setTimeout(() => {
      avisado = false;
      const t = deco.decode(Uint8Array.from(pendiente), { stream: true });
      pendiente = [];
      if (t) o.onSalida(t);
    }, 30);
  });

  let resto = "";
  let cambiados: string[] = [];
  let alAcabar: ((f: FinPrograma) => void) | null = null;
  let alListo: () => void = () => {};
  const listo = new Promise<void>((r) => { alListo = r; });
  const deco1 = new TextDecoder();
  emu.add_listener("serial1-output-byte", (b) => {
    resto += deco1.decode(Uint8Array.of(b), { stream: true });
    if (b !== 10) return;
    resto = leerAvisos(resto, {
      listo: () => alListo(),
      archivo: (n) => cambiados.push(n),
      fin: (codigo) => { const f = alAcabar; alAcabar = null; f?.({ codigo, cambiados }); cambiados = []; },
    });
  });

  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      listo,
      new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("El Linux integrado no arrancó a tiempo.")), ESPERA_ARRANQUE_MS); }),
    ]);
  } catch (e) {
    await emu.destroy();
    throw e;
  } finally {
    clearTimeout(reloj);
  }

  const teclear = (t: string) => emu.serial_send_bytes(0, new TextEncoder().encode(t));
  let conPython = false;
  return {
    teclear,
    async abrir(nombre, datos) {
      if (alAcabar) throw new Error("Ya hay un programa abierto.");
      if (/\.py$/i.test(nombre) && !conPython) {
        await emu.create_file("python.sqsh", new Uint8Array(await bajar("python.sqsh", m)));
        conPython = true;
      }
      await emu.create_file(nombre, datos);
      const fin = new Promise<FinPrograma>((r) => { alAcabar = r; });
      teclear(`correr ${nombre}\n`);
      return fin;
    },
    leer: (nombre) => emu.read_file(nombre),
    parar: () => emu.destroy(),
  };
}
