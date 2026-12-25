import { Link } from '@tanstack/react-router';

import {
  BottomCta,
  Button,
  Card,
  CenterState,
  Notice,
  PageLead,
  PageTitle,
  Pill,
  VoterShell,
  buttonClass,
  toast,
} from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  formatDateTime,
  formatNumber,
  formatPct,
  formatRemaining,
  formatTime,
} from '@/common/utils';
import {
  LOGIN_GATE_NOTE,
  electorateWord,
  isOpenElectorate,
  phaseOf,
  shareNote,
  statusBadge,
  useElection,
  useTurnout,
  visibilityOf,
} from '@/features/election/viewmodels';

import { QuorumMeter } from '../components';

const refreshLabel = (min: number | undefined) =>
  min === undefined
    ? null
    : min === 0
      ? '실시간'
      : min < 0
        ? '마감 후 갱신'
        : min % 60 === 0
          ? `${min / 60}시간마다 갱신`
          : `${min}분마다 갱신`;

/**
 * 투표율 페이지. 볼 수 있는지는 서버가 정한다. 선거의 공개 범위를 먼저, 투표율 페이지의 공개 범위를 그다음에 본다:
 * 404 → 만들지 않은 페이지이거나 선거인에게만 공개된 선거(서버가 둘을 가르지 않는다), 401·403 → 로그인 또는 볼 수 없는 페이지, 200 → 투표율.
 */
export function TurnoutPage({ id, signedIn }: TurnoutPage.Props) {
  const query = useTurnout(id);
  // 제목은 투표율 응답에 없으면 로그인한 사람에게만 선거 정보에서 가져온다
  const title = useElection(id, signedIn && query.data?.state === 'ok').data?.election.title;
  const access = query.data;

  if (!access || access.state !== 'ok')
    return (
      <VoterShell tone="grouped" as="main">
        {query.isPending ? (
          <CenterState loading />
        ) : query.isError ? (
          <CenterState title="불러오지 못했어요" description={errorMessage(query.error)} />
        ) : access?.state === 'none' && signedIn ? (
          <CenterState
            title="볼 수 없는 페이지예요"
            description="투표율 페이지를 만들지 않은 선거이거나, 선거인에게만 공개된 선거예요."
            action={<HomeLink />}
          />
        ) : access?.state === 'none' ? (
          <CenterState
            title="볼 수 없는 페이지예요"
            description="투표율 페이지를 만들지 않은 선거이거나, 선거인에게만 공개된 선거예요. 선거인이라면 로그인하고 다시 확인해 주세요."
            action={<LoginLink id={id} />}
          />
        ) : signedIn ? (
          <CenterState
            title="볼 수 없는 페이지예요"
            description="이 선거의 투표권자만 볼 수 있어요."
            action={<HomeLink />}
          />
        ) : (
          <CenterState
            title="로그인이 필요해요"
            description="로그인한 사용자에게만 공개된 페이지예요. 로그인하면 이 화면으로 돌아와요."
            action={<LoginLink id={id} />}
          />
        )}
      </VoterShell>
    );

  const t = access.turnout;
  const badge = statusBadge(t.status);
  const open = phaseOf(t.status) === 'open';
  const name = t.title ?? title;
  const refresh = refreshLabel(t.turnoutRefreshMin);
  // 좁힌 선거에서는 링크를 받은 사람이 못 볼 수 있다. 공유하기 전에 알 수 있게 단추 위에 적어 둔다.
  const restricted = shareNote(visibilityOf(t), t.turnoutVisibility, isOpenElectorate(t));

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: name ?? '투표율', url });
      else {
        await navigator.clipboard.writeText(url);
        toast(
          restricted ? '링크를 복사했어요. 볼 수 있는 사람이 정해져 있어요.' : '링크를 복사했어요',
        );
      }
    } catch {
      // 공유를 취소한 경우
    }
  };

  return (
    <VoterShell tone="grouped" as="main" className="pt-[max(env(safe-area-inset-top),64px)]">
      <div className="flex items-center justify-between gap-3">
        <Pill tone={badge.tone}>{badge.label}</Pill>
        <span className="text-ink-2 text-[13px] leading-[18px]">
          {refresh ? `${refresh}, ` : ''}
          {t.updatedAt ? `${formatTime(t.updatedAt)} 기준` : '마감 뒤에 공개'}
        </span>
      </div>
      <PageTitle className="mt-2.5">
        {name ? (
          <>
            {name}
            <br />
            투표율
          </>
        ) : (
          '투표율'
        )}
      </PageTitle>
      <PageLead className="mt-1.5">
        {formatDateTime(t.closesAt)} 마감{open ? `, ${formatRemaining(t.closesAt)}` : ''}
      </PageLead>
      {!!t.extensions && (
        <Notice tone="accent" className="mt-3">
          투표 기간이 연장됐어요. 위 시각이 새 마감이에요.
        </Notice>
      )}

      <Card className="mt-[18px] flex flex-col gap-3.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[15px] font-semibold">전체</span>
          <span className="text-[28px] font-bold tracking-[-0.5px]">
            {t.pct === null ? '—' : formatPct(t.pct)}
          </span>
        </div>
        {t.electorate !== undefined && t.voted !== undefined && (
          <span className="text-ink-2 text-[13px] leading-[18px]">
            {electorateWord(t)} {formatNumber(t.electorate)}명 중 {formatNumber(t.voted)}명 참여
            {t.invalid ? (
              <>
                <br />
                무효 처리 {formatNumber(t.invalid)}명을 뺀 유효 참여{' '}
                {formatNumber(t.valid ?? t.voted - t.invalid)}명으로 계산한 투표율이에요.
              </>
            ) : null}
          </span>
        )}
        {isOpenElectorate(t) && (
          <span className="text-ink-2 text-[13px] leading-[18px] break-words">
            명부 없이 로그인한 모든 사용자가 참여하는 투표예요. {LOGIN_GATE_NOTE}
            {t.electorateNote ? ` 전체 학생 수의 출처: ${t.electorateNote}` : ''}
          </span>
        )}
      </Card>

      <Card className="mt-3 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-bold">
            {t.quorumPct === null ? '진행 상황' : `개표 기준 (${formatPct(t.quorumPct)})`}
          </span>
          {t.quorumPct !== null && (
            <span className="text-ink-2 flex items-center gap-1.5 text-[13px] leading-[18px]">
              <span className="bg-track-quorum h-1.5 w-4 rounded-full" />
              기준 구간
            </span>
          )}
        </div>
        <QuorumMeter turnout={t} />
      </Card>

      {restricted && (
        <p className="text-ink-2 m-0 mt-3 px-1 text-[13px] leading-[18px] break-words">
          {restricted}
        </p>
      )}

      <BottomCta direction="row">
        <Button variant="surface" className="flex-1" onClick={share}>
          링크 공유
        </Button>
        {open && (
          <Link
            to="/elections/$id"
            params={{ id }}
            className={buttonClass({ className: 'flex-[1.4]' })}
          >
            투표하러 가기
          </Link>
        )}
      </BottomCta>
    </VoterShell>
  );
}

function LoginLink({ id }: { id: string }) {
  return (
    <Link
      to="/"
      search={{ next: `/elections/${id}/turnout` }}
      className={buttonClass({ size: 'sm', className: 'mt-3' })}
    >
      로그인하기
    </Link>
  );
}

function HomeLink() {
  return (
    <Link to="/" className={buttonClass({ size: 'sm', variant: 'secondary', className: 'mt-3' })}>
      홈으로
    </Link>
  );
}

export namespace TurnoutPage {
  export type Props = { id: string; signedIn: boolean };
}
