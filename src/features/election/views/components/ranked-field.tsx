import { useId } from 'react';

import {
  type Material,
  type RankedPick,
  pickAnnouncement,
  pickFirst,
  pickSecond,
  takenAsFirst,
} from '@/features/election/viewmodels';

import { OptionCard } from './option-card';

/**
 * 순위 선택 문항 하나. 1순위와 2순위를 각각 라디오 묶음으로 고른다.
 * - 같은 후보를 두 번 고를 수 없다: 1순위로 고른 후보는 2순위 묶음에서 고를 수 없게 된다.
 * - 2순위는 비워 둘 수 있지만, 비워 두겠다는 것도 직접 골라야 한다(어떻게 세는지 설명을 읽고 정하도록).
 * 라디오 묶음이라 방향키로 옮겨 다닐 수 있고, 화면 읽기 프로그램이 "1순위, 4개 중 2번째"처럼 읽어 준다.
 */
export function RankedField({
  name,
  options,
  allowBlank,
  pick,
  onChange,
  materialsOf,
}: RankedField.Props) {
  const id = useId();
  const blank = pick.first === 'blank';
  const firstChosen = typeof pick.first === 'number';

  return (
    <div className="flex flex-col gap-8">
      <div role="radiogroup" aria-labelledby={`${id}-first`} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-first`} className="m-0 text-[17px] leading-6 font-bold">
            1순위
          </h2>
          <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
            가장 뽑고 싶은 후보를 골라 주세요.
          </p>
        </div>
        {options.map((option, o) => (
          <OptionCard
            key={o}
            name={`${name}-first`}
            value={o}
            number={o + 1}
            label={option}
            checked={pick.first === o}
            materials={materialsOf(o)}
            onChange={() => onChange(pickFirst(pick, o))}
          />
        ))}
        {allowBlank && (
          <OptionCard
            name={`${name}-first`}
            value={-1}
            label="기권"
            hint="어느 후보에게도 순위를 주지 않아요. 투표율에는 들어가요."
            checked={blank}
            onChange={() => onChange(pickFirst(pick, 'blank'))}
          />
        )}
      </div>

      {!blank && (
        <div
          role="radiogroup"
          aria-labelledby={`${id}-second`}
          aria-describedby={`${id}-second-help`}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-second`} className="m-0 text-[17px] leading-6 font-bold">
              2순위
            </h2>
            <p id={`${id}-second-help`} className="text-ink-2 m-0 text-[13px] leading-[18px]">
              {firstChosen
                ? '과반을 얻은 후보가 없으면 표가 가장 적은 후보부터 탈락해요. 내 1순위 후보가 탈락하면 내 표는 2순위 후보에게 넘어가요.'
                : '1순위를 먼저 골라 주세요.'}
            </p>
          </div>
          {options.map((option, o) => {
            const taken = takenAsFirst(pick, o);
            return (
              <OptionCard
                key={o}
                name={`${name}-second`}
                value={o}
                number={o + 1}
                label={option}
                hint={taken ? '1순위로 골랐어요.' : undefined}
                disabled={!firstChosen || taken}
                checked={pick.second === o}
                onChange={() => onChange(pickSecond(pick, o))}
              />
            );
          })}
          <OptionCard
            name={`${name}-second`}
            value={-1}
            label="2순위는 비워 둘게요"
            hint="1순위 후보가 탈락하면 내 표는 그 뒤로 세지 않아요."
            disabled={!firstChosen}
            checked={pick.second === 'none'}
            onChange={() => onChange(pickSecond(pick, 'none'))}
          />
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {pickAnnouncement(pick, options)}
      </p>
    </div>
  );
}

export namespace RankedField {
  export type Props = {
    /** 라디오 묶음의 이름(문항마다 달라야 한다) */
    name: string;
    options: string[];
    /** 기권(아무 순위도 적지 않음)을 받는 문항인지 */
    allowBlank: boolean;
    pick: RankedPick;
    onChange: (next: RankedPick) => void;
    /** 후보의 참고 자료 */
    materialsOf: (option: number) => Material[];
  };
}
