import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behavior for the full-screen phone menus. While the menu is open,
 * focus starts on its first control and Tab stays inside it. Escape closes it.
 * When it closes, focus goes back to the button that opened it, so keyboard and
 * screen reader users are not left on the hidden panel.
 */
export function useMenuKeyboard(
  isOpen: boolean,
  setIsOpen: Dispatch<SetStateAction<boolean>>,
  panelRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!isOpen || !panel) return;
    const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    focusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const outside = !panel.contains(document.activeElement);
      if (event.shiftKey && (outside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const active = document.activeElement;
      if (!active || active === document.body || panel.contains(active)) {
        trigger?.focus();
      }
    };
  }, [isOpen, setIsOpen, panelRef, triggerRef]);
}
