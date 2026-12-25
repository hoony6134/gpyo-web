import { type ReactNode } from 'react';

import { cn } from '@/common/utils';

/** 가로로 넘치면 표 안에서만 스크롤된다(페이지는 넘치지 않는다). */
export function AdminTable({ head, children, minWidth = 760 }: AdminTable.Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0" style={{ minWidth }}>
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className="text-ink-2 border-line-strong border-b px-3 py-2.5 text-left text-[13px] font-semibold"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_tr:last-child>*]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}

export namespace AdminTable {
  export type Props = { head: string[]; children: ReactNode; minWidth?: number };
}

export function Td({ header, className, children }: Td.Props) {
  const Tag = header ? 'th' : 'td';
  return (
    <Tag
      scope={header ? 'row' : undefined}
      className={cn(
        'border-line border-b px-3 py-[17px] text-left align-middle text-sm leading-5',
        header ? 'font-semibold' : 'font-normal',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export namespace Td {
  export type Props = { header?: boolean; className?: string; children?: ReactNode };
}
