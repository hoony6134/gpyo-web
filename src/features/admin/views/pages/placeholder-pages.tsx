import { AdminHeader, Card, Pill, SectionTitle } from '@/common/components';

import { AdminTable } from '../components';

function Soon({ title, lines }: { title: string; lines: string[] }) {
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle>{title}</SectionTitle>
        <Pill>준비 중</Pill>
      </div>
      <ul className="text-ink-2 m-0 flex list-none flex-col gap-2 p-0 text-sm leading-5">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </Card>
  );
}

/** 수동 승인(이의신청 심사). 다음 단계에서 구현한다. */
export function ApprovalsPage() {
  return (
    <>
      <AdminHeader title="수동 승인" actions={<Pill>준비 중</Pill>} />
      <Soon
        title="이의신청"
        lines={[
          '명부 누락·분류 불일치·투표권 재발급 신청을 여기서 심사해요.',
          '승인에는 발의자를 뺀 승인자가 설정한 수만큼 필요해요.',
          '처리 사유는 감사 로그에 남아요.',
        ]}
      />
    </>
  );
}

/** 권한과 감사 로그. 다음 단계에서 구현한다. */
export function AccessPage() {
  return (
    <>
      <AdminHeader title="권한과 감사 로그" actions={<Pill>준비 중</Pill>} />
      <Card tone="admin" as="section" className="flex flex-col gap-4">
        <SectionTitle>부여된 권한</SectionTitle>
        <AdminTable head={['사람', '역할 또는 권한', '범위', '만료']} minWidth={560}>
          <tr>
            <td colSpan={4} className="text-ink-2 px-3 py-6 text-sm">
              권한 부여와 회수는 준비 중이에요.
            </td>
          </tr>
        </AdminTable>
        <span className="text-ink-2 text-[13px]">
          후보자와 선거운동원에게는 관리·심사·개표 역할을 줄 수 없어요.
        </span>
      </Card>
      <Soon
        title="감사 로그"
        lines={['관리 화면에서 한 일은 모두 기록돼요.', '기록 조회와 내보내기는 준비 중이에요.']}
      />
    </>
  );
}
