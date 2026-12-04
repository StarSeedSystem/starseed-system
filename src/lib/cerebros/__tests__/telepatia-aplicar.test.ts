// Pruebas de telepatia-aplicar.ts (contrato cerebros-fusion-telepatia.md §5).
// Mocks: nada toca Supabase de verdad ni localStorage real.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Brain } from "@/lib/brains/brains";
import type { MemoryFile } from "@/lib/cerebro/memory-files";
import type { VinculoTelepatico } from "@/lib/cerebros/telepatia";
import { guardarVinculo, quitarVinculo, sincronizarAhora } from "@/lib/cerebros/telepatia-aplicar";

const mocks = vi.hoisted(() => ({
  saveBrain: vi.fn(),
  listMemoryFiles: vi.fn(),
  saveMemoryFile: vi.fn(),
  pushPreferences: vi.fn(),
  upsertGrant: vi.fn(),
}));

vi.mock("@/lib/brains/brains", () => ({ saveBrain: mocks.saveBrain }));
vi.mock("@/lib/cerebro/memory-files", () => ({
  listMemoryFiles: mocks.listMemoryFiles,
  saveMemoryFile: mocks.saveMemoryFile,
}));
vi.mock("@/lib/settings-sync", () => ({ pushPreferences: mocks.pushPreferences }));
vi.mock("@/lib/sharing/access", () => ({ upsertGrant: mocks.upsertGrant }));

