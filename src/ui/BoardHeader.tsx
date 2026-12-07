import { ArrowDown01Icon, Link01Icon, Settings01Icon, UserAdd01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Popover } from '@base-ui/react/popover';
import { useEffect, useRef, useState } from 'react';
import type { Profile } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { board, refreshPresence } from '../lib/board.ts';
import { NOTE_COLORS, NOTE_COLOR_NAMES, USER_COLORS, noteColorOf, openAsAnotherPerson, useProfile } from '../lib/profile.ts';
import { boardLink } from '../lib/router.ts';
import { useStore } from '../store.ts';
import { Badge } from './Badge.tsx';
import { Button } from './Button.tsx';
import { Tooltip } from './Tooltip.tsx';
import { cx } from './cx.ts';

// ---------- Board title, named by the AI once the board has enough on it (WB-2, 6.1) ----------

export function BoardTitle({ boardId }: { boardId: string }) {
  const meta = useStore((s) => s.meta);
  const synced = useStore((s) => s.synced);
  const cards = useStore((s) => s.cards);
  const chips = useStore((s) => s.chips);
  const remember = useProfile((s) => s.remember);
  const [value, setValue] = useState(meta.title);
  const [focused, setFocused] = useState(false);
  const [asking, setAsking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Remote changes show up unless this person is typing in the field.
  useEffect(() => {
    if (!focused) setValue(meta.title);
  }, [meta.title, focused]);
  useEffect(() => {
    if (synced) remember(boardId, meta.title, meta.kind);
  }, [synced, boardId, meta.title, meta.kind, remember]);

  // "AI named this board" toast for everyone: when the title goes from empty to an AI title
  // while the board is open (not on first load), and away again when the title changes.
  const prevTitle = useRef<{ boardId: string; title: string } | null>(null);
  useEffect(() => {
    if (!synced) return;
    const before = prevTitle.current?.boardId === boardId ? prevTitle.current.title : null;
    prevTitle.current = { boardId, title: meta.title };
    if (before === null) return; // first sync of this board: an existing title is not news
    // A title that came with a placed meeting is announced by that toast, whose Undo takes it back too.
    const fromMeeting = useStore.getState().placedToast?.title === meta.title;
    if (!before && meta.title && meta.titleSource === 'ai' && !fromMeeting) useStore.setState({ titleToast: meta.title });
    else if (before !== meta.title) useStore.setState({ titleToast: undefined });
  }, [synced, boardId, meta.title, meta.titleSource]);

  // A failed call releases the claim and waits a minute; the next note or context item retries.
  const failedAt = useRef(0);
  const claiming = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const ask = async () => {
    setAsking(true);
    const started = Date.now();
    try {
      const { title } = await api.title(boardId);
      // The model often answers in under half a second; hold the shimmer for one full sweep
      // so it reads as "the AI is naming this", not a flicker.
      await new Promise((r) => setTimeout(r, Math.max(0, 1400 - (Date.now() - started))));
      // Set directly (user decision, 24 Nov): no Accept step. A title someone typed meanwhile wins.
      // It is an ordinary edit, so Ctrl+Z or retyping replaces it.
      const el = inputRef.current;
      const typing = el && (document.activeElement === el || el.value.trim());
      if (!useStore.getState().meta.title && !typing) board.setTitle(title, 'ai');
    } catch {
      // A background nicety: no error message. Release the claim so anyone can try again later.
      failedAt.current = Date.now();
      board.resetTitleClaim();
    } finally {
      setAsking(false);
    }
  };

  // Auto-title trigger: no title yet, nobody has claimed it, and enough on the board to name it
  // (3 notes with text, or 1 note plus 1 summarised context item). There is no manual button.
  const filled = cards.filter((c) => c.text.trim()).length;
  const readyChips = chips.filter((c) => c.status === 'ready').length;
  const enough = filled >= 3 || (filled >= 1 && readyChips >= 1);
  useEffect(() => {
    if (!synced || meta.title || meta.titleSource || meta.titleProposedBy || !enough) return;
    if (Date.now() - failedAt.current < 60_000 || claiming.current) return;
    // Not cancelled when notes change mid-claim: a won claim must always lead to a call,
    // or the claim would sit there and block the title for everyone.
    claiming.current = true;
    void board.claimTitle().then((won) => {
      claiming.current = false;
      if (!won) return;
      if (mounted.current) void ask();
      else board.resetTitleClaim(); // left the board mid-claim: hand the job back
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synced, meta.title, meta.titleSource, meta.titleProposedBy, enough, filled, readyChips]);

  const commit = () => {
    setFocused(false);
    if (value.trim() !== meta.title) board.setTitle(value, 'user');
  };

  // While the AI names an untitled board, the field shimmers (styles.css: .ai-naming).
  const naming = asking && !value;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className={cx('relative flex min-w-0 rounded-sm', naming && 'ai-naming')}>
      <input
        ref={inputRef}
        aria-label="Board title"
        value={value}
        placeholder={naming ? '' : 'Untitled board'}
        onFocus={() => setFocused(true)}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') inputRef.current?.blur();
          if (e.key === 'Escape') {
            setValue(meta.title);
            setTimeout(() => inputRef.current?.blur());
          }
        }}
        maxLength={80}
        size={Math.max(14, Math.min(40, (value || 'Untitled board').length + 2))}
        className={cx(
          'h-8 max-w-[360px] min-w-0 shrink truncate rounded-sm bg-transparent px-2 text-[15px] font-semibold placeholder:font-normal placeholder:text-ink-3 hover:bg-surface-2 focus-visible:bg-surface-2',
          meta.kind === 'example' && '[field-sizing:content]',
        )}
      />
        {naming && (
          <span aria-hidden className="ai-naming-text pointer-events-none absolute inset-y-0 left-2 flex items-center text-[15px] font-semibold whitespace-nowrap">
            Naming this board…
          </span>
        )}
      </span>
      <span role="status" className="sr-only">
        {naming ? 'The AI is naming this board.' : ''}
      </span>
      {meta.kind === 'example' && (
        <Tooltip label="This is a finished example.">
          <span
            tabIndex={0}
            role="img"
            aria-label="Finished example"
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-line text-[14px] leading-none font-bold text-black"
          >
            <span aria-hidden>!</span>
          </span>
        </Tooltip>
      )}
      {meta.kind === 'mid' && <Badge tone="draft">Mid-session example</Badge>}
    </div>
  );
}

