import { AiChat02Icon, MessageAdd01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';
import { SESSION_NAME_MAX, cleanSessionName } from '../../shared/session-name.ts';
import { api } from '../lib/api.ts';
import { refreshSessions, setSessionName, useSessionName } from '../lib/sessions.ts';
import { useAgent } from '../lib/agent.ts';
import { startNewSession, useCanvasLaunchBusy } from '../lib/private-canvas.ts';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';

/*
  The Agent heading (PRD - Named Sessions 4). Shows the session's name, or "Agent" before there is
  one. The name is the control: click, Enter or Space edits it in place; Enter or leaving saves,
  Escape cancels. Both headings read the same store, so they always agree. The look is the owner's.
*/
export function SessionHeading({ as: Tag = 'h2', boardId, explorationId, initialName, editable }: {
  as?: 'h1' | 'h2';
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
  const label = name ?? 'Agent';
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
  const size = Tag === 'h2' ? 'text-[15px]' : 'text-[14px]';
  return (
    <Tag className={cx('flex min-w-0 items-center gap-2 font-semibold', size)}>
      {Tag === 'h1' && <HugeiconsIcon icon={AiChat02Icon} aria-hidden size={16} className="shrink-0" />}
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
          className={cx('session-name-field h-7 min-w-0 flex-1 rounded-sm border border-line-strong bg-surface px-1.5 font-semibold', size)}
        />
      ) : explorationId && editable ? (
        <button
          ref={button}
          type="button"
          onClick={start}
          aria-label={`Rename session: ${label}`}
          title={label}
          data-testid="session-name"
          className={cx('session-name min-w-0 truncate rounded-sm px-1 py-0.5 -mx-1 text-start hover:bg-surface-2')}
        >
          {label}
        </button>
      ) : (
        <span className="min-w-0 truncate" title={label} data-testid="session-name">{label}</span>
      )}
      {error && <span role="alert" className="shrink-0 text-[12px] font-normal text-danger">{error}</span>}
    </Tag>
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
