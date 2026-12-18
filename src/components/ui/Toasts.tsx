import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useApp } from '../../state/AppState';

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  const region = useRef<HTMLDivElement>(null);

  // As a popover the messages stay above open dialogs.
  useEffect(() => {
    const element = region.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (toasts.length > 0) element.showPopover();
  }, [toasts]);

  return (
    <div
      ref={region}
      popover="manual"
      role="status"
      aria-live="polite"
      // On wide screens they sit on the left, clear of the buttons under the preview.
      className="inset-x-0 bottom-20 top-auto m-auto w-fit max-w-[calc(100vw-2rem)] flex-col items-start gap-2 bg-transparent p-1 open:flex lg:bottom-5 lg:left-5 lg:m-0"
    >
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone];
        return (
          <div key={toast.id} className={`flex items-center gap-3 rounded-xl py-2.5 pl-4 pr-2 text-white shadow-lg shadow-ink/20 ${toast.tone === 'error' ? 'bg-danger-strong' : 'bg-toast'}`}>
            <Icon aria-hidden className="size-4 shrink-0" />
            <p className="min-w-0 text-sm">{toast.message}</p>
            {toast.action && (
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold underline underline-offset-2 hover:bg-white/15"
                onClick={() => {
                  toast.action!.run();
                  dismissToast(toast.id);
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="shrink-0 rounded-md p-1.5 hover:bg-white/15" onClick={() => dismissToast(toast.id)}>
              <X aria-hidden className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
