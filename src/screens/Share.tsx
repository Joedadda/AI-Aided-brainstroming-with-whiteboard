import { Dialog } from '@base-ui/react/dialog';
import { ArrowDown01Icon, ArrowUp02Icon, ArrowUpRight01Icon, CheckmarkCircle02Icon, Copy01Icon, Share08Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { create } from 'zustand';
import { SHARE_LIMITS, changedLine, decisionToShare, reportToShare, sameBody, type ShareBody, type ShareChatTurn, type ShareKind, type SharedVersion } from '../../shared/share-schema.ts';
import { api } from '../lib/api.ts';
import { useProfile } from '../lib/profile.ts';
import { shareLink } from '../lib/router.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';

/*
  Sharing a report or a decision (user, 10 Dec).
  - Share opens a full-screen sheet: the version that will be shared on the left, and a fresh chat with the
    AI on the right. The AI is given the whole report or decision and the notes behind it. Changes land in
    the version at once, with Undo.
  - Share saves that version with its own link (/s/<id>). The link shows only that version, not the board.
  - Every shared version stays listed under the report or decision ("Shared versions"), newest first.
*/

const KIND_LABEL: Record<ShareKind, string> = { report: 'report', decision: 'decision' };

// ---------- Shared versions, per report or decision ----------

const keyOf = (kind: ShareKind, itemId: string) => `${kind}:${itemId}`;

const useShares = create<{ byItem: Record<string, SharedVersion[] | 'error' | undefined> }>(() => ({ byItem: {} }));

async function loadShares(boardId: string, kind: ShareKind, itemId: string) {
  try {
    const { shares } = await api.shares(boardId, kind, itemId);
    useShares.setState((s) => ({ byItem: { ...s.byItem, [keyOf(kind, itemId)]: shares } }));
  } catch {
    useShares.setState((s) => ({ byItem: { ...s.byItem, [keyOf(kind, itemId)]: 'error' } }));
  }
}

function addShare(share: SharedVersion) {
  useShares.setState((s) => {
    const k = keyOf(share.kind, share.itemId);
    const list = s.byItem[k];
    return { byItem: { ...s.byItem, [k]: [share, ...(Array.isArray(list) ? list : [])] } };
  });
}

function useItemShares(boardId: string, kind: ShareKind, itemId: string) {
  const list = useShares((s) => s.byItem[keyOf(kind, itemId)]);
  useEffect(() => {
    void loadShares(boardId, kind, itemId);
  }, [boardId, kind, itemId]);
  return list;
}

/** The report or decision as it is on the board, in the shareable shape. */
function useOriginal(kind: ShareKind, itemId: string): ShareBody | null {
  const report = useStore((s) => (kind === 'report' ? s.reports.find((r) => r.id === itemId) : undefined));
  const decision = useStore((s) => (kind === 'decision' ? s.decisions.find((d) => d.id === itemId) : undefined));
  const reports = useStore((s) => s.reports);
  if (report) return reportToShare(report.body);
  if (decision) return decisionToShare(decision, decision.reportIds.map((id) => reports.find((r) => r.id === id)?.body.title).filter((t): t is string => Boolean(t)));
  return null;
}

const sharedAt = (at: number) =>
  new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- The version, as it reads ----------

export function ShareBodyView({ body, level = 'h2', compact = false }: { body: ShareBody; level?: 'h1' | 'h2' | 'h3'; compact?: boolean }) {
  const H = level;
  const Sub = level === 'h1' ? 'h2' : level === 'h2' ? 'h3' : 'h4';
  return (
    <div className={cx('flex flex-col', compact ? 'gap-4' : 'gap-6')}>
      <div className="flex flex-col gap-2">
        <H className={cx('font-semibold text-balance text-ink [overflow-wrap:anywhere]', level === 'h1' ? 'text-[28px] leading-tight' : compact ? 'text-[16px] leading-snug' : 'text-[22px] leading-tight')}>
          {body.title}
        </H>
        {body.summary && <p className={cx('leading-relaxed text-pretty text-ink-2', compact ? 'text-[13px]' : 'text-[15px]')}>{body.summary}</p>}
      </div>
      {body.sections.map((s, i) => (
        <section key={`${s.heading}-${i}`} className="flex flex-col gap-2">
          <Sub className={cx('font-semibold text-ink', compact ? 'text-[13px]' : 'text-[14px]')}>{s.heading}</Sub>
          <ul className="flex flex-col gap-1.5">
            {s.items.map((item, j) => (
              <li key={j} className={cx('flex gap-2 leading-relaxed text-ink-2 [overflow-wrap:anywhere]', compact ? 'text-[13px]' : 'text-[14px]')}>
                <span aria-hidden className="shrink-0 text-ink-3">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------- Copy a link ----------

function CopyLink({ shareId, label = 'Copy link', variant = 'secondary' }: { shareId: string; label?: string; variant?: 'primary' | 'secondary' | 'ghost' }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const reset = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reset.current), []);
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        onClick={async () => {
          window.clearTimeout(reset.current);
          try {
            await navigator.clipboard.writeText(shareLink(shareId));
            setStatus('copied');
          } catch {
            setStatus('failed');
          }
          reset.current = window.setTimeout(() => setStatus('idle'), 1600);
        }}
      >
        <HugeiconsIcon icon={status === 'copied' ? CheckmarkCircle02Icon : Copy01Icon} aria-hidden size={15} strokeWidth={1.75} />
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Couldn’t copy' : label}
      </Button>
      <span className="sr-only" aria-live="polite">
        {status === 'copied' ? 'Link copied' : status === 'failed' ? 'Could not copy the link.' : ''}
      </span>
    </>
  );
}

// ---------- The Share button and its sheet ----------

/** Share, with the share icon. Opens the share sheet, starting from the latest shared version if there is one. */
export function ShareButton({ boardId, kind, itemId }: { boardId: string; kind: ShareKind; itemId: string }) {
  const [start, setStart] = useState<{ body: ShareBody; from: number | null } | null>(null);
  const original = useOriginal(kind, itemId);
  const list = useItemShares(boardId, kind, itemId);
  const latest = Array.isArray(list) ? list[0] : undefined;
  const trigger = useRef<HTMLButtonElement>(null);
  // "Edit from this version" in the list opens the same sheet.
  const asked = useShareRequest((s) => s.request);
  useEffect(() => {
    if (asked && asked.kind === kind && asked.itemId === itemId) {
      setStart({ body: asked.body, from: asked.version });
      useShareRequest.setState({ request: null });
    }
  }, [asked, kind, itemId]);

  if (!original) return null;
  return (
    <>
      <Button
        ref={trigger}
        size="sm"
        onClick={() => setStart(latest ? { body: latest.body, from: latest.version } : { body: original, from: null })}
      >
        <HugeiconsIcon icon={Share08Icon} aria-hidden size={16} strokeWidth={1.75} />
        Share
      </Button>
      {start && (
        <ShareSheet
          boardId={boardId}
          kind={kind}
          itemId={itemId}
          original={original}
          start={start}
          trigger={trigger.current}
          onClose={() => setStart(null)}
        />
      )}
    </>
  );
}

const useShareRequest = create<{ request: { kind: ShareKind; itemId: string; body: ShareBody; version: number } | null }>(() => ({ request: null }));

function ShareSheet({ boardId, kind, itemId, original, start, trigger, onClose }: {
  boardId: string;
  kind: ShareKind;
  itemId: string;
  original: ShareBody;
  start: { body: ShareBody; from: number | null };
  trigger: HTMLElement | null;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [body, setBody] = useState(start.body);
  const [from, setFrom] = useState(start.from);
  // Bumped each time the version changes, so the preview settles in again.
  const [revision, setRevision] = useState(0);
  const [turns, setTurns] = useState<ShareChatTurn[]>([]);
  const [shared, setShared] = useState<SharedVersion | null>(null);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const label = KIND_LABEL[kind];
  // Changed since the sheet opened, and not shared yet: closing would lose it.
  const dirty = !sameBody(body, start.body) && !(shared && sameBody(shared.body, body));
  const alreadyShared = Boolean(shared && sameBody(shared.body, body));

  const change = (next: ShareBody) => {
    setBody(next);
    setRevision((r) => r + 1);
    setError('');
  };

  const close = () => {
    if (dirty && !confirm('Close without sharing? The changes to this version will be lost.')) return;
    setOpen(false);
  };

  const share = async () => {
    setSharing(true);
    setError('');
    try {
      const { share } = await api.share(boardId, { kind, itemId, body });
      addShare(share);
      setShared(share);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share. Try again.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-ink/25 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          initialFocus={titleRef}
          finalFocus={() => (trigger?.isConnected ? trigger : true)}
          className="fixed inset-0 z-50 flex flex-col bg-bg outline-none transition-opacity duration-200 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none"
        >
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-4 py-4 sm:px-8">
            <Dialog.Title ref={titleRef} tabIndex={-1} className="flex min-w-0 items-center gap-2 text-[15px] font-semibold outline-none">
              <HugeiconsIcon icon={Share08Icon} aria-hidden size={16} strokeWidth={1.75} />
              Share this {label}
            </Dialog.Title>
            <Button variant="ghost" size="sm" onClick={close}>
              Close
            </Button>
          </div>
          <Dialog.Description className="sr-only">
            The version shown is what people with the link will see. Ask the AI to leave things out or reword them, then press Share.
          </Dialog.Description>

          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <ScrollArea className="min-w-0 flex-1" label={`Version of the ${label} to share`}>
              <div className="mx-auto flex max-w-[680px] flex-col gap-4 px-4 py-6 sm:px-8">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] leading-relaxed text-ink-2">
                  <p>
                    {from ? `Starting from version ${from}, the last one shared.` : `Starting from the ${label} as it is on the board.`} Only this version is shared, not the board.
                  </p>
                  {from !== null && !sameBody(body, original) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (dirty && !confirm(`Start again from the ${label}? The changes to this version will be lost.`)) return;
                        change(original);
                        setFrom(null);
                      }}
                      className="pressable rounded-sm text-[13px] font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
                    >
                      Start from the {label} instead
                    </button>
                  )}
                </div>
                <article
                  aria-label="Version to share"
                  data-testid="share-preview"
                  className="card-shell bg-surface p-6 shadow-card sm:p-8"
                >
                  <div key={revision} className={revision ? 'share-swap' : undefined}>
                    <ShareBodyView body={body} />
                  </div>
                </article>
              </div>
            </ScrollArea>
            <ShareChat
              boardId={boardId}
              kind={kind}
              itemId={itemId}
              body={body}
              turns={turns}
              setTurns={setTurns}
              onChange={change}
              disabled={sharing}
              current={() => body}
            />
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-line bg-surface px-4 py-3 sm:px-8">
            {error ? (
              <p role="alert" className="mr-auto text-[13px] text-danger">{error}</p>
            ) : alreadyShared && shared ? (
              <div role="status" className="share-swap mr-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden size={16} className="shrink-0 text-approved" />
                  Version {shared.version} shared. Anyone with the link can read it.
                </p>
                <input
                  readOnly
                  aria-label="Link to this version"
                  value={shareLink(shared.id)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-8 w-[min(320px,100%)] rounded-sm border border-line bg-bg px-2 text-[13px] text-ink-2"
                />
              </div>
            ) : (
              <p className="mr-auto text-[13px] text-ink-3">Anyone with the link will be able to read this version.</p>
            )}
            {alreadyShared && shared ? (
              <>
                <Button size="sm" onClick={() => setOpen(false)}>Done</Button>
                <CopyLink shareId={shared.id} variant="primary" />
              </>
            ) : (
              <>
                <Button size="sm" onClick={close} disabled={sharing}>Cancel</Button>
                <Button size="sm" variant="primary" onClick={() => void share()} disabled={sharing}>
                  <HugeiconsIcon icon={Share08Icon} aria-hidden size={15} strokeWidth={1.75} />
                  {sharing ? 'Sharing…' : shared ? 'Share as a new version' : 'Share'}
                </Button>
              </>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ---------- The chat beside the version ----------

const STARTERS: Record<ShareKind, string[]> = {
  report: ['Leave out the evidence', 'Make it shorter', 'Make the tone more formal'],
  decision: ['Make it shorter', 'Leave out the reports behind this', 'Reword the reasons for a client'],
};

function ShareChat({ boardId, kind, itemId, body, turns, setTurns, onChange, disabled, current }: {
  boardId: string;
  kind: ShareKind;
  itemId: string;
  body: ShareBody;
  turns: ShareChatTurn[];
  setTurns: (f: (t: ShareChatTurn[]) => ShareChatTurn[]) => void;
  onChange: (b: ShareBody) => void;
  disabled?: boolean;
  current: () => ShareBody;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Undo for a turn: the version before it, offered while the version is still what that turn left.
  const undo = useRef(new Map<number, { before: ShareBody; after: ShareBody }>());
  const viewport = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const me = useProfile((s) => s.profile?.name);

  useEffect(() => {
    const el = viewport.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy]);

  const send = async (said = message) => {
    const text = said.trim();
    if (!text || busy || disabled) return;
    setBusy(true);
    setError('');
    setMessage('');
    const history = turns.slice(-SHARE_LIMITS.history);
    const asked = body;
    setTurns((t) => [...t, { role: 'user', text }]);
    try {
      const answer = await api.shareChat(boardId, { kind, itemId, body: asked, message: text, history });
      const now = current();
      // A version changed by Undo while waiting is not overwritten by an answer about the old one.
      const next = answer.body && sameBody(now, asked) ? answer.body : null;
      const applied = next ? changedLine(asked, next) : '';
      setTurns((t) => {
        const out = [...t, { role: 'assistant' as const, text: answer.reply, ...(applied ? { applied } : {}) }];
        if (next) undo.current.set(out.length - 1, { before: asked, after: next });
        return out;
      });
      if (next) onChange(next);
    } catch (e) {
      setTurns((t) => (t.at(-1)?.role === 'user' && t.at(-1)?.text === text ? t.slice(0, -1) : t));
      setMessage(text);
      setError(e instanceof Error && e.message ? `${e.message} The version did not change.` : 'The AI did not answer. The version did not change.');
    } finally {
      setBusy(false);
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    }
  };

  const undoTurn = (i: number) => {
    const u = undo.current.get(i);
    if (!u || !sameBody(current(), u.after)) return;
    onChange(u.before);
    undo.current.delete(i);
    setTurns((t) => t.map((turn, j) => (j === i && turn.applied ? { ...turn, applied: `${turn.applied} Undone.` } : turn)));
  };

  return (
    <aside aria-label={`Chat with the AI about sharing this ${KIND_LABEL[kind]}`} className="flex min-h-0 flex-col border-line bg-surface max-md:h-[360px] max-md:border-t md:w-[380px] md:shrink-0 md:border-l">
      <h3 className="px-5 pt-4 pb-1 text-[13px] font-semibold text-ink">Ask the AI</h3>
      <p className="px-5 pb-2 text-[12px] leading-relaxed text-ink-3">A fresh chat. It has read the whole {KIND_LABEL[kind]} and the notes behind it.</p>
      <ScrollArea ref={viewport} className="flex-1" label="Share chat">
        <div role="log" aria-label="Share chat messages" className="flex flex-col gap-4 px-5 pt-2 pb-4">
          {!turns.length && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[13px] leading-relaxed text-pretty text-ink-2">
                Say what to leave out or how to put it. The version changes as you go, and you can undo each change.
              </p>
              <ul className="flex flex-wrap gap-2" aria-label="Things to try">
                {STARTERS[kind].map((s, i) => (
                  <li key={s} className="brief-in-late" style={{ animationDelay: `${120 + i * 50}ms` }}>
                    <button
                      type="button"
                      disabled={busy || disabled}
                      onClick={() => void send(s)}
                      className="pressable key-quiet rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 hover:border-line-strong hover:text-ink"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {turns.map((t, i) => {
            if (t.role === 'user')
              return (
                <p key={i} aria-label={me ? `${me} said` : undefined} className="share-swap max-w-[90%] self-end rounded-[18px] bg-surface-2 px-3.5 py-2 text-[13px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {t.text}
                </p>
              );
            const u = undo.current.get(i);
            return (
              <article key={i} aria-label="AI" className="share-swap flex flex-col gap-2">
                <p className="text-[13px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{t.text}</p>
                {t.applied && (
                  <div role="status" className="flex flex-col items-start gap-1.5">
                    <p className="flex items-start gap-1.5 text-[13px] leading-snug text-ink-2">
                      <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden size={16} className="mt-px shrink-0 text-approved" />
                      {t.applied}
                    </p>
                    {u && sameBody(body, u.after) && (
                      <Button size="sm" onClick={() => undoTurn(i)} disabled={disabled || busy}>
                        Undo
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
          {busy && <p className="text-[13px] text-ink-3" aria-live="polite">Reading the {KIND_LABEL[kind]}…</p>}
        </div>
      </ScrollArea>
      {error && <p role="alert" className="px-5 pb-2 text-[13px] text-danger">{error}</p>}
      <form
        className="px-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="relative rounded-md border border-line bg-surface focus-within:border-line-strong">
          <textarea
            ref={input}
            aria-label={`Message the AI about sharing this ${KIND_LABEL[kind]}`}
            placeholder="Say what to leave out or reword"
            value={message}
            maxLength={SHARE_LIMITS.message}
            rows={2}
            disabled={disabled}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            className="block max-h-[140px] w-full resize-none [field-sizing:content] bg-transparent px-2.5 pt-2 pb-10 text-[13px] leading-snug outline-none placeholder:text-ink-3"
          />
          <div className="absolute end-1.5 bottom-1.5">
            <Tooltip label="Send (Enter)">
              <button
                type="submit"
                aria-label="Send to the AI"
                disabled={!message.trim() || busy || disabled}
                className="pressable key-primary flex size-8 items-center justify-center rounded-[8px] bg-action text-white hover:bg-action-hover disabled:bg-surface-2 disabled:text-ink-3"
              >
                <HugeiconsIcon icon={ArrowUp02Icon} aria-hidden size={16} strokeWidth={2} />
              </button>
            </Tooltip>
          </div>
        </div>
      </form>
    </aside>
  );
}

// ---------- Shared versions, under the report or decision ----------

export function SharedVersions({ boardId, kind, itemId }: { boardId: string; kind: ShareKind; itemId: string }) {
  const list = useItemShares(boardId, kind, itemId);
  const me = useProfile((s) => s.profile?.userId);
  const headingId = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  const versions = Array.isArray(list) ? list : [];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 border-t border-line pt-6">
      <h2 id={headingId} className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <HugeiconsIcon icon={Share08Icon} aria-hidden size={16} strokeWidth={1.75} />
        Shared versions <span className="font-normal text-ink-3 tabular-nums">{versions.length}</span>
      </h2>
      {list === 'error' ? (
        <p role="alert" className="text-[13px] text-danger">
          Could not load the shared versions.{' '}
          <button type="button" className="underline underline-offset-2" onClick={() => void loadShares(boardId, kind, itemId)}>Try again</button>
        </p>
      ) : list === undefined ? (
        <p className="text-[13px] text-ink-3">Loading…</p>
      ) : !versions.length ? (
        <p className="rounded-md border border-dashed border-line-strong px-4 py-4 text-[13px] leading-relaxed text-ink-2">
          Not shared yet. Share makes a version of this {KIND_LABEL[kind]} with its own link. Each version you or others share is kept here.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line bg-surface" data-testid="shared-versions">
          {versions.map((v) => {
            const open = openId === v.id;
            const panel = `share-${v.id}`;
            return (
              <li key={v.id} className="flex flex-col">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panel}
                    onClick={() => setOpenId(open ? null : v.id)}
                    className="pressable key-quiet -mx-1 flex min-w-0 flex-1 items-center gap-2 rounded-sm px-1 py-0.5 text-left"
                  >
                    <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden size={14} strokeWidth={1.75} className={cx('shrink-0 text-ink-3 transition-transform duration-200 motion-reduce:transition-none', open ? 'rotate-0' : '-rotate-90')} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[14px] font-semibold text-ink">Version {v.version}</span>
                      <span className="truncate text-[12px] text-ink-3">
                        Shared by {v.sharedBy === me ? 'you' : v.sharedByName}, {sharedAt(v.createdAt)}
                      </span>
                    </span>
                  </button>
                  <span className="flex shrink-0 items-center gap-1">
                    <CopyLink shareId={v.id} variant="ghost" />
                    <a
                      href={shareLink(v.id)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open version ${v.version} in a new tab`}
                      className="pressable key-quiet inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                    >
                      Open
                      <HugeiconsIcon icon={ArrowUpRight01Icon} aria-hidden size={14} strokeWidth={1.75} />
                    </a>
                  </span>
                </div>
                <div id={panel} className="brief-fold" data-open={open || undefined} inert={!open}>
                  <div>
                    <div className="flex flex-col gap-4 border-t border-line bg-bg px-4 py-4">
                      <ShareBodyView body={v.body} level="h3" compact />
                      <Button
                        size="sm"
                        className="self-start"
                        onClick={() => useShareRequest.setState({ request: { kind, itemId, body: v.body, version: v.version } })}
                      >
                        Edit from this version
                      </Button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------- The shared page (/s/<id>), for anyone with the link ----------

export function SharedPage({ shareId }: { shareId: string }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'missing' } | { status: 'error' } | { status: 'ready'; share: Awaited<ReturnType<typeof api.sharedVersion>>['share'] }>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api
      .sharedVersion(shareId)
      .then(({ share }) => live && setState({ status: 'ready', share }))
      .catch((e) => live && setState({ status: e?.status === 404 ? 'missing' : 'error' }));
    return () => {
      live = false;
    };
  }, [shareId]);
  useEffect(() => {
    document.title = `${state.status === 'ready' ? state.share.body.title : 'Shared'} · Orbit`;
  }, [state]);

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center border-b border-line bg-surface px-6">
        <span className="text-[20px] leading-tight font-semibold tracking-tight">Orbit</span>
      </header>
      <main className="flex flex-1 justify-center px-4 py-10 sm:px-8">
        {state.status === 'ready' ? (
          <article className="screen-enter flex w-full max-w-[680px] flex-col gap-8">
            <p className="text-[13px] font-medium text-ink-3">Shared {KIND_LABEL[state.share.kind]}</p>
            <div className="-mt-6">
              <ShareBodyView body={state.share.body} level="h1" />
            </div>
            <p className="border-t border-line pt-4 text-[13px] leading-relaxed text-ink-3">
              Version {state.share.version}, shared by {state.share.sharedByName} on {sharedAt(state.share.createdAt)}. This page shows only what they chose to share, not the board it came from.
            </p>
          </article>
        ) : (
          <div role="status" className="flex flex-col items-center justify-center gap-2 text-center">
            {state.status === 'loading' ? (
              <p className="text-ink-2">Loading…</p>
            ) : state.status === 'missing' ? (
              <>
                <h1 className="text-[17px] font-semibold">This shared page was not found</h1>
                <p className="max-w-[420px] text-[14px] leading-relaxed text-ink-2">The link may be wrong. Ask whoever shared it to send it again.</p>
              </>
            ) : (
              <>
                <h1 className="text-[17px] font-semibold">This page could not load</h1>
                <p className="max-w-[420px] text-[14px] leading-relaxed text-ink-2">Check your connection, then reload the page.</p>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
