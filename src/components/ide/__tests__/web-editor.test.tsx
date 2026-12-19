import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { WebEditor } from "../web-editor";

vi.mock("@monaco-editor/react", () => ({
  Editor: vi.fn(() => null),
}));

global.fetch = vi.fn();

describe("WebEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (global.fetch as any).mockReset();
  });

  it("renderiza el banner de aviso sobre RSCode", () => {
    render(<WebEditor />);
    expect(screen.getByText(/RSCode no corre en web/)).toBeTruthy();
    expect(screen.getByText(/respeta tus ajustes VS Code/)).toBeTruthy();
  });

  it("intenta cargar settings de VS Code desde la API al montar", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        settings: { "editor.tabSize": 4, "editor.formatOnSave": true },
        keybindings: [],
      }),
    });

    render(<WebEditor initialLanguage="python" initialCode="print('hola')" />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/user/settings/vscode");
    });
  });

  it("maneja error de fetch graciosamente", async () => {
    (global.fetch as any).mockRejectedValueOnce(new Error("Network error"));

    render(<WebEditor />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/user/settings/vscode");
    });
  });
});