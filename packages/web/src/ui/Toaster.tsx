import { Toast } from "@base-ui/react/toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import type { ReactNode } from "react";

/** Around the app, once. A component below it calls `useToast`. */
export function Toaster({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider>
      {children}
      <Toast.Portal>
        {/* On a phone above the navigation bar. */}
        <Toast.Viewport className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex flex-col gap-2 sm:right-[max(1rem,env(safe-area-inset-right))] sm:left-auto sm:w-88 lg:bottom-4">
          <Toasts />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function Toasts() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="rounded-control bg-control shadow-float transition-opacity duration-150 data-ending-style:opacity-0 data-limited:hidden data-starting-style:opacity-0"
    >
      <Toast.Content className="flex items-start gap-2.5 py-2 pr-2 pl-3.5">
        {toast.type === "failed" ? (
          <CircleAlert aria-hidden className="mt-2 size-4.5 shrink-0 text-loss" />
        ) : (
          <CircleCheck aria-hidden className="mt-2 size-4.5 shrink-0 text-lume" />
        )}
        <div className="min-w-0 grow py-1.5">
          <Toast.Title className="font-medium" />
          <Toast.Description className="text-caption text-ink-soft" />
        </div>
        <Toast.Close
          aria-label="Dismiss"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-control text-ink-soft hover:text-ink pointer-coarse:size-11"
        >
          <X aria-hidden className="size-4" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}

/** Says how an action ended, when the screen itself does not show it. */
export function useToast() {
  const { add } = Toast.useToastManager();
  return {
    done: (title: string, description?: string) => add({ type: "done", title, description }),
    /** Stays until it is dismissed: what went wrong must not disappear unread. */
    failed: (title: string, description?: string) =>
      add({ type: "failed", title, description, timeout: 0, priority: "high" }),
  };
}