// ---------- People on the board (MP-2) ----------

type Participant = Pick<Profile, 'userId' | 'name' | 'color'>;

export function ParticipantMenu({ onBoard }: { onBoard: boolean }) {
  const peers = useStore((s) => s.peers);
  const profile = useProfile((s) => s.profile)!;
  // One avatar per person even if they have two tabs open.
  const participants: Participant[] = [profile];
  const seen = new Set([profile.userId]);
  for (const peer of onBoard ? peers : []) {
    if (seen.has(peer.userId)) continue;
    seen.add(peer.userId);
    participants.push(peer);
  }
  const visible = participants.slice(0, 7);
  const remaining = participants.length - visible.length;

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={onBoard ? 'People on this board' : 'Your profile'}
        className="group pressable flex h-8 shrink-0 items-center gap-1 rounded-[8px] pr-1.5 pl-1 text-ink-2 hover:not-active:bg-surface-2 hover:not-active:text-ink hover:not-active:shadow-(--key)"
      >
        <span aria-hidden className="isolate flex items-center -space-x-3.5">
          {visible.map((person, index) => (
            <span key={person.userId} className="relative rounded-full ring-1 ring-surface" style={{ zIndex: visible.length - index }}>
              <ParticipantAvatar person={person} />
            </span>
          ))}
        </span>
        {remaining > 0 && <span aria-hidden className="text-[12px] font-semibold">+{remaining}</span>}
        <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden className="size-3.5 transition-transform duration-150 group-data-[popup-open]:rotate-180 motion-reduce:transition-none" strokeWidth={2} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-50" side="bottom" align="end" sideOffset={8} collisionPadding={12}>
          <Popover.Popup className="popup w-[min(240px,calc(100vw-24px))] max-h-(--available-height) overflow-y-auto rounded-[14px] border border-line bg-surface p-3 text-ink shadow-raised outline-none">
            <Popover.Title className="sr-only">{onBoard ? 'People on this board' : 'Your profile'}</Popover.Title>
            <ul className="flex flex-col gap-2">
              {participants.map((person) => (
                <li key={person.userId} className="flex items-center gap-2">
                  <ParticipantAvatar person={person} />
                  <span className="min-w-0 flex-1 wrap-anywhere text-[13px] font-semibold">
                    {person.name}{person.userId === profile.userId && ' (You)'}
                  </span>
                  {person.userId === profile.userId && <ProfileSettings />}
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ParticipantAvatar({ person }: { person: Participant }) {
  const initial = [...person.name.trim()][0]?.toUpperCase();
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] leading-none font-medium text-white"
      style={{ backgroundColor: person.color }}
    >
      {initial}
    </span>
  );
}

// ---------- Share link (MP-8) ----------

export function ShareLink({ boardId }: { boardId: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const reset = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reset.current), []);
  return (
    <>
      <Button
        size="sm"
        variant="primary"
        onClick={async () => {
          window.clearTimeout(reset.current);
          try {
            await navigator.clipboard.writeText(boardLink(boardId));
            setStatus('copied');
          } catch {
            setStatus('failed');
          }
          reset.current = window.setTimeout(() => setStatus('idle'), 1600);
        }}
      >
        <HugeiconsIcon icon={Link01Icon} aria-hidden size={15} strokeWidth={1.75} />
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Couldn’t copy' : 'Copy link'}
      </Button>
      <span className="sr-only" aria-live="polite">
        {status === 'copied' ? 'Board link copied' : status === 'failed' ? 'Could not copy the board link.' : ''}
      </span>
    </>
  );
}

// ---------- Connection state (MP-4) ----------

export function ConnectionState() {
  const status = useStore((s) => s.status);
  if (status === 'connected') return null;
  return (
    <span role="status" className={cx('flex items-center gap-1.5 text-[13px]', status === 'refused' ? 'text-danger' : 'text-warning')}>
      <span aria-hidden className={cx('size-2 rounded-full', status === 'refused' ? 'bg-danger' : 'animate-pulse bg-warning')} />
      {status === 'refused' ? 'Could not join this board' : status === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
    </span>
  );
}

// ---------- Profile menu (Build PRD 4) ----------

function ProfileSettings() {
  const profile = useProfile((s) => s.profile)!;
  const patch = useProfile((s) => s.patch);
  const [name, setName] = useState(profile.name);
  const [error, setError] = useState('');

  const save = async (p: { name?: string; color?: string }) => {
    setError('');
    try {
      const u = await api.updateProfile(p);
      patch({ name: u.name, color: u.color });
      refreshPresence();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  };

  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <button type="button" aria-label="Profile settings" className="pressable key-quiet flex size-7 shrink-0 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink data-[popup-open]:bg-surface-2" />
        }
      >
        <HugeiconsIcon icon={Settings01Icon} aria-hidden size={15} strokeWidth={1.75} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-60" sideOffset={8} align="end">
          <Popover.Popup className="popup z-50 flex w-[300px] flex-col gap-4 rounded-[14px] border border-line bg-surface p-4 shadow-raised outline-none">
            <Popover.Title className="text-[14px] font-semibold">Your profile</Popover.Title>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-ink-2">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => name.trim() && name.trim() !== profile.name && void save({ name })}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                maxLength={40}
                className="h-9 rounded-md border border-line-strong px-2.5 text-[14px] focus-visible:border-ink-3"
              />
            </label>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[12px] font-semibold text-ink-2">Colour</legend>
              <div className="flex flex-wrap gap-2">
                {USER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={profile.color === c}
                    onClick={() => void save({ color: c })}
                    className={cx('pressable key-tint size-7 rounded-full', profile.color === c && 'outline-2 outline-offset-2 outline-ink')}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </fieldset>
            <NoteColorChoice />
            {error && <p className="text-[12px] text-danger">{error}</p>}
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <Button size="sm" onClick={openAsAnotherPerson}>
                <HugeiconsIcon icon={UserAdd01Icon} aria-hidden className="size-4" strokeWidth={1.75} />
                Switch profile
              </Button>
              <p className="text-[12px] leading-relaxed text-ink-3">Opens a new tab with its own profile, to try the board with two people on one computer.</p>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Choose the paper for new notes. Existing notes keep their own colour. */
function NoteColorChoice() {
  const current = useProfile(noteColorOf);
  const setNoteColor = useProfile((s) => s.setNoteColor);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[12px] font-semibold text-ink-2">Note colour</legend>
      <div className="flex flex-wrap gap-2">
        {NOTE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${NOTE_COLOR_NAMES[c]} notes`}
            aria-pressed={current === c}
            onClick={() => setNoteColor(c)}
            className={cx('swatch pressable key-tint size-7 rounded-full border border-ink/15', current === c && 'outline-2 outline-offset-2 outline-ink')}
            data-color={c}
          />
        ))}
      </div>
      <p className="text-[12px] leading-relaxed text-ink-3">
        New notes you add use this colour.
      </p>
    </fieldset>
  );
}
