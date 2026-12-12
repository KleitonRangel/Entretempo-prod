import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { ItemCard } from "./ItemCard";
import type { Item } from "../types";
import { makeItem } from "../test/fixtures";

function renderCard(item: Item, overrides: Partial<Parameters<typeof ItemCard>[0]> = {}) {
  const props = {
    item,
    expanded: false,
    dragDisabled: true,
    onToggleExpand: vi.fn(),
    onMove: vi.fn(),
    onToggleProgress: vi.fn(),
    ...overrides,
  };

  render(
    <DndContext>
      <SortableContext items={[item.id]}>
        <ItemCard {...props} />
      </SortableContext>
    </DndContext>,
  );

  return props;
}

describe("ItemCard", () => {
  it("mostra as informações do item sem editor inline", () => {
    renderCard(makeItem({ title: "Stardew Valley" }));

    expect(screen.getByRole("heading", { name: "Stardew Valley" })).toBeInTheDocument();
    // O editor só existe no modal de detalhes; o card não pode renderizar campos.
    expect(document.querySelector(".item-editor")).toBeNull();
    expect(document.querySelector("input.text-input")).toBeNull();
  });

  it("abre os detalhes pelo botão de expandir", () => {
    const props = renderCard(makeItem({ title: "Hades" }));

    fireEvent.click(screen.getByRole("button", { name: "Abrir detalhes" }));

    expect(props.onToggleExpand).toHaveBeenCalledTimes(1);
  });

  it("abre os detalhes clicando na capa", () => {
    const props = renderCard(makeItem({ title: "Hades" }));

    fireEvent.click(document.querySelector(".item-cover-wrap [role='button']") as HTMLElement);

    expect(props.onToggleExpand).toHaveBeenCalledTimes(1);
  });

  it("ações rápidas não abrem o modal", () => {
    const props = renderCard(makeItem({ title: "Hades", status: "current" }));

    fireEvent.click(screen.getByRole("button", { name: "Finalizar Hades" }));

    expect(props.onMove).toHaveBeenCalledWith("finished");
    expect(props.onToggleExpand).not.toHaveBeenCalled();
  });
});
