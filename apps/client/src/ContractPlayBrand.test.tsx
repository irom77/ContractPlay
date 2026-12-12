// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ContractPlayBrand } from "./ContractPlayBrand.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("flags a new release once and keeps highlights available afterwards", () => {
  localStorage.setItem("contractplay.seenRelease", "0.0.1");
  const first = render(<ContractPlayBrand />);
  fireEvent.click(screen.getByText("What’s new"));
  expect(screen.getAllByRole("article")[0]?.textContent).toContain(__CONTRACTPLAY_VERSION__);
  first.unmount();
  render(<ContractPlayBrand />);
  expect(screen.queryByText("What’s new")).toBeNull();
  fireEvent.click(screen.getByText("ContractPlay"));
  expect(screen.getAllByRole("article").length).toBeGreaterThan(1);
});

it("offers a voluntary refresh for a newer web build", async () => {
  vi.stubEnv("PROD", true);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => "9.0.0" }));
  render(<ContractPlayBrand />);
  fireEvent.click(await screen.findByText("Update available"));
  expect(screen.getByRole("button", { name: /Refresh/ })).toBeTruthy();
});
