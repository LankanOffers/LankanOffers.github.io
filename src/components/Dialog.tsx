"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Accessible modal built on the native <dialog> element: showModal() makes the
 * rest of the page inert (focus stays inside), Esc closes it, and focus returns
 * to the element that opened it.
 */
export function Dialog({
  open,
  onClose,
  labelledBy,
  variant = "sheet",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  /** sheet: bottom sheet on mobile, centred modal on larger screens. drawer: full-height panel from the left. */
  variant?: "sheet" | "drawer";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => {
      onCloseRef.current();
      const target = returnFocusTo.current;
      returnFocusTo.current = null;
      if (target && document.contains(target)) target.focus();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  const position =
    variant === "drawer"
      ? "m-0 h-dvh w-[min(24rem,92vw)] rounded-r-2xl"
      : "sheet mx-auto mb-0 mt-auto w-full max-h-[90dvh] rounded-t-2xl sm:my-auto sm:max-w-xl sm:rounded-2xl";

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={`${position} overflow-y-auto shadow-xl`}
      onClick={(event) => {
        // Clicking the backdrop (the dialog element itself, outside its content) closes it.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}
