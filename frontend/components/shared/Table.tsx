import { cn } from "cn";

/** Table primitives — quiet by design: hairline separators, no heavy chrome. */

export function TableShell({
  children,
  className,
  maxHeight,
}: {
  children: React.ReactNode;
  className?: string;
  maxHeight?: string;
}) {
  return (
    <div
      className={cn("overflow-auto rounded-lg", className)}
      style={maxHeight ? { maxHeight } : undefined}
    >
      {children}
    </div>
  );
}

export function DataTable({
  headers,
  children,
  className,
  stickyHeader = true,
  minWidth,
  compact = false,
}: {
  headers: React.ReactNode[];
  children: React.ReactNode;
  className?: string;
  stickyHeader?: boolean;
  minWidth?: number;
  /** Compact rows (36–40px) for dense operational lists. */
  compact?: boolean;
}) {
  return (
    <table
      className={cn("w-full border-collapse text-[14px]", className)}
      style={minWidth ? { minWidth } : undefined}
    >
      <thead className={cn(stickyHeader && "sticky top-0 z-10")}>
        <tr className="border-b border-border">
          {headers.map((header, index) => (
            <th
              key={index}
              scope="col"
              className={cn(
                "bg-secondary px-3 text-left text-[12.5px] font-medium text-muted-foreground first:pl-5 last:pr-5",
                compact ? "py-2.5" : "py-3",
              )}
            >
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export function NumericCell({
  children,
  className,
  compact = false,
}: {
  children: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <td
      className={cn(
        "px-3 text-right num",
        compact ? "py-2.5" : "py-3.5",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function TextCell({
  children,
  className,
  compact = false,
}: {
  children: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <td
      className={cn(
        "px-3 align-middle",
        compact ? "py-2.5" : "py-3.5",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
    </a>
  );
}
