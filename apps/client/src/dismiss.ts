import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";

/**
 * The app-wide rule for anything that opens over the page: a click outside it, or Escape, closes it. The click still
 * does what it was aimed at. Use this for popovers, menus, and panels; a modal needs only a click on its backdrop.
 *
 * `isInside` says whether an element belongs to the open thing. Include the button that toggles it, or that button
 * would close and reopen it. `onDismiss` must close, not toggle, as the same click may already have closed it.
 */
export function useDismiss(open: boolean, isInside: (target: Element) => boolean, onDismiss: () => void) {
  const latest = useRef({ isInside, onDismiss });
  useEffect(() => { latest.current = { isInside, onDismiss }; });

  useEffect(() => {
    if (!open) return;
    // Judge the click on its way down, before a handler can remove its target, and act on the way up, so the click's own
    // handler runs first. The click that opened this is never seen on its way down, so it cannot close it again.
    let outside: Event | undefined;
    const judge = (event: Event) => {
      outside = event.target instanceof Element && latest.current.isInside(event.target) ? undefined : event;
    };
    const act = (event: Event) => { if (event === outside) latest.current.onDismiss(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") latest.current.onDismiss(); };
    document.addEventListener("click", judge, true);
    document.addEventListener("click", act);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", judge, true);
      document.removeEventListener("click", act);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
}

/**
 * The same rule for a native modal `<dialog>`, whose backdrop reports clicks as clicks on the dialog itself. Spread the
 * result on the dialog. The press must start on the backdrop too, so selecting text past the edge does not close it.
 */
export function useBackdropDismiss(onClose: () => void) {
  const pressed = useRef(false);
  const onBackdrop = (event: ReactMouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return false;
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  return {
    onMouseDown: (event: ReactMouseEvent<HTMLDialogElement>) => { pressed.current = onBackdrop(event); },
    onClick: (event: ReactMouseEvent<HTMLDialogElement>) => { if (pressed.current && onBackdrop(event)) onClose(); }
  };
}
