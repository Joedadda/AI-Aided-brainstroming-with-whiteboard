import { AiChat02Icon, ArrowDown01Icon, MessageAdd01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Menu } from '@base-ui/react/menu';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { SESSION_NAME_MAX, cleanSessionName } from '../../shared/session-name.ts';
import type { PrivateSession } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { refreshSessions, setSessionName, usePrivateSessions, useSessionName } from '../lib/sessions.ts';
import { useAgent } from '../lib/agent.ts';
import { startNewSession, useCanvasLaunchBusy } from '../lib/private-canvas.ts';
import { go } from '../lib/router.ts';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';

/*
  The Agent heading (PRD - Named Sessions 4). Shows the session's name, or "Agent" before there is
  one. The name is the control: click, Enter or Space edits it in place; Enter or leaving saves,
  Escape cancels. Both headings read the same store, so they always agree. The look is the owner's.
*/
export function SessionHeading({ as: Tag = 'h2', boardId, explorationId, initialName, editable, variant = 'bar' }: {
  as?: 'h1' | 'h2';
  /** 'title' is the large session title at the top of the expanded chat (user, 10 Dec). */
  variant?: 'bar' | 'title';
  boardId: string;
  explorationId: string | null;
  /** The name the loaded session came with, used until the store has one. */
  initialName?: string | null;
  editable: boolean;
}) {
  const stored = useSessionName(explorationId);
  useEffect(() => {
    if (explorationId && stored === undefined && initialName !== undefined) setSessionName(explorationId, initialName);
  }, [explorationId, stored, initialName]);
  const name = (stored === undefined ? initialName : stored) || null;
  const big = variant === 'title';
  const label = name ?? (big ? 'Untitled session' : 'Agent');
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!editing) return;
    field.current?.focus();
    field.current?.select();
  }, [editing]);
  useEffect(() => setEditing(false), [explorationId]);

  const start = () => {
    cancelled.current = false;
    setValue(name ?? '');
    setError('');
    setEditing(true);
  };
  const finish = async () => {
    if (!explorationId || cancelled.current) return;
    cancelled.current = true;
    setEditing(false);
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
    const next = cleanSessionName(value);
    if (next === (name ?? '')) return;
    const before = name;
    setSessionName(explorationId, next || null);
    try {
      const saved = await api.renameSession(explorationId, next);
      setSessionName(explorationId, saved.name);
      void refreshSessions(boardId);
    } catch (e) {
      setSessionName(explorationId, before);
      setError(e instanceof Error ? e.message : 'Could not rename the session.');
    }
  };

  // As the sidebar panel title (h2) it is one step up the scale, like the other panel titles (user, 7 Dec).
  // The private session page header (h1) keeps 14px.
  const size = big ? 'text-[22px] leading-[1.25] tracking-[-0.01em]' : Tag === 'h2' ? 'text-[15px]' : 'text-[14px]';
  const heading = (
    <Tag className={cx('flex min-w-0 items-center gap-2 font-semibold', size)}>
      {Tag === 'h1' && !big && <HugeiconsIcon icon={AiChat02Icon} aria-hidden size={16} className="shrink-0" />}
      {editing ? (
        <input
          ref={field}
          aria-label="Session name"
          value={value}
          maxLength={SESSION_NAME_MAX}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void finish()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void finish();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              cancelled.current = true;
              setEditing(false);
              requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
            }
          }}
          className={cx('session-name-field min-w-0', big ? 'h-9 px-2 -mx-2' : 'h-7 px-1.5', ' flex-1 rounded-sm border border-line-strong bg-surface font-semibold', size)}
        />
      ) : explorationId && editable ? (
        <button
          ref={button}
          type="button"
          onClick={start}
          aria-label={`Rename session: ${label}`}
          title={label}
          data-testid="session-name"
          className={cx('session-name min-w-0 truncate rounded-sm text-start hover:bg-surface-2', big ? 'px-2 py-0.5 -mx-2' : 'px-1 py-0.5 -mx-1', big && !name && 'text-ink-3')}
        >
          {/* Keyed so a name that arrives after the first reply fades in rather than snapping. */}
          <span key={label} className={big ? 'session-title-in' : undefined}>{label}</span>
        </button>
      ) : (
        <span className="min-w-0 truncate" title={label} data-testid="session-name">{label}</span>
      )}
      {error && <span role="alert" className="shrink-0 text-[12px] font-normal text-danger">{error}</span>}
    </Tag>
  );
  if (!big) return heading;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {heading}
      {!name && !editing && <p className="text-[13px] text-ink-3">The AI names it after its first reply. Click the title to name it yourself.</p>}
    </div>
  );
}

