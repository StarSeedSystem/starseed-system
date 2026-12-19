import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarProvider, useCalendar } from "../calendar-context";

const CALENDARIO_KEY = "starseed.calendario.items.v1";

function TestComponent({ onItems }: { onItems: (items: ReturnType<typeof useCalendar>["items"]) => void }) {
  const { items, addItem, removeItem } = useCalendar();
  onItems(items);
  return (
    <div>
      <button
        data-testid="add"
        onClick={() =>
          addItem({
            title: "Test Event",
            date: "2026-12-20",
            layer: "personal",
            visibility: "privado",
          })
        }
      >
        Add
      </button>
      <button
        data-testid="add-external"
        onClick={() =>
          addItem({
            title: "External Event",
            date: "2026-12-21",
            layer: "externa",
            visibility: "publico",
          })
        }
      >
        Add External
      </button>
      <ul>
        {items.map((it) => (
          <li key={it.id} data-testid={`item-${it.id}`}>
            {it.title} - {it.layer}
            <button
              data-testid={`delete-${it.id}`}
              onClick={() => removeItem(it.id)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

describe("calendario persistencia 1218", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("entradas propias persisten tras desmontar y montar de nuevo", () => {
    const itemsHistory: ReturnType<typeof useCalendar>["items"][] = [];

    function Wrapper() {
      return (
        <CalendarProvider>
          <TestComponent onItems={(items) => itemsHistory.push(items)} />
        </CalendarProvider>
      );
    }

    // Montar, añadir entrada propia
    render(<Wrapper />);
    act(() => {
      screen.getByTestId("add").click();
    });

    // Verificar que la entrada se añadió
    let ownItems = itemsHistory[itemsHistory.length - 1].filter((it) => it.layer !== "externa");
    expect(ownItems.length).toBe(1);
    expect(ownItems[0].title).toBe("Test Event");
    const addedId = ownItems[0].id;

    // Verificar que se guardó en localStorage
    const stored = localStorage.getItem(CALENDARIO_KEY);
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored!);
    expect(parsed.some((it: { id: string }) => it.id === addedId)).toBe(true);

    // Desmontar
    cleanup();

    // Montar de nuevo
    render(<Wrapper />);

    // La entrada propia debe seguir ahí
    const itemsAfterRemount = itemsHistory[itemsHistory.length - 1];
    const persistedOwn = itemsAfterRemount.filter((it) => it.layer !== "externa");
    expect(persistedOwn.some((it) => it.id === addedId)).toBe(true);
  });

  it("entradas externas (capa 'externa') NO se guardan en localStorage", () => {
    const itemsHistory: ReturnType<typeof useCalendar>["items"][] = [];

    function Wrapper() {
      return (
        <CalendarProvider>
          <TestComponent onItems={(items) => itemsHistory.push(items)} />
        </CalendarProvider>
      );
    }

    render(<Wrapper />);
    act(() => {
      screen.getByTestId("add-external").click();
    });

    // Verificar que la entrada externa se muestra en memoria
    let allItems = itemsHistory[itemsHistory.length - 1];
    const externalItems = allItems.filter((it) => it.layer === "externa");
    expect(externalItems.length).toBe(1);

    // Pero NO debe estar en localStorage
    const stored = localStorage.getItem(CALENDARIO_KEY);
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored!);
    expect(parsed.some((it: { layer: string }) => it.layer === "externa")).toBe(false);
  });

  it("borrar una entrada propia la elimina y no vuelve tras remount", () => {
    const itemsHistory: ReturnType<typeof useCalendar>["items"][] = [];

    function Wrapper() {
      return (
        <CalendarProvider>
          <TestComponent onItems={(items) => itemsHistory.push(items)} />
        </CalendarProvider>
      );
    }

    render(<Wrapper />);
    act(() => {
      screen.getByTestId("add").click();
    });

    let ownItems = itemsHistory[itemsHistory.length - 1].filter((it) => it.layer !== "externa");
    expect(ownItems.length).toBe(1);
    const addedId = ownItems[0].id;

    // Borrar la entrada
    act(() => {
      screen.getByTestId(`delete-${addedId}`).click();
    });

    ownItems = itemsHistory[itemsHistory.length - 1].filter((it) => it.layer !== "externa");
    expect(ownItems.length).toBe(0);

    // Verificar que se eliminó de localStorage
    const storedAfterDelete = localStorage.getItem(CALENDARIO_KEY);
    const parsedAfterDelete = storedAfterDelete ? JSON.parse(storedAfterDelete) : [];
    expect(parsedAfterDelete.some((it: { id: string }) => it.id === addedId)).toBe(false);

    // Desmontar y montar de nuevo
    cleanup();
    render(<Wrapper />);

    const itemsAfterRemount = itemsHistory[itemsHistory.length - 1];
    const persistedOwn = itemsAfterRemount.filter((it) => it.layer !== "externa");
    expect(persistedOwn.some((it) => it.id === addedId)).toBe(false);
  });

  it("actualizar una entrada propia persiste el cambio", () => {
    const itemsHistory: ReturnType<typeof useCalendar>["items"][] = [];

    function WrapperWithUpdate({ onItems }: { onItems: (items: ReturnType<typeof useCalendar>["items"]) => void }) {
      const { items, addItem, updateItem } = useCalendar();
      onItems(items);
      return (
        <div>
          <button
            data-testid="add"
            onClick={() =>
              addItem({
                title: "Original",
                date: "2026-12-20",
                layer: "personal",
                visibility: "privado",
              })
            }
          >
            Add
          </button>
          <button
            data-testid="update"
            onClick={() => {
              const own = items.find((it) => it.layer !== "externa");
              if (own) updateItem(own.id, { title: "Actualizado" });
            }}
          >
            Update
          </button>
          <ul>
            {items.map((it) => (
              <li key={it.id} data-testid={`item-${it.id}`}>
                {it.title}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    function Wrapper() {
      return (
        <CalendarProvider>
          <WrapperWithUpdate onItems={(items) => itemsHistory.push(items)} />
        </CalendarProvider>
      );
    }

    render(<Wrapper />);
    act(() => {
      screen.getByTestId("add").click();
    });

    let ownItems = itemsHistory[itemsHistory.length - 1].filter((it) => it.layer !== "externa");
    const addedId = ownItems[0].id;

    act(() => {
      screen.getByTestId("update").click();
    });

    ownItems = itemsHistory[itemsHistory.length - 1].filter((it) => it.layer !== "externa");
    expect(ownItems[0].title).toBe("Actualizado");

    // Verificar en localStorage
    const stored = localStorage.getItem(CALENDARIO_KEY);
    const parsed = JSON.parse(stored!);
    const updated = parsed.find((it: { id: string }) => it.id === addedId);
    expect(updated?.title).toBe("Actualizado");

    // Desmontar y montar de nuevo
    cleanup();
    render(<Wrapper />);

    const itemsAfterRemount = itemsHistory[itemsHistory.length - 1];
    const persistedOwn = itemsAfterRemount.filter((it) => it.layer !== "externa");
    expect(persistedOwn.find((it) => it.id === addedId)?.title).toBe("Actualizado");
  });
});