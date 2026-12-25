import { Fragment } from 'react';

import { MATRIX_ROLES, roleMatrix } from '../../viewmodels';

/** 역할마다 할 수 있는 일을 나란히 견주는 표. 접어 두었다가 펼쳐 본다. */
export function RoleMatrix() {
  return (
    <details className="bg-bg group rounded-xl">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        역할마다 할 수 있는 일 비교하기
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          className="text-ink-2 shrink-0 transition-transform group-open:rotate-180"
        >
          <path
            d="M3.5 6l4.5 4.5L12.5 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>
      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <caption className="sr-only">역할별로 할 수 있는 일</caption>
          <thead>
            <tr>
              <th scope="col" className="bg-bg sticky left-0 py-2 pr-3 text-left font-normal">
                <span className="sr-only">할 일</span>
              </th>
              {MATRIX_ROLES.map((r) => (
                <th
                  key={r.role}
                  scope="col"
                  className="px-2 py-2 text-center text-[13px] font-semibold whitespace-nowrap"
                >
                  {r.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {roleMatrix.map((group) => (
              <Fragment key={group.title}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={MATRIX_ROLES.length + 1}
                    className="text-ink-2 pt-4 pb-1.5 text-left text-[13px] font-semibold"
                  >
                    <span className="sticky left-0">{group.title}</span>
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.label} className="border-line-strong border-t">
                    <th
                      scope="row"
                      className="bg-bg sticky left-0 py-2.5 pr-3 text-left font-normal whitespace-nowrap"
                    >
                      {row.label}
                    </th>
                    {row.allowed.map((ok, i) => (
                      <td key={MATRIX_ROLES[i].role} className="px-2 py-2.5 text-center">
                        {ok ? (
                          <span className="text-accent font-bold" aria-label="할 수 있어요">
                            ✓
                          </span>
                        ) : (
                          <span className="text-ink-3" aria-label="할 수 없어요">
                            –
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <p className="text-ink-2 m-0 mt-3 text-[13px] leading-[18px]">
          어떤 역할도 표의 내용은 볼 수 없어요. 개표 위원은 역할이 아니라 선거마다 따로 지정해요.
        </p>
      </div>
    </details>
  );
}
