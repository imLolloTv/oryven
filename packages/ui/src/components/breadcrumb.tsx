import type { ReactNode } from "react";
import { cn } from "../utils.ts";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  renderLink?: (label: string) => ReactNode;
}

export interface BreadcrumbProps {
  items: readonly BreadcrumbItem[];
  className?: string;
}

export function Breadcrumb({ items, className }: BreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className={cn("flex items-center gap-1.5 text-xs", className)}>
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="flex items-center gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="text-ink-muted">
                  /
                </span>
              )}
              {isLast ? (
                <span aria-current="page" className="font-medium text-ink">
                  {item.label}
                </span>
              ) : item.renderLink ? (
                item.renderLink(item.label)
              ) : item.href ? (
                <a href={item.href} className="text-ink-secondary transition-colors hover:text-ink">
                  {item.label}
                </a>
              ) : (
                <span className="text-ink-secondary">{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
