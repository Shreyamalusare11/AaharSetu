import { useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from "react";

export type StatusTone = "success" | "warning" | "danger" | "info" | "pending" | "neutral";

export function StatusPill({ children, tone = "neutral" }: { children: ReactNode; tone?: StatusTone }) {
  return <span className={`workspace-status workspace-status-${tone}`}><span aria-hidden="true" className="workspace-status-mark"/>{children}</span>;
}

export function MetricCard({ label, value, detail }: { label: string; value: ReactNode; detail?: string }) {
  return <article className="workspace-metric-card"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</article>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <section className="workspace-empty-state"><h2>{title}</h2>{children && <p>{children}</p>}{action}</section>;
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return <div className="workspace-loading-state" role="status"><span aria-hidden="true"/>{label}…</div>;
}

export function ConfirmationDialog({ open, title, description, confirmLabel = "Confirm", danger = false, busy = false, error = "", onClose, onConfirm }: {
  open: boolean; title: string; description: string; confirmLabel?: string; danger?: boolean; busy?: boolean;
  error?: string; onClose: () => void; onConfirm: () => void;
}) {
  const confirm = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const busyRef = useRef(busy);
  const closeRef = useRef(onClose);
  busyRef.current = busy;
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirm.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) { event.preventDefault(); closeRef.current(); }
      if (event.key !== "Tab") return;
      const dialog = confirm.current?.closest("[role=dialog]");
      const controls = dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); previous.current?.focus(); };
  }, [open]);
  if (!open) return null;
  return <div className="workspace-dialog-backdrop"><section className="workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="workspace-dialog-title" aria-describedby="workspace-dialog-description"><p className="workspace-eyebrow">Please confirm</p><h2 id="workspace-dialog-title">{title}</h2><p id="workspace-dialog-description">{description}</p>{error && <p className="error" role="alert">{error}</p>}<div className="tools"><button ref={confirm} className={danger ? "btn workspace-danger-button" : "btn"} disabled={busy} onClick={onConfirm}>{busy ? "Working…" : confirmLabel}</button><button className="minor" disabled={busy} onClick={onClose}>Cancel</button></div></section></div>;
}

export function WorkspaceImage({ alt, className, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={`workspace-image-fallback${className ? ` ${className}` : ""}`} role="img" aria-label={`${alt || "Image"} unavailable`}>Image unavailable</span>;
  return <img {...props} alt={alt || ""} className={className} loading={props.loading || "lazy"} onError={() => setFailed(true)}/>;
}
