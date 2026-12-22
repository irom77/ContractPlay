// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Agreements } from "./table/Agreements.js";

afterEach(cleanup);

/** The dialog with a real box: jsdom has no layout, and the backdrop is only told apart by position. */
function openDialog() {
  const onClose = vi.fn();
  render(<Agreements defenders={["east"]} onClose={onClose} />);
  const dialog = screen.getByRole("dialog", { name: "Leads and carding" });
  dialog.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300, width: 200, height: 200, x: 100, y: 100, toJSON: () => "" });
  const press = (from: [number, number], to = from) => {
    fireEvent.mouseDown(dialog, { clientX: from[0], clientY: from[1] });
    fireEvent.click(dialog, { clientX: to[0], clientY: to[1] });
  };
  return { onClose, press };
}

it("closes a native dialog on a click on its backdrop", () => {
  const { onClose, press } = openDialog();
  press([50, 50]);
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps a native dialog open for clicks on its own padding and drags that end outside", () => {
  const { onClose, press } = openDialog();
  press([110, 110]);
  press([150, 150], [50, 50]);
  expect(onClose).not.toHaveBeenCalled();
});
