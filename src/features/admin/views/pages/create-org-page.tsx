import { type FormEvent, useState } from 'react';

import {
  BackLink,
  Button,
  Notice,
  PageLead,
  PageTitle,
  TextField,
  VoterShell,
} from '@/common/components';
import {
  ORG_NAME_MAX,
  accessErrorMessage,
  orgNameError,
  useCreateOrg,
} from '@/features/admin/viewmodels';

/**
 * 투표를 열 단체 만들기. 이름만 받는다.
 * 만들고 나면 내 권한이 새로 읽히고, 이 화면을 띄운 쪽이 관리 화면으로 보낸다.
 */
export function CreateOrgPage({ selfAdminUserId }: CreateOrgPage.Props) {
  const create = useCreateOrg();
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = orgNameError(name);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid || create.isPending) return;
    create.mutate({ name, selfAdminUserId });
  };

  return (
    <VoterShell as="main">
      <BackLink to="/" />
      <img src="/img/clay_ballot.svg" alt="" width={72} height={72} className="mt-1 -ml-1 block" />
      <PageTitle className="mt-3">
        투표를 열 단체를
        <br />
        먼저 만들어요
      </PageTitle>
      <PageLead>
        동아리, 학생회, 모임처럼 투표를 여는 곳의 이름이에요. 투표 화면에서 투표 제목과 함께 보여요.
      </PageLead>

      <form onSubmit={submit} className="mt-7 flex flex-1 flex-col">
        <label className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold">단체 이름</span>
          <TextField
            autoFocus
            autoComplete="organization"
            placeholder="예: 지스트 사진 동아리"
            maxLength={ORG_NAME_MAX + 20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={touched && !!invalid}
            aria-describedby="org-name-help"
          />
        </label>
        <p
          id="org-name-help"
          className={
            touched && invalid
              ? 'text-negative m-0 mt-2 text-[13px] leading-[18px] font-semibold'
              : 'text-ink-2 m-0 mt-2 text-[13px] leading-[18px]'
          }
        >
          {touched && invalid ? invalid : `2자에서 ${ORG_NAME_MAX}자까지 적을 수 있어요.`}
        </p>

        <ul className="text-ink-2 m-0 mt-6 flex list-none flex-col gap-2 p-0 text-sm leading-5">
          <li>만든 사람이 단체 관리자가 돼요. 다른 사람에게도 권한을 줄 수 있어요.</li>
          <li>한 사람이 단체를 5개까지 만들 수 있어요.</li>
          <li>운영진이 확인한 단체에는 이름 옆에 확인 표시가 붙어요.</li>
        </ul>

        {create.isError && (
          <Notice tone="negative" className="mt-5">
            {accessErrorMessage(create.error)}
          </Notice>
        )}

        <div className="mt-auto pt-8">
          <Button type="submit" block disabled={create.isPending}>
            {create.isPending ? '만드는 중이에요' : '단체 만들기'}
          </Button>
        </div>
      </form>
    </VoterShell>
  );
}

export namespace CreateOrgPage {
  export type Props = {
    /** 시스템 관리자가 만들 때: 서버가 관리자 권한을 자동으로 주지 않아서 이어서 자신에게 준다 */
    selfAdminUserId?: string;
  };
}
