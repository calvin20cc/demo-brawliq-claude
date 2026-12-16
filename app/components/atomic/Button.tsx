import { cn } from "@/app/lib/utils/cn";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "tertiary" | "destructive";
  isLoading?: boolean;
  children: ReactNode;
}

export type ButtonVariant = NonNullable<ButtonProps["variant"]>;

// Shared with link-styled-as-button call sites (a <Link> must not be a <button>).
export function buttonClasses(variant: ButtonVariant = "primary", className?: string): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium",
    "min-h-[44px] px-4 py-2 transition-colors",
    "disabled:pointer-events-none disabled:opacity-50",
    variant === "primary" && "bg-brand-gold text-brand-ink hover:bg-brand-gold/90",
    variant === "secondary" &&
      "border border-brand-gold text-brand-gold bg-transparent hover:bg-brand-gold/10",
    variant === "tertiary" && "text-brand-gold bg-transparent underline-offset-2 hover:underline",
    variant === "destructive" &&
      "border border-danger text-danger bg-transparent hover:bg-danger/10",
    className
  );
}

export function Button({
  variant = "primary",
  isLoading = false,
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || isLoading;
  return (
    <button
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={buttonClasses(variant, className)}
      {...rest}
    >
      {isLoading ? (
        <>
          <span
            aria-hidden="true"
            className="motion-safe:animate-spin h-4 w-4 rounded-full border-2 border-current border-t-transparent"
          />
          <span className="sr-only">Loading</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
