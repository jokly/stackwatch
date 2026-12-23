import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button, IconButton } from "./Button.tsx";

const BACKDROP =
  "fixed inset-0 z-20 min-h-dvh bg-canvas/75 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute";

/** A sheet from the bottom edge on a phone, where the thumb is; a window in the middle above. */
const POPUP =
  "fixed inset-x-0 bottom-0 z-20 flex max-h-[90dvh] flex-col gap-4 overflow-y-auto rounded-t-overlay bg-raised p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-float transition-[translate,opacity] duration-150 outline-none data-ending-style:translate-y-8 data-ending-style:opacity-0 data-starting-style:translate-y-8 data-starting-style:opacity-0 sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-overlay sm:pb-5 sm:data-ending-style:-translate-y-1/2 sm:data-starting-style:-translate-y-1/2";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Usually a form that ends with DialogActions. */
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, title, description, children }: DialogProps) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className={BACKDROP} />
        <Base.Popup className={POPUP}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <Base.Title className="text-title font-semibold">{title}</Base.Title>
              {description !== undefined && (
                <Base.Description className="mt-1 text-ink-soft">{description}</Base.Description>
              )}
            </div>
            <IconButton
              icon={X}
              label="Close"
              className="-mt-1 -mr-2"
              onClick={() => onOpenChange(false)}
            />
          </div>
          {children}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}

/** The buttons of a dialog, the main one last. On a phone they share the width. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-2 flex gap-2 *:grow sm:justify-end sm:*:grow-0">{children}</div>;
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question: `Stop tracking this address?` */
  title: string;
  /** What will change and what will stay. */
  description: string;
  /** The same verb as in the button that opened it: `Stop tracking`. */
  action: string;
  onConfirm: () => void;
  busy?: boolean;
}

/** Before an action that takes something away. A tap outside does not close it. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  onConfirm,
  busy = false,
}: ConfirmDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP} />
        <AlertDialog.Popup className={POPUP}>
          <AlertDialog.Title className="text-title font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="text-ink-soft">{description}</AlertDialog.Description>
          <DialogActions>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="danger" busy={busy} onClick={onConfirm}>
              {action}
            </Button>
          </DialogActions>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
