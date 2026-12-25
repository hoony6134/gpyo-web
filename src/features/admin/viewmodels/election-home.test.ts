import { describe, expect, it } from 'vitest';

import { NO_ORG, electionHomeError, electionHomeOf } from './election-home';

const photo = { id: 'o1', name: '사진 동아리' };
const band = { id: 'o2', name: '밴드 동아리' };

describe('electionHomeOf', () => {
  it('단체가 없어도 로그인한 모든 사용자의 투표는 만들 수 있다', () => {
    const home = electionHomeOf([], '', 'OPEN');
    expect(home).toMatchObject({ org: undefined, personal: true, value: NO_ORG });
    expect(home.options).toEqual([{ value: NO_ORG, label: '단체 없이 만들기' }]);
    expect(electionHomeError(home)).toBeNull();
  });

  it('단체가 없으면 명부를 쓰는 선거는 만들 수 없다', () => {
    const home = electionHomeOf([], '', 'ROSTER');
    expect(home).toEqual({ org: undefined, personal: false, options: [], value: '' });
    expect(electionHomeError(home)).toMatch(/단체가 필요해요/);
  });

  it('단체가 있으면 "단체 없이 만들기"가 맨 앞에 있고, 고르지 않으면 단체로 연다', () => {
    const home = electionHomeOf([photo], '', 'OPEN');
    expect(home.options.map((o) => o.label)).toEqual(['단체 없이 만들기', '사진 동아리']);
    expect(home).toMatchObject({ org: 'o1', personal: false, value: 'o1' });
    expect(electionHomeOf([photo, band], NO_ORG, 'OPEN')).toMatchObject({
      org: undefined,
      personal: true,
      value: NO_ORG,
    });
    expect(electionHomeOf([photo, band], 'o2', 'OPEN')).toMatchObject({
      org: 'o2',
      personal: false,
    });
  });

  it('단체 없이 만들기를 골랐다가 명부로 바꾸면 단체로 돌아온다', () => {
    const home = electionHomeOf([photo, band], NO_ORG, 'ROSTER');
    expect(home).toMatchObject({ org: 'o1', personal: false, value: 'o1' });
    expect(home.options.map((o) => o.value)).toEqual(['o1', 'o2']);
    // 하나뿐이면 고를 것이 없다
    expect(electionHomeOf([photo], '', 'ROSTER').options).toEqual([]);
  });
});