/**
  New session (PRD - Named Sessions 3), in both Agent headers. `onShown` puts the chat on the session
  it lands on (new, or the current one when that is still empty). Disabled while the Agent works.
*/
export function NewSessionButton({ boardId, currentId, busy = false, onShown, className }: {
  boardId: string;
  currentId: string | null;
  busy?: boolean;
  onShown: (explorationId: string) => void;
  className: string;
}) {
  const launching = useCanvasLaunchBusy();
  const disabled = busy || launching;
  return (
    <Tooltip label={disabled ? 'Wait for the Agent to finish, then start a new session' : 'New session'}>
      <button
        type="button"
        aria-label="New session"
        aria-disabled={disabled}
        data-testid="new-session"
        onClick={async () => {
          if (disabled) return;
          const id = await startNewSession(boardId, currentId);
          if (!id) return;
          onShown(id);
          useAgent.setState((s) => ({ focusTick: s.focusTick + 1 }));
        }}
        className={cx(className, disabled && 'cursor-not-allowed opacity-50')}
      >
        <HugeiconsIcon icon={MessageAdd01Icon} aria-hidden size={18} strokeWidth={1.6} />
      </button>
    </Tooltip>
  );
}

export function SessionHistoryMenu({ boardId, currentId, busy, anchor }: {
  boardId: string;
  currentId: string | null;
  busy: boolean;
  anchor: RefObject<HTMLDivElement | null>;
}) {
  const sessions = usePrivateSessions(boardId);
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<PrivateSession[] | null>(null);
  const [error, setError] = useState(false);
  // Keep the existing items mounted while refreshing so keyboard focus has somewhere to land.
  const entries = history?.length ? history : sessions;

  useEffect(() => {
    if (!open) return;
    let live = true;
    void api.sessions(boardId, true).then(({ sessions }) => {
      if (live) setHistory(sessions);
    }).catch(() => {
      if (live) setError(true);
    });
    return () => { live = false; };
  }, [boardId, open]);

  const itemClass = 'flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 outline-none data-[highlighted]:bg-surface-2';
  return (
    <Menu.Root
      modal={false}
      open={open}
      onOpenChange={(next) => {
        if (next) setError(false);
        setOpen(next);
      }}
    >
      <Menu.Trigger
        aria-label="Switch session"
        title="Switch session"
        disabled={busy}
        className="group pressable key-quiet flex size-7 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink data-[popup-open]:bg-surface-2 disabled:opacity-50"
      >
        <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden size={15} strokeWidth={1.75} className="transition-transform duration-150 group-data-[popup-open]:rotate-180 motion-reduce:transition-none" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} align="start" sideOffset={4} className="z-50">
          <Menu.Popup aria-label="Your sessions" aria-busy={!entries.length && !history && !error}
            className="menu-pop max-h-[min(320px,var(--available-height))] w-[min(288px,var(--available-width))] overflow-y-auto overscroll-contain rounded-[11px] border border-line bg-surface p-1 text-[13px] shadow-raised outline-none"
          >
            {entries.length ? (
              <Menu.RadioGroup value={currentId ?? ''} onValueChange={(id: string) => useAgent.setState({ activeCanvasId: id })}>
                {entries.map((session) => {
                  const time = new Date(session.lastUsedAt);
                  const detail = session.status === 'closed' ? 'Closed' : session.kind === 'decide' ? 'Decision' : '';
                  const label = (
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium" title={session.title}>{session.title}</span>
                      <span className="text-[12px] text-ink-3">
                        {detail && `${detail} · `}
                        <time dateTime={time.toISOString()}>{time.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      </span>
                    </span>
                  );
                  return detail ? (
                    <Menu.Item key={session.id} label={session.title} disabled={busy} className={itemClass}
                      onClick={() => go({ name: 'canvas', boardId, explorationId: session.id })}
                    >
                      {label}
                    </Menu.Item>
                  ) : (
                    <Menu.RadioItem key={session.id} value={session.id} label={session.title} disabled={busy} closeOnClick className={itemClass}>
                      {label}
                      <Menu.RadioItemIndicator className="shrink-0">
                        <HugeiconsIcon icon={Tick02Icon} aria-hidden size={14} strokeWidth={2} />
                      </Menu.RadioItemIndicator>
                    </Menu.RadioItem>
                  );
                })}
              </Menu.RadioGroup>
            ) : (
              <p role="status" className="px-2.5 py-2 text-ink-3">
                {error ? 'Could not load sessions. Reopen the menu to retry.' : history ? 'No sessions yet.' : 'Loading sessions…'}
              </p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
