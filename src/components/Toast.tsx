import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const palette =
    toast.type === 'success'
      ? 'bg-emerald-950 text-emerald-50 border-emerald-700/60 dark:bg-emerald-950 dark:text-emerald-50 dark:border-emerald-700'
      : toast.type === 'error'
      ? 'bg-red-950 text-red-50 border-red-700/60 dark:bg-red-950 dark:text-red-50 dark:border-red-700'
      : 'bg-zinc-900 text-zinc-50 border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50 dark:border-zinc-700';

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
      ? AlertCircle
      : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-5 left-5 z-[120] max-w-sm"
    >
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-lg border shadow-lg text-sm font-medium transition-all ${palette}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق الإشعار"
          className="mr-auto p-1 opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
