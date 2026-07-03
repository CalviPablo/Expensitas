import { clsx } from "clsx";
import type { ComponentProps } from "react";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={clsx(
        "rounded-lg border border-line bg-white p-5 shadow-soft",
        className,
      )}
      {...props}
    />
  );
}

export function Button({
  className,
  variant = "primary",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  return (
    <button
      className={clsx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
        variant === "primary" && "bg-moss text-white hover:bg-teal",
        variant === "secondary" && "border border-line bg-white text-ink hover:bg-paper",
        variant === "danger" && "bg-rose text-white hover:bg-rose/90",
        className,
      )}
      {...props}
    />
  );
}

export function Input(props: ComponentProps<"input">) {
  return (
    <input
      className="h-11 w-full rounded-md border border-line bg-white px-3 text-sm outline-none ring-moss/20 transition placeholder:text-muted focus:ring-4"
      {...props}
    />
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "good" | "warn" | "bad";
  children: React.ReactNode;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        tone === "neutral" && "bg-paper text-muted",
        tone === "good" && "bg-teal/10 text-teal",
        tone === "warn" && "bg-amber/10 text-amber",
        tone === "bad" && "bg-rose/10 text-rose",
      )}
    >
      {children}
    </span>
  );
}
