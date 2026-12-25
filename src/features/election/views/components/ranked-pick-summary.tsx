/**
 * 제출 전 확인 화면에 보이는 순위 선택 문항의 내 선택.
 * 순위마다 한 줄로 적고, 2순위를 비워 뒀으면 그 표가 어떻게 세어지는지 함께 적는다.
 */
export function RankedPickSummary({ options, ranking, title }: RankedPickSummary.Props) {
  if (ranking.length === 0)
    return (
      <div className="flex flex-col gap-[5px]">
        <span className="text-[22px] leading-7 font-bold tracking-[-0.3px]">기권</span>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          {title ? `${title}, ` : ''}어느 후보에게도 순위를 주지 않아요.
        </span>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {title && <span className="text-ink-2 text-[13px] leading-[18px]">{title}</span>}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {[0, 1].map((rank) => {
          const option = ranking[rank];
          return (
            <li key={rank} className="flex items-center gap-3.5">
              <span className="text-ink-2 w-11 shrink-0 text-[15px] font-semibold">
                {rank + 1}순위
              </span>
              {option === undefined ? (
                <span className="flex min-w-0 flex-col gap-[3px]">
                  <span className="text-[17px] leading-6 font-semibold">비워 뒀어요</span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">
                    1순위 후보가 탈락하면 내 표는 그 뒤로 세지 않아요.
                  </span>
                </span>
              ) : (
                <>
                  <span className="bg-accent flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white">
                    {option + 1}
                  </span>
                  <span className="min-w-0 text-[20px] leading-7 font-bold tracking-[-0.3px]">
                    {options[option] ?? ''}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export namespace RankedPickSummary {
  export type Props = {
    options: string[];
    /** 순위대로 적은 후보 번호. 빈 배열은 기권 */
    ranking: number[];
    /** 문항이 여럿일 때 붙이는 문항 이름 */
    title?: string;
  };
}
