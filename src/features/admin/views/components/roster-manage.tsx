import { type FormEvent, useState } from 'react';

import { Link } from '@tanstack/react-router';

import { Button, Card, ConfirmDialog, Notice, SectionTitle, TextField } from '@/common/components';
import { errorMessage } from '@/common/lib';
import {
  GROUP_NAME_MAX,
  type Group,
  type GroupDeleteResult,
  blockingElections,
  blockingReason,
  cleanGroupName,
  deleteConfirmed,
  deleteSummary,
  groupNameError,
  useDeleteGroup,
  useRenameGroup,
} from '@/features/admin/viewmodels';

/**
 * 고른 명단의 이름 바꾸기와 삭제.
 * 삭제는 먼저 서버에 지울 수 있는지 묻고, 지울 수 있으면 명단 이름을 그대로 적어야 지워진다.
 * 이 명단을 쓰는 선거가 있으면 지우지 못하고, 어떤 선거 때문인지 보여 준다.
 */
export function RosterManage({ org, group, groups, onDeleted }: RosterManage.Props) {
  const rename = useRenameGroup(org);
  const del = useDeleteGroup(org);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');

  const others = groups.filter((g) => g.id !== group.id).map((g) => g.name);
  const invalid = groupNameError(name, others);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (invalid || rename.isPending) return;
    if (cleanGroupName(name) === group.name) return setEditing(false);
    rename.mutate({ id: group.id, name }, { onSuccess: () => setEditing(false) });
  };

  const deleteError = del.remove.error ?? del.check.error;
  const blocking = blockingElections(deleteError);
  const check = del.check.data;
  const closeDialog = () => {
    setConfirming(false);
    setTyped('');
  };

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-3.5">
      <SectionTitle>명단 관리</SectionTitle>
      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-ink-2 text-[13px] font-semibold">명단 이름</span>
            <TextField
              autoFocus
              maxLength={GROUP_NAME_MAX}
              aria-label={`${group.name} 새 이름`}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {invalid && <span className="text-negative text-[13px] font-semibold">{invalid}</span>}
          <span className="text-ink-2 text-[13px] leading-[18px]">
            초안 선거에는 새 이름이 보여요. 확정한 선거의 명부와 기록은 바뀌지 않아요.
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setEditing(false);
                setName(group.name);
                rename.reset();
              }}
            >
              취소
            </Button>
            <Button type="submit" size="sm" disabled={rename.isPending || !!invalid}>
              {rename.isPending ? '바꾸는 중이에요' : '이름 저장'}
            </Button>
          </div>
          {rename.isError && <Notice tone="negative">{errorMessage(rename.error)}</Notice>}
        </form>
      ) : (
        <>
          <span className="text-[15px] leading-[22px] font-semibold break-words">{group.name}</span>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              aria-label={`${group.name} 이름 바꾸기`}
              onClick={() => {
                setName(group.name);
                setEditing(true);
              }}
            >
              이름 바꾸기
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="text-negative"
              aria-label={`${group.name} 삭제`}
              disabled={del.check.isPending || del.remove.isPending}
              onClick={() => {
                del.reset();
                setTyped('');
                del.check.mutate(group.id, { onSuccess: () => setConfirming(true) });
              }}
            >
              {del.check.isPending ? '확인하는 중이에요' : '삭제'}
            </Button>
          </div>
        </>
      )}

      {blocking ? (
        <Notice tone="negative">
          <span className="block">이 명단을 쓰는 선거가 있어서 지울 수 없어요.</span>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {blocking.map((e) => (
              <li key={e.id} className="flex flex-col">
                <Link
                  to="/admin/elections/$id"
                  params={{ id: e.id }}
                  className="text-negative font-bold break-words underline"
                >
                  {e.title}
                </Link>
                <span className="text-[13px] leading-[18px] font-medium">{blockingReason(e)}</span>
              </li>
            ))}
          </ul>
        </Notice>
      ) : (
        deleteError && <Notice tone="negative">{errorMessage(deleteError)}</Notice>
      )}

      <ConfirmDialog
        open={confirming && !!check}
        tone="danger"
        title={`'${group.name}' 명단을 삭제할까요?`}
        description={(check ? deleteSummary(check) : []).map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
        confirmLabel={del.remove.isPending ? '삭제하는 중이에요' : '삭제'}
        confirmDisabled={!deleteConfirmed(typed, group.name) || del.remove.isPending}
        onCancel={closeDialog}
        onConfirm={() =>
          del.remove.mutate(group.id, {
            onSuccess: (result) => {
              closeDialog();
              onDeleted(result);
            },
            onError: closeDialog,
          })
        }
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
            확인을 위해 명단 이름을 그대로 적어 주세요.
          </span>
          <TextField
            aria-label="삭제할 명단 이름"
            placeholder={group.name}
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
      </ConfirmDialog>
    </Card>
  );
}

export namespace RosterManage {
  export type Props = {
    org: string | undefined;
    group: Group;
    /** 같은 단체의 명단 전부 (이름이 겹치는지 미리 본다) */
    groups: Group[];
    onDeleted: (result: GroupDeleteResult) => void;
  };
}
