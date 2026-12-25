import { type RankedDenominator, type RankedTieBreak } from '@/features/admin/viewmodels';

import { ChipSelect } from './setting-row';

/**
 * 순위 선택 문항의 개표 기준. 어떻게 세는지를 쉬운 말로 설명하고,
 * 선거관리 기구가 미리 정해 둬야 하는 두 가지(과반의 기준, 최저 득표가 같을 때)를 고르게 한다.
 */
export function RankedSettings({
  denominator,
  tieBreak,
  onDenominator,
  onTieBreak,
}: RankedSettings.Props) {
  return (
    <div className="bg-bg flex flex-col gap-4 rounded-[14px] p-4">
      <div className="flex flex-col gap-2">
        <span className="text-[15px] font-semibold">순위 선택은 이렇게 세요</span>
        <ol className="text-ink-soft m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] leading-[21px]">
          <li>유권자는 1순위와 2순위를 적어요. 2순위는 비워 둘 수 있어요.</li>
          <li>먼저 1순위만 세요. 과반을 얻은 후보가 있으면 그 후보가 당선이에요.</li>
          <li>
            없으면 표가 가장 적은 후보가 탈락해요. 그 후보를 1순위로 적은 표는 2순위 후보에게
            옮겨요.
          </li>
          <li>옮길 곳이 없는 표(2순위가 비었거나 이미 탈락한 후보인 표)는 그때부터 세지 않아요.</li>
          <li>과반을 얻은 후보가 나올 때까지 되풀이해요.</li>
        </ol>
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          후보가 3명 이상일 때 쓸 수 있어요. 순위는 2순위까지만 받아요.
        </p>
      </div>

      <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex min-w-[180px] flex-1 flex-col gap-[3px]">
          <span className="text-[15px] font-semibold">과반을 따지는 기준</span>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            몇 표 가운데 절반을 넘어야 당선인지 정해요.
          </span>
        </span>
        <ChipSelect
          value={denominator}
          onChange={(e) => onDenominator(e.target.value as RankedDenominator)}
          className="h-11 max-w-full"
        >
          <option value="continuing">그 단계에 남아 있는 표</option>
          <option value="valid">유효표 전체</option>
          <option value="counted">기권을 포함한 전체 표</option>
        </ChipSelect>
      </label>

      <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex min-w-[180px] flex-1 flex-col gap-[3px]">
          <span className="text-[15px] font-semibold">가장 적은 표가 같을 때</span>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            탈락할 후보를 누가 어떻게 정하는지예요.
          </span>
        </span>
        <ChipSelect
          value={tieBreak}
          onChange={(e) => onTieBreak(e.target.value as RankedTieBreak)}
          className="h-11 max-w-full"
        >
          <option value="stop">선거관리 기구가 정해요</option>
          <option value="lookback">앞 단계에서 표가 더 적은 후보가 탈락해요</option>
        </ChipSelect>
      </label>

      <ul className="text-ink-2 m-0 flex list-disc flex-col gap-1 pl-4 text-[13px] leading-[18px]">
        <li>
          이 기준은 선거를 확정하면 바꿀 수 없고 누구나 볼 수 있어요. 선거관리 기구에서 먼저 정해
          주세요.
        </li>
        <li>
          개표하면 1순위와 2순위 조합별 표 수가 공개돼요. 선거인이 아주 적으면 조합만 보고 누구의
          표인지 짐작할 수 있으니 주의해 주세요.
        </li>
      </ul>
    </div>
  );
}

export namespace RankedSettings {
  export type Props = {
    denominator: RankedDenominator;
    tieBreak: RankedTieBreak;
    onDenominator: (next: RankedDenominator) => void;
    onTieBreak: (next: RankedTieBreak) => void;
  };
}
