import { cn } from "cn";

/** Consistent operational table primitives. */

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
      className={cn(
        "overflow-auto rounded-[4px] border border-border bg-card",
        className,
      )}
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
}: {
  headers: React.ReactNode[];
  children: React.ReactNode;
  className?: string;
  stickyHeader?: boolean;
  minWidth?: number;
}) {
  return (
    <table className={cn("w-full border-collapse text-[13px]", className)} style={minWidth ? { minWidth } : undefined}>
      <thead className={cn(stickyHeader && "sticky top-0 z-10")}>
        <tr className="bg-[#f7f9fb]">
          {headers.map((header, index) => (
            <th
              key={index}
              scope="col"
              className="border-b border-border px-3 py-2 text-left text-[11.5px] font-semibold uppercase tracking-[0.03em] text-[#5b6b7a] first:pl-4 last:pr-4"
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

export function NumericCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={cn("px-3 py-2.5 text-right num", className)}>{children}</td>;
}

export function TextCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={cn("px-3 py-2.5 align-top", className)}>{children}</td>;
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
