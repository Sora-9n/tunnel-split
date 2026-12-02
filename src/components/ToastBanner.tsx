export type ToastTone = 'info' | 'success' | 'warn';

export interface ToastMessage {
  readonly id: number;
  readonly text: string;
  readonly tone?: ToastTone;
}

export interface ToastBannerProps {
  readonly toast: ToastMessage | null;
  readonly onDismiss?: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) {
    return null;
  }

  const tone: ToastTone = toast.tone ?? 'info';

  return (
    <div
      key={toast.id}
      className={`ts-toast ts-toast--${tone}`}
      role={tone === 'warn' ? 'alert' : 'status'}
      aria-live={tone === 'warn' ? 'assertive' : 'polite'}
    >
      <span className="ts-toast-text">{toast.text}</span>
      {onDismiss ? (
        <button
          type="button"
          className="ts-toast-dismiss"
          onClick={onDismiss}
          aria-label="通知を閉じる"
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
