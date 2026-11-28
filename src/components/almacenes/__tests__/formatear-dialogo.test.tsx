import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  Almacen,
  ContenidoResumido,
  ModalidadAlmacen,
  TipoAlmacen,
  esDiscoSistema,
  formatearBytes,
  nombreTipoAlmacen,
  nombreModalidad,
  formatosParaSistema,
  validarConfirmacionEscrita,
  comandoFormateo,
} from "@/lib/almacenes";
import { FormatearDialogo } from "../formatear-dialogo";
import { AppearanceProvider } from "@/context/appearance-context";

const ALMACEN_USB: Almacen = {
  idVolumen: "vol-1234-5678",
  numeroSerie: "SN-ABCD-1234",
  tipo: TipoAlmacen.EXTRAIBLE,
  nombre: "Mi USB",
  modalidad: ModalidadAlmacen.SECUNDARIO,
  medidas: {
    totalBytes: BigInt(128) * BigInt(1_073_741_824),
    libreBytes: BigInt(64) * BigInt(1_073_741_824),
    velocidadLecturaMbps: 300,
    velocidadEscrituraMbps: 200,
    salud: "buena",
    sistemaArchivos: "exfat",
    enLinea: true,
    neuronaId: "neurona-1",
  },
  rutaMontaje: "/Volumes/Mi USB",
  fechaDeteccion: new Date().toISOString(),
  fechaUltimaConexion: new Date().toISOString(),
};

const ALMACEN_SISTEMA: Almacen = {
  ...ALMACEN_USB,
  tipo: TipoAlmacen.DISCO_INTERNO,
  nombre: "Macintosh HD",
  rutaMontaje: "/",
  medidas: { ...ALMACEN_USB.medidas, neuronaId: "sistema" },
};

const CONTENIDO_CON_UNICA_COPIA: ContenidoResumido = {
  totalArchivos: 150,
  totalBytes: BigInt(32) * BigInt(1_073_741_824),
  porTipo: { imagen: { count: 50, bytes: BigInt(16) * BigInt(1_073_741_824) }, documento: { count: 100, bytes: BigInt(16) * BigInt(1_073_741_824) } },
  cerebrosParciales: ["cerebro-fotos"],
  unicaCopiaDe: ["cerebro-fotos"],
  avisoUnicaCopia: true,
};

const CONTENIDO_SIN_UNICA_COPIA: ContenidoResumido = {
  totalArchivos: 10,
  totalBytes: BigInt(1) * BigInt(1_073_741_824),
  porTipo: { video: { count: 10, bytes: BigInt(1) * BigInt(1_073_741_824) } },
  cerebrosParciales: [],
  unicaCopiaDe: [],
  avisoUnicaCopia: false,
};

