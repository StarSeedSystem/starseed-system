// WAS1222A: lo que se elige DENTRO de un widget (diseño, forma, atajos…) se guarda en el tablero.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { widgets: { marco: "libre" } } }) }));
vi.mock("@/components/dashboard/widget-registry", () => ({
    WidgetRegistry: ({ onUpdateSettings }: { onUpdateSettings?: (p: Record<string, unknown>) => void }) => (
        <button type="button" onClick={() => onUpdateSettings?.({ astrauraDiseno: "voz" })}>elegir</button>
    ),
}));
vi.mock("@/components/dashboard/kit/widget-config-popover", () => ({ WidgetConfigPopover: () => null }));
vi.mock("@/components/dashboard/add-widget-dialog", () => ({ AddWidgetDialog: () => null }));
vi.mock("@/lib/widget-sync", () => ({ shareWidget: vi.fn() }));

import { GridArea } from "../grid-area";
import type { DashboardWidget } from "../dashboard-types";

afterEach(cleanup);

it.each([["táctil", true], ["ratón", false]])("en %s, el widget recibe cómo guardar sus ajustes y no toca los demás", async (_n, grueso) => {
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    window.matchMedia = ((q: string) => ({
        matches: q.includes("coarse") ? grueso : false, media: q, onchange: null,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    const w: DashboardWidget = { id: "w1", dashboard_id: "d", widget_type: "AURORA_LAST", layout: { x: 0, y: 0, w: 4, h: 3, i: "w1" }, settings: { color: "azul" }, created_at: "" };
    const guardar = vi.fn();
    render(<GridArea dashboardId="d" widgets={[w]} setWidgets={guardar} isEditMode={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "elegir" }));
    expect(guardar.mock.lastCall![0][0].settings).toEqual({ color: "azul", astrauraDiseno: "voz" });
});
