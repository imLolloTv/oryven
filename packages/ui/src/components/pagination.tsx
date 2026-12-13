import { cn } from "../utils.ts";
import { Button } from "./button.tsx";

export interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  itemLabel?: string;
  previousLabel?: string;
  nextLabel?: string;
  ariaLabel?: string;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  itemLabel = "items",
  previousLabel = "Previous",
  nextLabel = "Next",
  ariaLabel = "Pagination",
  onPageChange,
  className,
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.09] pt-5",
        className,
      )}
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        {previousLabel}
      </Button>
      <span className="text-xs text-ink-secondary tabular-nums">
        <span className="font-medium text-ink">{page}</span> /{" "}
        <span className="font-medium text-ink">{totalPages}</span>
        {totalItems !== undefined ? ` · ${totalItems.toLocaleString()} ${itemLabel}` : ""}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        {nextLabel}
      </Button>
    </nav>
  );
}
