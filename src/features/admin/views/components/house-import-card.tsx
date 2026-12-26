import { Button, Card, Notice, Pill, SectionTitle, Skeleton } from '@/common/components';
import {
  type HouseImport,
  type HouseImportState,
  houseImportLines,
  houseStopMessage,
  unknownHouseNotice,
} from '@/features/admin/viewmodels';

/**
 * 하우스 사이트에서 현재 거주자 명단을 가져오는 카드.
 * 무엇을 받는지 알리고, 새 창에서 허용을 받은 뒤, 받아 온 명단을 저장하기 전에 확인하게 한다.
 */
export function HouseImportCard({
  state,
  previewing,
  saving,
  previewed,
  nextVersion,
  error,
  onStart,
  onPreview,
  onSave,
  onCancel,
}: HouseImportCard.Props) {
  const busy = previewing || saving;
  const retry = state.step === 'stopped' || state.step === 'error';
  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <SectionTitle>하우스 사이트에서 가져오기</SectionTitle>

      {(state.step === 'idle' || retry) && (
        <>
          <ul className="text-ink-soft m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-[21px]">
            <li>
              하우스 사이트에 올라와 있는 현재 거주자의 학번, 이름, 하우스를 받아 와요. 호실은 받지
              않아요.
            </li>
            <li>
              하우스 사이트 관리자 계정이 필요해요. 새 창에서 로그인하고 허용을 누르면 명단을 한 번
              받아 올 수 있어요.
            </li>
            <li>
              허용하면 받는 확인 값은 이 브라우저에만 있고 전자투표시스템 서버로는 보내지 않아요.
              받아 온 명단은 미리 보기로 확인한 뒤에 저장해요.
            </li>
          </ul>
          {state.step === 'stopped' && (
            <Notice tone="warning">{houseStopMessage(state.reason)}</Notice>
          )}
          {state.step === 'error' && <Notice tone="negative">{state.message}</Notice>}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" onClick={onStart}>
              {retry ? '하우스 사이트 다시 열기' : '하우스 사이트 열기'}
            </Button>
            <Button size="sm" variant="secondary" onClick={onCancel}>
              닫기
            </Button>
          </div>
        </>
      )}

      {state.step === 'waiting' && (
        <>
          <Notice tone="accent">
            새 창에서 하우스 사이트에 로그인하고 허용을 눌러 주세요. 허용하면 이 화면에서 바로
            이어져요.
          </Notice>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" variant="secondary" onClick={onCancel}>
              취소
            </Button>
            <span className="text-ink-2 text-[13px]">허용을 기다리고 있어요.</span>
          </div>
        </>
      )}

      {state.step === 'fetching' && (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="text-ink-2 text-sm">명단을 받아 오는 중이에요.</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {state.step === 'ready' && (
        <>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14px] leading-[21px]">
            {houseImportLines(state.data).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {state.data.unknownHouse.length > 0 && (
            <>
              <Notice tone="warning">{unknownHouseNotice(state.data)}</Notice>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {state.data.unknownHouse.map((r) => (
                  <li key={r.studentId} className="flex items-start gap-2.5 text-sm leading-5">
                    <Pill tone="negative">하우스를 알 수 없음</Pill>
                    <span className="min-w-0 pt-[3px] break-all">
                      {r.studentId} {r.name}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {state.data.rows.length === 0 ? (
            <>
              <Notice tone="warning">명단에 넣을 수 있는 거주자가 없어요.</Notice>
              <Button size="sm" variant="secondary" className="self-start" onClick={onCancel}>
                닫기
              </Button>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              {!previewed ? (
                <Button size="sm" disabled={busy} onClick={() => onPreview(state.data)}>
                  {previewing ? '확인하는 중' : '미리 보기'}
                </Button>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => onSave(state.data)}>
                  {saving ? '저장하는 중' : `v${nextVersion}로 저장`}
                </Button>
              )}
              <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
                취소
              </Button>
              {previewed && <span className="text-ink-2 text-[13px]">아직 저장하지 않았어요.</span>}
            </div>
          )}
          {error && <Notice tone="negative">{error}</Notice>}
        </>
      )}
    </Card>
  );
}

export namespace HouseImportCard {
  export type Props = {
    state: HouseImportState;
    /** 미리 보기(저장하지 않는 확인)를 보내는 중 */
    previewing: boolean;
    saving: boolean;
    /** 미리 보기 결과가 와 있다 */
    previewed: boolean;
    nextVersion: number;
    /** 미리 보기나 저장이 실패했을 때의 안내 */
    error: string | null;
    /** 허용 창을 연다. 누르는 순간에 불린다 */
    onStart: () => void;
    onPreview: (data: HouseImport) => void;
    onSave: (data: HouseImport) => void;
    onCancel: () => void;
  };
}
