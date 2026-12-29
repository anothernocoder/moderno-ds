// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType } from "react";

/**
 * What the React category filter shows in place of its "Filters" button when
 * the filters cannot be used. jsdom applies no container query, so the
 * sidebar is always in the tree too: the queries here leave it out.
 *
 * Imported by path, as registry-render.test.tsx does.
 */

interface CategoryFilterProps {
  facets?: { id: string; label: string; options: { value: string; label: string }[] }[];
  price?: null;
  error?: string;
  loading?: boolean;
  onRetry?: () => void;
}

const blockPath = "../../../registry/blocks/category-filter/react/category-filter.tsx";
const { CategoryFilter } = (await import(/* @vite-ignore */ blockPath)) as {
  CategoryFilter: ComponentType<CategoryFilterProps>;
};

afterEach(cleanup);

const filtersButton = () => screen.queryByRole("button", { name: "Filters" });

function alertOutsideSidebar() {
  const sidebar = screen.getByRole("complementary", { name: "Filters" });
  return screen.getAllByRole("alert").find((alert) => !sidebar.contains(alert))!;
}

describe("CategoryFilter without its sidebar", () => {
  it("opens the filters in a drawer, with a labelled close button", async () => {
    const user = userEvent.setup();
    render(<CategoryFilter />);

    await user.click(filtersButton()!);

    const drawer = await screen.findByRole("dialog", { name: "Filters" });
    expect(within(drawer).getByRole("button", { name: "Close filters" })).toBeTruthy();
  });

  it("shows the error and its retry in place of the Filters button", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<CategoryFilter error="Filters did not load" onRetry={onRetry} />);

    expect(filtersButton()).toBeNull();
    const alert = alertOutsideSidebar();
    expect(alert.textContent).toContain("Filters did not load");
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("turns the Filters button off while loading, even before any facet arrives", () => {
    render(<CategoryFilter loading facets={[]} price={null} />);

    expect((filtersButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers no drawer when there is nothing to filter by", () => {
    render(<CategoryFilter facets={[]} price={null} />);

    expect(filtersButton()).toBeNull();
  });
});
