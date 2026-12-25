import { AdminHeader, Card, Pill, SectionTitle } from '@/common/components';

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
