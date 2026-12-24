import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { X, Check, AlertCircle } from "lucide-react";
import { TEAMS, teamLogo } from "@shared/nba.js";
import { initials } from "../lib/util.js";

export const cx = (...c) => c.filter(Boolean).join(" ");

export const Logo = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="14" className="fill-accent" />
    <circle cx="32" cy="32" r="18" fill="none" stroke="#fff" strokeWidth="3.5" />
    <path
      d="M14 32h36M32 14v36M19.5 19.5c6 5 6 20 0 25M44.5 19.5c-6 5-6 20 0 25"
      fill="none"
      stroke="#fff"
      strokeWidth="3"
    />
  </svg>
);

export const Button = ({ variant = "primary", size = "md", className, children, ...props }) => (
  <button
    {...props}
    className={cx(
      "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50",
      size === "sm" ? "h-8 px-3 text-xs" : size === "lg" ? "h-12 px-5 text-base" : "h-10 px-4 text-sm",
      variant === "primary" && "bg-accent text-accent-ink hover:bg-accent/90",
      variant === "secondary" && "border border-line bg-surface text-ink hover:bg-surface2",
      variant === "ghost" && "text-muted hover:bg-surface2 hover:text-ink",
      variant === "danger" && "bg-bad text-white hover:bg-bad/90",
      className,
    )}
  >
    {children}
  </button>
);

export const Card = ({ className, children, ...props }) => (
  <div {...props} className={cx("rounded-xl border border-line bg-surface shadow-card", className)}>
    {children}
  </div>
);

export const CardHeader = ({ title, subtitle, action }) => (
  <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
    <div className="min-w-0">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const Badge = ({ tone = "neutral", className, children }) => (
  <span
    className={cx(
      "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
      tone === "neutral" && "bg-surface2 text-muted",
      tone === "accent" && "bg-accent/10 text-accent",
      tone === "good" && "bg-good/10 text-good",
      tone === "bad" && "bg-bad/10 text-bad",
      tone === "live" && "bg-bad text-white",
      className,
    )}
  >
    {children}
  </span>
);

export const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
  </label>
);

export const inputClass =
  "w-full h-10 px-3 rounded-lg bg-surface border border-line text-ink text-sm placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent";

export const TeamLogo = ({ team, size = 24, className }) => {
  const [failed, setFailed] = useState(false);
  const t = TEAMS[team];
  if (!t)
    return (
      <span
        className={cx("inline-block flex-shrink-0 rounded-full bg-surface2", className)}
        style={{ width: size, height: size }}
      />
    );
  if (failed) {
    return (
      <span
        className={cx(
          "inline-flex flex-shrink-0 items-center justify-center rounded-full font-bold text-white",
          className,
        )}
        style={{ width: size, height: size, backgroundColor: t.color, fontSize: Math.max(7, size * 0.32) }}
      >
        {t.abbr}
      </span>
    );
  }
  return (
    <img
      src={teamLogo(team)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cx("flex-shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
};

export const Avatar = ({ player, size = 32, className }) => {
  const color = TEAMS[player?.favTeam]?.color;
  return (
    <span
      className={cx(
        "inline-flex flex-shrink-0 select-none items-center justify-center rounded-full font-semibold",
        !color && "border border-line bg-surface2 text-ink",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        ...(color ? { backgroundColor: color, color: "#fff" } : {}),
      }}
    >
      {initials(player?.name)}
    </span>
  );
};

export const Segmented = ({ options, value, onChange, className }) => (
  <div className={cx("inline-flex rounded-lg border border-line bg-surface2 p-1", className)} role="tablist">
    {options.map((o) => (
      <button
        key={o.value}
        role="tab"
        aria-selected={value === o.value}
        onClick={() => onChange(o.value)}
        className={cx(
          "h-8 flex-1 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors",
          value === o.value ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
        )}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const Spinner = ({ className }) => (
  <span
    className={cx(
      "inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent",
      className,
    )}
  />
);

export const ProgressBar = ({ value, max }) => (
  <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
    <div
      className="h-full rounded-full bg-accent transition-all"
      style={{ width: `${Math.round((value / max) * 100)}%` }}
    />
  </div>
);

export const EmptyState = ({ icon: Icon, title, children, action }) => (
  <div className="px-6 py-12 text-center">
    {Icon && (
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface2">
        <Icon size={22} className="text-muted" />
      </div>
    )}
    <h3 className="text-base font-semibold text-ink">{title}</h3>
    {children && <div className="mx-auto mt-1 max-w-sm text-sm text-muted">{children}</div>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

// Bottom sheet on phones, centered dialog on larger screens.
export const Sheet = ({ title, onClose, children, footer, wide = false }) => {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <div className="flex h-14 flex-shrink-0 items-center justify-between border-b border-line px-5">
          <h2 className="text-base font-semibold">{title}</h2>
          {onClose && (
            <button
              onClick={onClose}
              className="-mr-1.5 rounded-md p-1.5 text-muted hover:bg-surface2 hover:text-ink"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="pb-safe flex flex-shrink-0 justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

// ---------- Confirm + toasts ----------
const UiContext = createContext(null);
export const useUi = () => useContext(UiContext);

export const UiProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const toast = useCallback((message, tone = "good") => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const confirm = useCallback((opts) => new Promise((resolve) => setConfirmState({ ...opts, resolve })), []);
  const close = (v) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  return (
    <UiContext.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed bottom-20 left-1/2 z-[70] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 space-y-2 sm:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="flex items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-bg shadow-pop"
          >
            {t.tone === "bad" ? (
              <AlertCircle size={16} className="flex-shrink-0 text-bad" />
            ) : (
              <Check size={16} className="flex-shrink-0 text-good" />
            )}
            {t.message}
          </div>
        ))}
      </div>
      {confirmState && (
        <Sheet
          title={confirmState.title}
          onClose={() => close(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => close(false)}>
                {confirmState.cancelLabel || "Cancel"}
              </Button>
              <Button variant={confirmState.danger ? "danger" : "primary"} onClick={() => close(true)}>
                {confirmState.confirmLabel || "Confirm"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted">{confirmState.message}</p>
        </Sheet>
      )}
    </UiContext.Provider>
  );
};