const pintar = (props: Partial<Parameters<typeof FormatearDialogo>[0]> = {}) =>
  render(
    <AppearanceProvider>
      <FormatearDialogo
        almacen={ALMACEN_USB}
        sistema="macos"
        onCerrar={vi.fn()}
        onFormatear={vi.fn(async () => ({ ok: true }))}
        onRenombrar={vi.fn(async () => ({ ok: true }))}
        onMontar={vi.fn(async () => ({ ok: true }))}
        onDesmontar={vi.fn(async () => ({ ok: true }))}
        {...props}
      />
    </AppearanceProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Funciones puras de formateo (src/lib/almacenes/formateo.ts)", () => {
  describe("esDiscoSistema", () => {
    it("detecta disco interno con neuronaId sistema", () => {
      expect(esDiscoSistema(ALMACEN_SISTEMA)).toBe(true);
    });
    it("detecta montaje raíz /", () => {
      const a = { ...ALMACEN_USB, rutaMontaje: "/" };
      expect(esDiscoSistema(a)).toBe(true);
    });
    it("detecta montaje System/Volumes/Data", () => {
      const a = { ...ALMACEN_USB, rutaMontaje: "/System/Volumes/Data" };
      expect(esDiscoSistema(a)).toBe(true);
    });
    it("detecta unidad Windows C:\\", () => {
      const a = { ...ALMACEN_USB, rutaMontaje: "C:\\" };
      expect(esDiscoSistema(a)).toBe(true);
    });
    it("no marca USB extraíble como sistema", () => {
      expect(esDiscoSistema(ALMACEN_USB)).toBe(false);
    });
  });

  describe("formatearBytes", () => {
    it("formatea GB con un decimal", () => {
      expect(formatearBytes(BigInt(128) * BigInt(1_073_741_824))).toBe("128.0 GB");
    });
    it("formatea MB cuando es menor a 1 GB", () => {
      expect(formatearBytes(BigInt(512) * BigInt(1_048_576))).toBe("512 MB");
    });
    it("formatea 0 bytes", () => {
      expect(formatearBytes(BigInt(0))).toBe("0 MB");
    });
  });

  describe("nombreTipoAlmacen", () => {
    it("devuelve etiqueta legible para cada tipo", () => {
      expect(nombreTipoAlmacen(TipoAlmacen.EXTRAIBLE)).toBe("Extraíble (USB/SD)");
      expect(nombreTipoAlmacen(TipoAlmacen.DISCO_INTERNO)).toBe("Disco interno");
      expect(nombreTipoAlmacen(TipoAlmacen.RED)).toBe("Red (NAS/servidor)");
      expect(nombreTipoAlmacen(TipoAlmacen.NUBE)).toBe("Nube");
      expect(nombreTipoAlmacen(TipoAlmacen.NEURONA)).toBe("Neurona");
      expect(nombreTipoAlmacen(TipoAlmacen.NODO)).toBe("Nodo de la malla");
    });
  });

  describe("nombreModalidad", () => {
    it("devuelve etiqueta legible para cada modalidad", () => {
      expect(nombreModalidad(ModalidadAlmacen.CEREBRO_COMPLETO)).toBe("Cerebro completo");
      expect(nombreModalidad(ModalidadAlmacen.PARTE)).toBe("Parte de un cerebro");
      expect(nombreModalidad(ModalidadAlmacen.REPLICA)).toBe("Réplica independiente");
      expect(nombreModalidad(ModalidadAlmacen.RESPALDO_VIVO)).toBe("Respaldo vivo");
      expect(nombreModalidad(ModalidadAlmacen.NEURONA_NODO)).toBe("Neurona/nodo almacén");
      expect(nombreModalidad(ModalidadAlmacen.SECUNDARIO)).toBe("Secundario (cachés/regenerables)");
    });
  });

  describe("formatosParaSistema", () => {
    it("linux tiene ext4, btrfs, exfat, fat32, ntfs", () => {
      const f = formatosParaSistema("linux").map((x) => x.id);
      expect(f).toContain("ext4");
      expect(f).toContain("btrfs");
      expect(f).toContain("exfat");
      expect(f).toContain("fat32");
      expect(f).toContain("ntfs");
      expect(f).not.toContain("apfs");
    });
    it("macos tiene exfat, fat32, ntfs, apfs", () => {
      const f = formatosParaSistema("macos").map((x) => x.id);
      expect(f).toContain("exfat");
      expect(f).toContain("fat32");
      expect(f).toContain("ntfs");
      expect(f).toContain("apfs");
      expect(f).not.toContain("ext4");
      expect(f).not.toContain("btrfs");
    });
    it("windows tiene exfat, fat32, ntfs", () => {
      const f = formatosParaSistema("windows").map((x) => x.id);
      expect(f).toContain("exfat");
      expect(f).toContain("fat32");
      expect(f).toContain("ntfs");
      expect(f).not.toContain("apfs");
      expect(f).not.toContain("ext4");
    });
    it("android no tiene formatos (guía a ajustes)", () => {
      expect(formatosParaSistema("android")).toHaveLength(0);
    });
  });

  describe("validarConfirmacionEscrita", () => {
    it("acepta coincidencia exacta ignorando mayúsculas/minúsculas y espacios", () => {
      expect(validarConfirmacionEscrita("Mi USB", "Mi USB")).toBe(true);
      expect(validarConfirmacionEscrita("Mi USB", "mi usb")).toBe(true);
      expect(validarConfirmacionEscrita("Mi USB", "  Mi USB  ")).toBe(true);
    });
    it("rechaza nombre distinto", () => {
      expect(validarConfirmacionEscrita("Mi USB", "Otro USB")).toBe(false);
      expect(validarConfirmacionEscrita("Mi USB", "")).toBe(false);
      expect(validarConfirmacionEscrita("Mi USB", "mi")).toBe(false);
    });
  });

  describe("comandoFormateo", () => {
    it("linux genera mkfs", () => {
      const cmd = comandoFormateo("ext4", "/dev/sdb1", "Mi USB", "linux");
      expect(cmd).toContain("mkfs.ext4");
      expect(cmd).toContain("Mi USB");
      expect(cmd).toContain("/dev/sdb1");
    });
    it("macos genera diskutil", () => {
      const cmd = comandoFormateo("apfs", "/dev/disk2", "Mi USB", "macos");
      expect(cmd).toContain("diskutil eraseDisk");
      expect(cmd).toContain("APFS");
      expect(cmd).toContain("Mi USB");
    });
    it("windows genera Format-Volume", () => {
      const cmd = comandoFormateo("ntfs", "E:", "Mi USB", "windows");
      expect(cmd).toContain("Format-Volume");
      expect(cmd).toContain("NTFS");
      expect(cmd).toContain("Mi USB");
    });
    it("android devuelve guía", () => {
      const cmd = comandoFormateo("exfat", "", "Mi USB", "android");
      expect(cmd).toContain("Ajustes");
      expect(cmd).toContain("Almacenamiento");
    });
  });
});