function cerebro(id: string, config: Record<string, unknown> = {}): Brain {
  return {
    id,
    owner: "cuenta-1",
    name: `Cerebro ${id}`,
    scope: "account",
    scope_ref: null,
    description: "",
    config,
    includes: { vaults: [], backends: [], personalities: [], runtimes: [], tokens: [], memories: [], connections: [], bindScope: false, permissions: [] },
    servers: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function archivo(name: string, brainId: string, updated_at: string, contenido = `de ${name}`): MemoryFile {
  return { id: `${brainId}-${name}`, brain_id: brainId, name, content: contenido, source: "starseed", server_config: {}, meta: {}, sync: false, updated_at };
}

function vinculo(parcial: Partial<VinculoTelepatico>): VinculoTelepatico {
  return {
    id: "v-1",
    destino: { tipo: "cerebro", id: "brain-2" },
    alcance: { completo: false, memorias: ["a.md"], carpetas: [], configuraciones: [] },
    direccion: "enviar",
    acceso: "leer",
    auto: false,
    estado: "activo",
    creadoEn: new Date().toISOString(),
    expiraEn: null,
    ultimaSync: null,
    ...parcial,
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  for (const m of Object.values(mocks)) m.mockClear();
  mocks.saveBrain.mockImplementation(async (b) => b);
  mocks.saveMemoryFile.mockImplementation(async (f) => archivo(f.name ?? "", f.brain_id ?? "", new Date().toISOString()));
  mocks.pushPreferences.mockResolvedValue({ ok: true });
  mocks.upsertGrant.mockResolvedValue({});
  mocks.listMemoryFiles.mockResolvedValue([]);
});

describe("guardarVinculo", () => {
  it("debe guardar un nuevo vínculo en el cerebro", async () => {
    const cerebroBase = cerebro("brain-1");
    const v = vinculo({});
    const result = await guardarVinculo(cerebroBase, v);
    expect(result).not.toBeNull();
    expect(mocks.saveBrain).toHaveBeenCalledTimes(1);
    const llamado = mocks.saveBrain.mock.calls[0][0] as Brain;
    expect((llamado.config.telepatia as VinculoTelepatico[]).length).toBe(1);
    expect((llamado.config.telepatia as VinculoTelepatico[])[0].id).toBe("v-1");
  });

  it("debe actualizar un vínculo existente con el mismo id", async () => {
    const cerebroConVinculo = cerebro("brain-1", { telepatia: [vinculo({ id: "v-1", destino: { tipo: "cerebro", id: "otro" } })] });
    const vNuevo = vinculo({ id: "v-1", destino: { tipo: "cerebro", id: "brain-2" }, alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } });
    const result = await guardarVinculo(cerebroConVinculo, vNuevo);
    expect(result).not.toBeNull();
    const llamado = mocks.saveBrain.mock.calls[0][0] as Brain;
    const telepatia = llamado.config.telepatia as VinculoTelepatico[];
    expect(telepatia.length).toBe(1);
    expect(telepatia[0].destino.id).toBe("brain-2");
    expect(telepatia[0].alcance.completo).toBe(true);
  });
});

describe("quitarVinculo", () => {
  it("debe quitar un vínculo por id", async () => {
    const cerebroConVinculo = cerebro("brain-1", { telepatia: [vinculo({ id: "v-1" }), vinculo({ id: "v-2" })] });
    const result = await quitarVinculo(cerebroConVinculo, "v-1");
    expect(result).not.toBeNull();
    const llamado = mocks.saveBrain.mock.calls[0][0] as Brain;
    const telepatia = llamado.config.telepatia as VinculoTelepatico[];
    expect(telepatia.length).toBe(1);
    expect(telepatia[0].id).toBe("v-2");
  });

  it("si el id no existe, deja la lista intacta", async () => {
    const cerebroConVinculo = cerebro("brain-1", { telepatia: [vinculo({ id: "v-1" })] });
    const result = await quitarVinculo(cerebroConVinculo, "inexistente");
    expect(result).not.toBeNull();
    const llamado = mocks.saveBrain.mock.calls[0][0] as Brain;
    const telepatia = llamado.config.telepatia as VinculoTelepatico[];
    expect(telepatia.length).toBe(1);
    expect(telepatia[0].id).toBe("v-1");
  });
});

describe("sincronizarAhora · destino otro cerebro tuyo", () => {
  it("devuelve ok sin operaciones si no hay archivos en el alcance", async () => {
    const v = vinculo({ alcance: { completo: false, memorias: [], carpetas: [], configuraciones: [] } });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(true);
    expect(result.operaciones).toBe(0);
    expect(result.estado).toBe("activo");
  });

  it("con vínculo pausado no sincroniza y lo dice", async () => {
    const v = vinculo({ estado: "pausado" });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(false);
    expect(result.operaciones).toBe(0);
    expect(result.motivo).toContain("pausado");
  });

  it("con vínculo caducado no sincroniza y lo dice", async () => {
    const v = vinculo({ expiraEn: "2020-01-01T00:00:00Z" });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(false);
    expect(result.motivo).toContain("caducó");
  });
});

describe("sincronizarAhora · destino cuenta externa", () => {
  it("devuelve el token una vez y no lo guarda nunca en la config", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ token: "ssk_abc_123" }), { status: 200 })));
    const v = vinculo({ destino: { tipo: "cuenta", id: "account-1" }, acceso: "escribir", alcance: { completo: true, memorias: [], carpetas: [], configuraciones: [] } });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(true);
    expect(result.token).toBe("ssk_abc_123");
    expect(result.estado).toBe("activo");
    // El token no se guarda en config (saveBrain se llama pero sin token en el vínculo)
    const guardado = mocks.saveBrain.mock.calls[0][0] as Brain;
    expect(JSON.stringify(guardado.config)).not.toContain("ssk_abc_123");
    vi.unstubAllGlobals();
  });

  it("con una sola memoria el ámbito externo es esa memoria", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const body = JSON.parse(String(opts?.body));
      expect(body.ambitoTipo).toBe("memoria");
      expect(body.ambitoId).toBe("memory.md");
      return new Response(JSON.stringify({ token: "ssk_otro" }), { status: 200 });
    }));
    const v = vinculo({ destino: { tipo: "cuenta", id: "account-1" }, alcance: { completo: false, memorias: ["memory.md"], carpetas: [], configuraciones: [] } });
    await sincronizarAhora(cerebro("brain-1"), v);
    vi.unstubAllGlobals();
  });

  it("si ya se entregó el token, no crea otro y avisa", async () => {
    const v = vinculo({ destino: { tipo: "cuenta", id: "account-1" }, ultimaSync: "2026-06-01T00:00:00.000Z" });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(true);
    expect(result.motivo).toContain("ya se entregó");
    expect(mocks.saveBrain).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("si la creación falla, lo dice sin token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Sin sesión." }), { status: 401 })));
    const v = vinculo({ destino: { tipo: "cuenta", id: "account-1" } });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(false);
    expect(result.token).toBeUndefined();
    expect(result.motivo).toContain("Sin sesión");
    vi.unstubAllGlobals();
  });
});

describe("sincronizarAhora · destino grupo/comunidad/página", () => {
  it("sin entidad con slug devuelve error", async () => {
    const v = vinculo({ destino: { tipo: "grupo", id: "g-1" } });
    const result = await sincronizarAhora(cerebro("brain-1"), v);
    expect(result.ok).toBe(false);
    expect(result.motivo).toContain("Requiere entidad");
  });
});