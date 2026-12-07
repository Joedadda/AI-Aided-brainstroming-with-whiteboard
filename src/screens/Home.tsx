import { Delete02Icon, Folder01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import type { BoardKind } from '../../shared/types.ts';
import { ApiError, api } from '../lib/api.ts';
import { useProfile } from '../lib/profile.ts';
import { go } from '../lib/router.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { Popover } from '@base-ui/react/popover';
import { forgetBoardView } from '../lib/board-view.ts';

/** Start screen: create a blank board or open a fresh copy of a Split Buddy example. */
export function Home() {
  const recent = useProfile((s) => s.recent);
  const profile = useProfile((s) => s.profile);
  // Which listed boards this person made. Only those can be deleted for everyone.
  const [owned, setOwned] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<BoardKind | null>(null);
  const [error, setError] = useState('');
  // Design review, 5 Dec: two choices up front. The other demo boards stay one click away.
  const [more, setMore] = useState(false);

  // Drop boards that no longer exist (for example the old demo boards), so the list never leads nowhere.
  useEffect(() => {
    const { recent: list, forget } = useProfile.getState();
    for (const r of list) {
      api.getBoard(r.id).then((b) => setOwned((o) => ({ ...o, [r.id]: b.isOwner }))).catch((e) => {
        if (e instanceof ApiError && e.status === 404) forget(r.id);
      });
    }
  }, []);

  const create = async (kind: BoardKind) => {
    setBusy(kind);
    setError('');
    try {
      const { boardId } = await api.createBoard(kind);
      go({ name: 'board', boardId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the board.');
      setBusy(null);
    }
  };

  return (
    <div className="screen-enter mx-auto flex w-full max-w-[720px] flex-col gap-10 px-8 py-16">
      <div className="flex flex-col gap-3">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Hello, {profile?.name}</h1>
        <p className="max-w-[560px] text-[15px] leading-relaxed text-ink-2">
          Frame a problem on a shared board, take notes into a private session to think them through with the AI, and bring back a report with reasons.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={() => void create('blank')} disabled={busy !== null}>
          {busy === 'blank' ? 'Creating…' : 'Start a new board'}
        </Button>
        <Button onClick={() => void create('example')} disabled={busy !== null}>
          {busy === 'example' ? 'Creating…' : 'See a finished example'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="-mt-6 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="-mt-6 flex flex-col items-start gap-3">
        <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="cursor-pointer text-[13px] text-ink-2 underline-offset-2 hover:text-ink hover:underline">
          {more ? 'Fewer demo boards' : 'More demo boards'}
        </button>
        {more && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-3">
              <Button size="sm" onClick={() => void create('case')} disabled={busy !== null}>
                {busy === 'case' ? 'Creating…' : 'Start a sample case'}
              </Button>
              <Button size="sm" onClick={() => void create('mid')} disabled={busy !== null}>
                {busy === 'mid' ? 'Creating…' : 'Start mid-session'}
              </Button>
            </div>
            <p className="max-w-[560px] text-[13px] leading-relaxed text-ink-3">The Split Buddy case at the start, or with the team's ideas already on the board. Each click makes a fresh copy.</p>
          </div>
        )}
      </div>

      {recent.length > 0 && (
        <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
          <h2 id="recent-heading" className="card-title flex items-center gap-2 text-[13px] font-semibold">
            <HugeiconsIcon icon={Folder01Icon} aria-hidden size={16} />
            Boards you opened
          </h2>
          <ul className="card-shell flex flex-col divide-y divide-line overflow-hidden">
            {recent.map((r) => (
              <li key={r.id} className="flex items-stretch hover:bg-surface-2">
                <a
                  href={`/b/${r.id}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    go({ name: 'board', boardId: r.id });
                  }}
                  className="flex min-w-0 flex-1 items-center justify-between gap-4 py-3 ps-4 pe-3 text-[14px]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{r.title || 'Untitled board'}</span>
                    {r.kind === 'example' && <Badge tone="draft">Finished example</Badge>}
                    {r.kind === 'mid' && <Badge tone="draft">Mid-session example</Badge>}
                    {r.kind === 'case' && <Badge>Fresh case</Badge>}
                  </span>
                  <span className="shrink-0 text-[12px] whitespace-nowrap text-ink-3">{new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                </a>
                <DeleteBoard id={r.id} title={r.title || 'Untitled board'} isOwner={owned[r.id] === true} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
  The red bin on a row, with a confirmation menu. The person who made the board deletes it for
  everyone. Anyone else only drops it from their own list, and the menu says so.
*/
function DeleteBoard({ id, title, isOwner }: { id: string; title: string; isOwner: boolean }) {
  const forget = useProfile((s) => s.forget);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      if (isOwner) {
        try {
          await api.deleteBoard(id);
        } catch (e) {
          // Already gone on the server: the list entry is all that is left to clear.
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        }
      }
      forget(id);
      forgetBoardView(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the board.');
      setBusy(false);
    }
  };

  return (
    <Popover.Root onOpenChange={(open) => open && setError('')}>
      <Popover.Trigger
        render={
          <button
            type="button"
            aria-label={`${isOwner ? 'Delete' : 'Remove'} ${title}`}
            className="pressable flex w-11 shrink-0 cursor-pointer items-center justify-center text-ink-3 hover:bg-danger-bg hover:text-danger active:bg-danger-bg active:text-[color-mix(in_oklab,var(--color-danger)_65%,white)] data-[popup-open]:bg-danger-bg data-[popup-open]:text-[color-mix(in_oklab,var(--color-danger)_65%,white)]"
          />
        }
      >
        <HugeiconsIcon icon={Delete02Icon} aria-hidden size={16} strokeWidth={1.75} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end">
          <Popover.Popup className="popup z-50 flex w-[280px] flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-raised outline-none">
            <Popover.Title className="text-[14px] font-semibold">{isOwner ? 'Delete this board?' : 'Remove from your list?'}</Popover.Title>
            <Popover.Description className="text-[13px] leading-relaxed text-ink-2">
              {isOwner
                ? `"${title}" will be deleted for everyone, with its notes, reports and private sessions. This cannot be undone.`
                : 'You did not make this board, so it stays for the people on it. You can open it again from its link.'}
            </Popover.Description>
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <Popover.Close render={<Button size="sm" disabled={busy} />}>Cancel</Popover.Close>
              <button
                type="button"
                onClick={() => void confirm()}
                disabled={busy}
                className="pressable inline-flex h-8 cursor-pointer items-center rounded-sm bg-danger px-3 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? 'Deleting…' : isOwner ? 'Delete board' : 'Remove'}
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
