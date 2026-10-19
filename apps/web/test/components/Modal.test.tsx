import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Modal } from '../../src/components/Modal';

function renderModal(open: boolean, onClose = vi.fn()) {
  const result = render(
    <Modal open={open} onClose={onClose} labelledBy="title" className="extra">
      <h2 id="title">Details</h2>
      <p>Inside</p>
    </Modal>,
  );
  return { ...result, onClose };
}

describe('Modal', () => {
  it('renders its content only while open, named by its title', () => {
    const { rerender } = renderModal(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Inside')).not.toBeInTheDocument();

    rerender(
      <Modal open onClose={vi.fn()} labelledBy="title" className="extra">
        <h2 id="title">Details</h2>
        <p>Inside</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Details' });
    expect(dialog).toHaveClass('modal', 'extra');
    expect(screen.getByText('Inside')).toBeInTheDocument();
  });

  it('closes on a click outside the content, but not inside it', () => {
    const { onClose } = renderModal(true);
    fireEvent.click(screen.getByText('Inside'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the browser closes the dialog (Escape)', () => {
    const { onClose } = renderModal(true);
    fireEvent(screen.getByRole('dialog'), new Event('close'));
    expect(onClose).toHaveBeenCalled();
  });

  it('uses the native modal dialog where the browser has one', () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    const close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    Object.assign(HTMLDialogElement.prototype, { showModal, close });
    try {
      const { rerender } = renderModal(true);
      expect(showModal).toHaveBeenCalled();
      rerender(
        <Modal open={false} onClose={vi.fn()} labelledBy="title">
          <h2 id="title">Details</h2>
        </Modal>,
      );
      expect(close).toHaveBeenCalled();
    } finally {
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
    }
  });
});
