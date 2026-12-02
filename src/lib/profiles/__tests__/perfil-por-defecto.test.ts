import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/utils/supabase/client", () => ({
  createClient: vi.fn(() => mockSupabase),
}));

const mockSupabase = {
  from: vi.fn(() => mockFrom),
  auth: {
    getUser: vi.fn(),
  },
};

const mockFrom = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  single: vi.fn(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  upsert: vi.fn().mockReturnThis(),
};

import { asegurarPerfilPorDefecto, getDefaultProfile, listMyProfiles } from "../profiles";

describe("asegurarPerfilPorDefecto — perfil por defecto automático", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.select.mockReturnValue(mockFrom);
    mockFrom.eq.mockReturnValue(mockFrom);
    mockFrom.order.mockReturnValue(mockFrom);
    mockFrom.maybeSingle.mockResolvedValue({ data: null, error: null });
    mockFrom.single.mockResolvedValue({ data: null, error: null });
    mockFrom.insert.mockReturnValue(mockFrom);
    mockFrom.update.mockReturnValue(mockFrom);
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-123" } }, error: null });
  });

  it("cuenta sin facetas → crea una desde os_profiles", async () => {
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({ data: [], error: null });

    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "user-123" } }, error: null });

    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({
      data: {
        user_id: "user-123",
        username: "maggasukha",
        display_name: "Maggasukha",
        avatar_url: "https://example.com/avatar.png",
        cover_url: "https://example.com/cover.png",
        bio: "Bio de prueba",
        visibility: "public",
      },
      error: null,
    });

    mockFrom.insert.mockReturnValueOnce(mockFrom);
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.single.mockResolvedValueOnce({
      data: {
        id: "profile-new",
        account: "user-123",
        handle: "maggasukha",
        name: "Maggasukha",
        kind: "personal",
        categories: [],
        avatar_url: "https://example.com/avatar.png",
        cover_url: "https://example.com/cover.png",
        bio: "Bio de prueba",
        visibility: "public",
        is_default: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const result = await asegurarPerfilPorDefecto();
    expect(result).not.toBeNull();
    expect(result?.isDefault).toBe(true);
    expect(result?.name).toBe("Maggasukha");
    expect(result?.handle).toBe("maggasukha");
  });

  it("cuenta con facetas existentes → no toca nada", async () => {
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({
      data: [
        {
          id: "profile-existing",
          account: "user-123",
          handle: "existing",
          name: "Existing Profile",
          kind: "personal",
          categories: [],
          avatar_url: null,
          cover_url: null,
          bio: null,
          visibility: "public",
          is_default: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      error: null,
    });

    const result = await asegurarPerfilPorDefecto();
    expect(result).not.toBeNull();
    expect(result?.id).toBe("profile-existing");
    expect(mockFrom.insert).not.toHaveBeenCalled();
  });

  it("choque de handle en os_profiles → crea perfil sin handle", async () => {
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({ data: [], error: null });

    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "user-123" } }, error: null });

    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({
      data: {
        user_id: "user-123",
        username: "taken-handle",
        display_name: "Test User",
        avatar_url: null,
        cover_url: null,
        bio: null,
        visibility: "public",
      },
      error: null,
    });

    mockFrom.insert.mockReturnValueOnce(mockFrom);
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.single.mockResolvedValueOnce({
      data: null,
      error: { code: "23505", message: "duplicate key value violates unique constraint" },
    });

    mockFrom.insert.mockReturnValueOnce(mockFrom);
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.single.mockResolvedValueOnce({
      data: {
        id: "profile-no-handle",
        account: "user-123",
        handle: null,
        name: "Test User",
        kind: "personal",
        categories: [],
        avatar_url: null,
        cover_url: null,
        bio: null,
        visibility: "public",
        is_default: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const result = await asegurarPerfilPorDefecto();
    expect(result).not.toBeNull();
    expect(result?.handle).toBeNull();
    expect(result?.name).toBe("Test User");
  });

  it("sin sesión → devuelve null sin lanzar", async () => {
    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    const result = await asegurarPerfilPorDefecto();
    expect(result).toBeNull();
  });

  it("error en os_profiles → crea perfil mínimo con nombre genérico", async () => {
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({ data: [], error: null });

    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "user-123" } }, error: null });

    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({ data: null, error: new Error("os_profiles error") });

    mockFrom.insert.mockReturnValueOnce(mockFrom);
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.single.mockResolvedValueOnce({
      data: {
        id: "profile-minimal",
        account: "user-123",
        handle: null,
        name: "Perfil principal",
        kind: "personal",
        categories: [],
        avatar_url: null,
        cover_url: null,
        bio: null,
        visibility: "public",
        is_default: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    const result = await asegurarPerfilPorDefecto();
    expect(result).not.toBeNull();
    expect(result?.name).toBe("Perfil principal");
    expect(result?.handle).toBeNull();
  });

  it("idempotente: segunda llamada no crea duplicados", async () => {
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({ data: [], error: null });

    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "user-123" } }, error: null });

    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({
      data: {
        user_id: "user-123",
        username: "maggasukha",
        display_name: "Maggasukha",
        avatar_url: null,
        cover_url: null,
        bio: null,
        visibility: "public",
      },
      error: null,
    });

    mockFrom.insert.mockReturnValueOnce(mockFrom);
    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.single.mockResolvedValueOnce({
      data: {
        id: "profile-new",
        account: "user-123",
        handle: "maggasukha",
        name: "Maggasukha",
        kind: "personal",
        categories: [],
        avatar_url: null,
        cover_url: null,
        bio: null,
        visibility: "public",
        is_default: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    });

    await asegurarPerfilPorDefecto();

    mockFrom.select.mockReturnValueOnce(mockFrom);
    mockFrom.eq.mockReturnValueOnce(mockFrom);
    mockFrom.order.mockReturnValueOnce(mockFrom);
    mockFrom.maybeSingle.mockResolvedValueOnce({
      data: [
        {
          id: "profile-new",
          account: "user-123",
          handle: "maggasukha",
          name: "Maggasukha",
          kind: "personal",
          categories: [],
          avatar_url: null,
          cover_url: null,
          bio: null,
          visibility: "public",
          is_default: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      error: null,
    });

    const result = await asegurarPerfilPorDefecto();
    expect(result?.id).toBe("profile-new");
    expect(mockFrom.insert).toHaveBeenCalledTimes(1);
  });
});