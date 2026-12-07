import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PaginationInfo } from "@shared/api";

export interface DataGridColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  className?: string;
  headerClassName?: string;
  sticky?: boolean;
  shrink?: boolean;
  wrap?: boolean;
  render?: (item: T, index: number) => ReactNode;
}

interface DataGridProps<T> {
  data: T[];
  columns: DataGridColumn<T>[];
  rowKey: (item: T) => string | number;
  sortBy?: string;
  sortDir?: "ASC" | "DESC";
  onSort?: (key: string) => void;
  pagination?: PaginationInfo | null;
  onPageChange?: (page: number) => void;
  isLoading?: boolean;
  emptyMessage?: string;
  mobileCard?: (item: T) => ReactNode;
  onRowClick?: (item: T) => void;
}

function SortIcon({ column, sortBy, sortDir }: { column: string; sortBy: string; sortDir: "ASC" | "DESC" }) {
  if (sortBy !== column) return <ChevronsUpDown className="h-3 w-3 opacity-40" />;
  return sortDir === "ASC" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />;
}

function stickyClasses(isSticky: boolean, bg = "bg-card") {
  return isSticky ? `sticky left-0 z-10 ${bg} shadow-[1px_0_0_0_hsl(var(--border))]` : "";
}

export function DataGrid<T>({
  data,
  columns,
  rowKey,
  sortBy = "",
  sortDir = "ASC",
  onSort,
  pagination,
  onPageChange,
  isLoading = false,
  emptyMessage,
  mobileCard,
  onRowClick,
}: DataGridProps<T>) {
  const { t } = useTranslation();
  const empty = emptyMessage ?? t("grid.empty");

  const paginationFooter = pagination && pagination.total > 0 && (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
      <span>
        {t("grid.showing", {
          from: (pagination.page - 1) * pagination.limit + 1,
          to: Math.min(pagination.page * pagination.limit, pagination.total),
          total: pagination.total,
        })}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange?.(pagination.page - 1)}
          disabled={pagination.page <= 1}
          aria-label={t("grid.previous")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-xs">
          {t("grid.page", { page: pagination.page, pages: pagination.totalPages })}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange?.(pagination.page + 1)}
          disabled={pagination.page >= pagination.totalPages}
          aria-label={t("grid.next")}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div role="status" aria-busy="true" aria-label={t("portal.loading")}>
        <div className="grid gap-3 sm:hidden">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="grid gap-2 border border-border bg-card p-4">
              <Skeleton className="h-5 w-36 max-w-full" />
              <Skeleton className="h-3 w-24 max-w-full" />
            </div>
          ))}
        </div>
        <div className="table-scroll hidden min-w-0 max-w-full sm:block">
          <Table className="w-max min-w-full">
            <TableHeader>
              <TableRow>
                {columns.map((col) => (
                  <TableHead key={col.key} className={cn("whitespace-nowrap", col.shrink && "w-px")}>
                    <Skeleton className="h-3 w-16" />
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  {columns.map((col) => (
                    <TableCell key={col.key}>
                      <Skeleton className="h-4 w-24 max-w-full" style={{ opacity: 1 - i * 0.12 }} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <>
      {mobileCard && (
        <div className="block space-y-3 sm:hidden">
          {data.map((item) => (
            <div
              key={rowKey(item)}
              role={onRowClick ? "button" : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(item) : undefined}
              onKeyDown={
                onRowClick
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onRowClick(item);
                      }
                    }
                  : undefined
              }
              className={`min-w-0 border border-border bg-card p-4 ${onRowClick ? "cursor-pointer" : ""}`}
            >
              {mobileCard(item)}
            </div>
          ))}
          {paginationFooter}
        </div>
      )}

      <div className={cn(mobileCard ? "hidden sm:block" : "block", "table-scroll min-w-0 max-w-full")}>
        <Table className="w-max min-w-full">
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className={cn(
                    "whitespace-nowrap",
                    col.shrink && "w-px",
                    col.sticky && stickyClasses(true, "bg-card"),
                    col.className,
                    col.headerClassName,
                  )}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.key)}
                      className="flex items-center gap-1 hover:text-foreground"
                    >
                      {col.label} <SortIcon column={col.key} sortBy={sortBy} sortDir={sortDir} />
                    </button>
                  ) : (
                    col.label
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((item, index) => (
              <TableRow
                key={rowKey(item)}
                onClick={onRowClick ? () => onRowClick(item) : undefined}
                className={onRowClick ? "cursor-pointer" : undefined}
              >
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn(
                      !col.wrap && "whitespace-nowrap",
                      col.wrap && "max-w-[260px] break-words",
                      col.shrink && "w-px",
                      col.sticky && stickyClasses(true),
                      col.className,
                    )}
                  >
                    {col.render ? col.render(item, index) : String((item as Record<string, unknown>)[col.key] ?? "—")}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {paginationFooter}
      </div>
    </>
  );
}
