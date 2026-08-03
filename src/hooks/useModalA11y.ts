"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Which open dialog Escape/Tab currently belong to — the one opened last.
 *
 * `DemoRequestModal` opens from a button inside the still-open
 * `NavigationDrawer`, so both are mounted at once. Two independent
 * `document`-level Escape listeners would both fire on a single keypress and
 * close both dialogs together — and the drawer unmounting while the modal's
 * focus-restore was still running is exactly what dropped focus to
 * `document.body` instead of back on the trigger button. A shared stack, not
 * two listeners that don't know about each other, is the actual fix: only
 * the most-recently-opened dialog reacts, so closing it reveals the one
 * underneath instead of closing both.
 */
const stack: symbol[] = [];

/**
 * The minimum keyboard contract a `role="dialog"` owes a user: Escape closes
 * it, Tab cycles only through content inside it (not the page behind the
 * backdrop or a dialog further down the stack), and focus lands back where
 * it started on close.
 *
 * `containerRef` must point at the dialog's own root element (not the
 * backdrop) — that's the boundary Tab gets trapped inside.
 */
export function useModalA11y(
  containerRef: React.RefObject<HTMLElement | null>,
  active: boolean,
  onClose: () => void
) {
  const restoreFocusTo = useRef<HTMLElement | null>(null);
  const idRef = useRef<symbol | null>(null);
  if (idRef.current === null) idRef.current = Symbol("modal");

  useEffect(() => {
    if (!active) return;
    const id = idRef.current!;
    stack.push(id);

    restoreFocusTo.current = document.activeElement as HTMLElement | null;

    // Move focus inside the dialog so the very next Tab press is already
    // scoped to it, rather than still sitting on the trigger button behind
    // the backdrop. Prefers the first genuinely focusable element; falls back
    // to the container itself (given tabIndex={-1} by the caller) so a dialog
    // with no interactive content yet still receives focus.
    const container = containerRef.current;
    const first = container?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? container)?.focus({ preventScroll: true });

    function isTopmost() {
      return stack[stack.length - 1] === id;
    }

    function onKeyDown(e: KeyboardEvent) {
      // A dialog further down the stack (e.g. the drawer underneath an open
      // demo-request modal) stays completely inert until it's topmost again.
      if (!isTopmost()) return;

      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !container) return;

      const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null // skip anything currently hidden
      );
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }

      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      const activeEl = document.activeElement;

      // Wrap the ends around instead of letting Tab escape into the page
      // behind the backdrop.
      if (e.shiftKey && activeEl === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && activeEl === lastEl) {
        e.preventDefault();
        firstEl.focus();
      } else if (!container.contains(activeEl)) {
        // Focus somehow ended up outside (e.g. a portal timing quirk) —
        // pull it back in rather than leaving it loose on the page.
        e.preventDefault();
        firstEl.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const at = stack.lastIndexOf(id);
      if (at !== -1) stack.splice(at, 1);
      // Give the closing element back to whoever had it — usually the
      // button that opened the dialog — so a keyboard user doesn't lose
      // their place on the page. Only restore if that element is still
      // actually in the document (a dialog beneath this one may itself be
      // in the middle of unmounting).
      const target = restoreFocusTo.current;
      if (target && document.contains(target)) target.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