describe("FormatearDialogo (integración)", () => {
  it("muestra resumen del medio y no deja formatear disco del sistema", async () => {
    const onCerrar = vi.fn();
    pintar({ almacen: ALMACEN_SISTEMA, onCerrar });
    await screen.findByText(/Disco del sistema — acción no permitida/);
    expect(onCerrar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Cerrar/ }));
    expect(onCerrar).toHaveBeenCalled();
  });

  it("monta con resumen de contenido y formatos para macOS", async () => {
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA });
    await screen.findByText(/Formatear medio/);
    expect(await screen.findByText(/Mi USB/)).toBeInTheDocument();
    expect(await screen.findByText(/Extraíble \(USB\/SD\)/)).toBeInTheDocument();
    expect(await screen.findByText(/128.0 GB/)).toBeInTheDocument();
    expect(await screen.findByText(/exFAT/)).toBeInTheDocument();
  });

it("avisa de única copia y exige confirmación escrita (case-insensitive)", async () => {
    pintar({ contenido: CONTENIDO_CON_UNICA_COPIA });
    await screen.findByText(/Formatear medio/);
    await userEvent.click(screen.getByRole("button", { name: /Continuar a confirmación/ }));
    await screen.findByText(/Confirmación requerida/);
    expect(await screen.findByText(/única copia/)).toBeInTheDocument();
    expect(await screen.findByText(/cerebro-fotos/)).toBeInTheDocument();

    const input = screen.getByLabelText(/Escribe «Mi USB» para confirmar/);
    // La validación es case-insensitive: "mi usb" coincide con "Mi USB"
    await userEvent.type(input, "mi usb");
    expect(screen.getByRole("button", { name: /Formatear ahora/ })).not.toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, "Otro nombre");
    expect(screen.getByRole("button", { name: /Formatear ahora/ })).toBeDisabled();
  });

  it("formatea y muestra resultado exitoso", async () => {
    const onFormatear = vi.fn(async () => ({ ok: true }));
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA, onFormatear });
    await screen.findByText(/Formatear medio/);
    await userEvent.click(screen.getByRole("button", { name: /Continuar a confirmación/ }));
    await screen.findByText(/Confirmación requerida/);
    const input = screen.getByLabelText(/Escribe «Mi USB» para confirmar/);
    await userEvent.type(input, "Mi USB");
    await userEvent.click(screen.getByRole("button", { name: /Formatear ahora/ }));
    await screen.findByText(/Formateo completado/);
    await waitFor(() => expect(onFormatear).toHaveBeenCalledWith("exfat", "Mi USB", "Mi USB"));
  });

  it("muestra error si el formateo falla", async () => {
    const onFormatear = vi.fn(async () => ({ ok: false, error: "Disco protegido" }));
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA, onFormatear });
    await screen.findByText(/Formatear medio/);
    await userEvent.click(screen.getByRole("button", { name: /Continuar a confirmación/ }));
    await screen.findByText(/Confirmación requerida/);
    const input = screen.getByLabelText(/Escribe «Mi USB» para confirmar/);
    await userEvent.type(input, "Mi USB");
    await userEvent.click(screen.getByRole("button", { name: /Formatear ahora/ }));
    await screen.findByText(/Disco protegido/);
    expect(await screen.findByText(/Confirmación requerida/)).toBeInTheDocument();
  });

  it("renombra el medio", async () => {
    const onRenombrar = vi.fn(async () => ({ ok: true }));
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA, onRenombrar });
    await screen.findByText(/Formatear medio/);
    const inputEtiqueta = screen.getByLabelText("Etiqueta del volumen (nombre)");
    await userEvent.clear(inputEtiqueta);
    await userEvent.type(inputEtiqueta, "Nuevo Nombre");
    await userEvent.click(screen.getByRole("button", { name: /Renombrar/ }));
    await screen.findByText(/Renombrado a «Nuevo Nombre»/);
    expect(onRenombrar).toHaveBeenCalledWith("Nuevo Nombre");
  });

  it("monta y desmonta según estado enLinea", async () => {
    const onMontar = vi.fn(async () => ({ ok: true }));
    const onDesmontar = vi.fn(async () => ({ ok: true }));
    // enLinea = false → muestra Montar
    pintar({ almacen: { ...ALMACEN_USB, medidas: { ...ALMACEN_USB.medidas, enLinea: false } }, onMontar, onDesmontar });
    await screen.findByText(/Formatear medio/);
    expect(screen.getByRole("button", { name: /Montar/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desmontar/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Montar/ }));
    await screen.findByText(/Medio montado/);

    // enLinea = true → muestra Desmontar
    cleanup();
    pintar({ almacen: ALMACEN_USB, onMontar, onDesmontar });
    await screen.findByText(/Formatear medio/);
    expect(screen.getByRole("button", { name: /Desmontar/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Montar/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Desmontar/ }));
    await screen.findByText(/Medio desmontado con seguridad/);
  });

  it("cancelar vuelve al resumen o cierra", async () => {
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA });
    await screen.findByText(/Formatear medio/);
    await userEvent.click(screen.getByRole("button", { name: /Continuar a confirmación/ }));
    await screen.findByText(/Confirmación requerida/);
    await userEvent.click(screen.getByRole("button", { name: /Volver/ }));
    await screen.findByText(/Formatear medio/);
    const onCerrar = vi.fn();
    cleanup();
    pintar({ contenido: CONTENIDO_SIN_UNICA_COPIA, onCerrar });
    await screen.findByText(/Formatear medio/);
    await userEvent.click(screen.getByRole("button", { name: /Cerrar sin cambios/ }));
    expect(onCerrar).toHaveBeenCalled();
  });
});