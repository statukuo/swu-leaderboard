import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import './Modal.less';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Id of the element that names the dialog (its title). */
  labelledBy: string;
  className?: string;
  children: ReactNode;
}

/**
 * Popup built on the native modal <dialog>: dims the page, keeps keyboard focus inside, closes on Escape, on a
 * click outside, and returns focus to whatever opened it.
 */
export function Modal({ open, onClose, labelledBy, className, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  /** Clicks on the backdrop land on the <dialog> itself, not on its content. */
  function handleClick(e: MouseEvent<HTMLDialogElement>) {
    if (e.target === e.currentTarget) onClose();
  }

  return (
    <dialog
      ref={ref}
      className={['modal', className].filter(Boolean).join(' ')}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={handleClick}
    >
      {open && children}
    </dialog>
  );
}
