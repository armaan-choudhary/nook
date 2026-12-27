import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";

export type PixelIconName =
  | "wish-sealed" | "wish-open" | "gift" | "share" | "tree" | "santa"
  | "profile" | "group" | "snow" | "lights" | "chime" | "settings"
  | "locked" | "date" | "write" | "heart" | "back" | "forward"
  | "close" | "check" | "add" | "copy" | "link" | "send" | "star"
  | "clock" | "unlocked" | "sparkle" | "edit" | "delete" | "sound" | "mute";

export type PixelButtonVariant =
  | "cranberry" | "midnight" | "honey" | "evergreen"
  | "vanilla" | "plum" | "slate";

export interface PixelIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: PixelIconName;
  iconSize?: 24 | 32;
}

export interface PixelIconProps {
  name: PixelIconName;
  size?: 24 | 32;
  className?: string;
  alt?: string;
  style?: CSSProperties;
}

const ACTIONS = new Set<PixelIconName>([
  "back", "forward", "close", "check", "add", "copy", "link", "send",
  "star", "clock", "unlocked", "sparkle", "edit", "delete", "sound", "mute",
]);

export function PixelIcon({
  name,
  size = 24,
  className,
  alt = "",
  style,
}: PixelIconProps) {
  const directory = ACTIONS.has(name) ? "actions" : "icons";
  const sizeDirectory = size === 24 ? "compact" : "runtime";
  const src = `/art/nook-ui/${sizeDirectory}/${directory}/${name}.png`;
  const imageRef = useRef<HTMLImageElement>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const img = imageRef.current;
    setMissing(Boolean(img && img.complete && img.naturalWidth === 0));
  }, [src]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const snapPosition = () => {
      const rect = image.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const computed = getComputedStyle(image);
      const baseX = rect.left - (Number.parseFloat(computed.left) || 0);
      const baseY = rect.top - (Number.parseFloat(computed.top) || 0);
      const dx = Math.round(baseX * dpr) / dpr - baseX;
      const dy = Math.round(baseY * dpr) / dpr - baseY;
      image.style.left = `${dx}px`;
      image.style.top = `${dy}px`;
    };
    snapPosition();
  });

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const snapPosition = () => {
      const rect = image.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const computed = getComputedStyle(image);
      const baseX = rect.left - (Number.parseFloat(computed.left) || 0);
      const baseY = rect.top - (Number.parseFloat(computed.top) || 0);
      image.style.left = `${Math.round(baseX * dpr) / dpr - baseX}px`;
      image.style.top = `${Math.round(baseY * dpr) / dpr - baseY}px`;
    };
    window.addEventListener("resize", snapPosition);
    window.visualViewport?.addEventListener("resize", snapPosition);
    document.addEventListener("transitionend", snapPosition, true);
    document.addEventListener("animationend", snapPosition, true);
    void document.fonts?.ready.then(snapPosition);
    return () => {
      window.removeEventListener("resize", snapPosition);
      window.visualViewport?.removeEventListener("resize", snapPosition);
      document.removeEventListener("transitionend", snapPosition, true);
      document.removeEventListener("animationend", snapPosition, true);
    };
  }, []);

  return (
    <img
      ref={imageRef}
      className={["pixel-icon", size === 32 ? "pixel-icon--32" : "", className].filter(Boolean).join(" ")}
      src={src}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      data-art-missing={missing || undefined}
      width={size}
      height={size}
      style={style}
      draggable={false}
      onError={() => setMissing(true)}
    />
  );
}

export interface PixelButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PixelButtonVariant;
  icon?: PixelIconName;
  iconSize?: 24 | 32;
  children: ReactNode;
}

export function PixelButton({
  variant = "midnight",
  icon,
  iconSize = 24,
  className,
  children,
  type = "button",
  ...props
}: PixelButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={["pixel-button", `is-${variant}`, className].filter(Boolean).join(" ")}
    >
      {icon ? <PixelIcon name={icon} size={iconSize} /> : null}
      <span>{children}</span>
    </button>
  );
}

export function PixelIconButton({
  icon,
  iconSize = 24,
  className,
  type = "button",
  ...props
}: PixelIconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={["pixel-icon-button", className].filter(Boolean).join(" ")}
    >
      <PixelIcon name={icon} size={iconSize} />
    </button>
  );
}

export function PixelBadge({
  variant = "gold",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: "gold" | "red" | "green" | "violet" }) {
  return (
    <span {...props} className={["pixel-badge", `is-${variant}`, className].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}

export function PixelDivider({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} aria-hidden="true" className={["pixel-divider", className].filter(Boolean).join(" ")} />;
}

export function PixelCard({
  className,
  children,
  as: Component = "div",
  ...props
}: HTMLAttributes<HTMLElement> & { as?: "div" | "article" | "li" }) {
  return (
    <Component {...props} className={["pixel-card", className].filter(Boolean).join(" ")}>
      {children}
    </Component>
  );
}

export function PixelToggle({
  icon,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: PixelIconName; children: ReactNode }) {
  return (
    <button {...props} type="button" className={["pixel-toggle", className].filter(Boolean).join(" ")}>
      <PixelIcon name={icon} />
      <span>{children}</span>
    </button>
  );
}

export function PixelModal({
  open = true,
  onClose,
  labelledBy,
  className,
  children,
  closeDisabled = false,
  closeLabel = "Close dialog",
}: {
  open?: boolean;
  onClose?: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
  closeDisabled?: boolean;
  closeLabel?: string;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const requestClose = () => {
    if (!closeDisabled) onCloseRef.current?.();
  };
  const requestCloseRef = useRef(requestClose);
  useEffect(() => {
    onCloseRef.current = onClose;
    requestCloseRef.current = requestClose;
  });

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = dialogRef.current;
    dialog?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (dialog?.querySelector("dialog[open]")) return;
      if (event.key === "Escape" && !closeDisabled) {
        requestCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === firstItem || document.activeElement === dialog)) {
        event.preventDefault(); lastItem?.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault(); firstItem?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [closeDisabled, open]);

  if (!open) return null;
  return (
    <div className="pixel-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !closeDisabled) requestCloseRef.current();
    }}>
      <section ref={dialogRef} tabIndex={-1} className={["pixel-modal", className].filter(Boolean).join(" ")} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        <PixelIconButton icon="close" className="pixel-modal__close" aria-label={closeLabel} onClick={requestClose} disabled={closeDisabled} />
        {children}
      </section>
    </div>
  );
}

export interface PixelPanelProps extends HTMLAttributes<HTMLElement> {
  variant?: "starlight" | "letter" | "exchange" | "frost";
  as?: "section" | "div";
  children: ReactNode;
}

export function PixelPanel({
  variant = "starlight",
  as = "section",
  className,
  children,
  ...props
}: PixelPanelProps) {
  const Component = as;
  return (
    <Component
      {...props}
      className={["pixel-panel", `is-${variant}`, className].filter(Boolean).join(" ")}
    >
      {children}
    </Component>
  );
}
