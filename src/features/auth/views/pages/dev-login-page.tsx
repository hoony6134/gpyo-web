import { type FormEvent, useState } from 'react';

import { useNavigate } from '@tanstack/react-router';

import {
  BackLink,
  BottomCta,
  Button,
  Notice,
  PageLead,
  PageTitle,
  TextField,
  VoterShell,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import { safeReturnTo, useDevLogin } from '@/features/auth/viewmodels';

/** `VITE_AUTH_MODE=dev` 일 때만 라우트가 열린다. gpyo-api 도 AUTH_MODE=dev 여야 동작한다. */
export function DevLoginPage({ next }: DevLoginPage.Props) {
  const navigate = useNavigate();
  const login = useDevLogin();
  const [form, setForm] = useState({
    studentId: '20245001',
    name: '김지스트',
    email: 'gist@gm.gist.ac.kr',
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(form, {
      onSuccess: () => navigate({ href: safeReturnTo(next), replace: true }),
    });
  };

  return (
    <VoterShell>
      <BackLink to="/" />
      <PageTitle className="mt-2">개발용 로그인</PageTitle>
      <PageLead>운영 환경에서는 열리지 않아요.</PageLead>
      <form onSubmit={submit} className="mt-7 flex flex-1 flex-col gap-4">
        <label className="flex flex-col gap-2 text-sm font-semibold">
          <span className="text-ink-2">학번</span>
          <TextField
            value={form.studentId}
            onChange={set('studentId')}
            inputMode="numeric"
            required
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          <span className="text-ink-2">이름</span>
          <TextField value={form.name} onChange={set('name')} required />
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          <span className="text-ink-2">메일</span>
          <TextField type="email" value={form.email} onChange={set('email')} required />
        </label>
        {login.isError && <Notice tone="negative">{errorMessage(login.error)}</Notice>}
        <BottomCta>
          <Button type="submit" block disabled={login.isPending}>
            로그인
          </Button>
        </BottomCta>
      </form>
    </VoterShell>
  );
}

export namespace DevLoginPage {
  export type Props = { next?: string };
}
