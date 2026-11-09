import { useEffect, useRef, type ReactNode } from "react";
import {
  BedDouble,
  Bus,
  Camera,
  CircleEllipsis,
  LoaderCircle,
  ShoppingBag,
  Utensils,
  X,
} from "lucide-react";
import type { Category } from "../shared/types";

export const categories: {
  id: Category;
  label: string;
  icon: typeof Utensils;
}[] = [
  { id: "food", label: "Food & drinks", icon: Utensils },
  { id: "stay", label: "Stays", icon: BedDouble },
  { id: "transport", label: "Transport", icon: Bus },
  { id: "activities", label: "Experiences", icon: Camera },
  { id: "shopping", label: "Shopping", icon: ShoppingBag },
  { id: "other", label: "Other", icon: CircleEllipsis },
];

export function Logo() {
  return (
    <span className="logo">
      budgetly<span className="logo-dot">.</span>
    </span>
  );
}

export function Spinner() {
  return <LoaderCircle className="spin" size={18} aria-label="Loading" />;
}

export function Avatar({
  name,
  index = 0,
  small = false,
}: {
  name: string;
  index?: number;
  small?: boolean;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={`avatar avatar-${index % 6}${small ? " avatar-small" : ""}`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function CategoryIcon({ category }: { category: Category }) {
  const Icon = categories.find((item) => item.id === category)!.icon;
  return (
    <span className={`category-icon category-${category}`}>
      <Icon size={19} strokeWidth={1.7} />
    </span>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = `dialog-${title.replace(/\W/g, "-").toLowerCase()}`;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? " modal-wide" : ""}`}
      aria-labelledby={heading}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <div>
          <h2 id={heading}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ErrorMessage({ message }: { message: string }) {
  return message ? (
    <p className="form-error" role="alert">
      {message}
    </p>
  ) : null;
}

export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function dateLabel(
  value: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", options);
}

export function dateRange(start: string, end: string) {
  if (!start) return "Dates to be decided";
  if (!end || start === end)
    return dateLabel(start, { day: "numeric", month: "long", year: "numeric" });
  return `${dateLabel(start)} – ${dateLabel(end, { day: "numeric", month: "short", year: "numeric" })}`;
}
