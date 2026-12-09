import { Add01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnimatePresence } from 'motion/react';
import { useRef, useState } from 'react';
import type { Exploration, SnapshotChip } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { Button } from '../ui/Button.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import type { UpdateConversation } from './AgentChat.tsx';
import { ContextAttachmentChip } from './ContextAttachmentChip.tsx';
import { MAX_ATTACHMENTS, attachmentError, attachmentKind, type AttachmentKind } from './ContextComposer.tsx';
import { ContextIcon, sourceLine } from './ContextIcon.tsx';
import { prepareImage } from '../lib/context-image.ts';

/** A paste this long goes in as context, not into the message (user, 8 Dec: as Claude does). */
export const LONG_PASTE = 1500;

/** Side list of everything this person added to the session (user, 8 Dec). Same card as saved board context. */
export function ChatContextList({ ex, setEx, adding }: { ex: Exploration; setEx: UpdateConversation; adding: boolean }) {
  const chips = ex.snapshot.chips.filter((c) => c.private);
  const readOnly = ex.status !== 'open' || ex.readOnly;
  // The last removal, kept so it can be undone (a destructive action needs a way back).
  const [removed, setRemoved] = useState<{ chip: SnapshotChip; index: number } | null>(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const remove = async (chip: SnapshotChip) => {
    setWorking(true);
    setError('');
    try {
      const r = await api.removePrivateContext(ex.id, chip.id);
      setEx((x) => (x?.id === ex.id ? { ...x, snapshot: r.snapshot } : x));
      setRemoved({ chip: r.chip, index: r.index });
      // The removed card's button is gone; keep keyboard focus in the list.
      heading.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove this. Try again.');
    } finally {
      setWorking(false);
    }
  };
  const undo = async () => {
    if (!removed) return;
    setWorking(true);
    setError('');
    try {
      const r = await api.restorePrivateContext(ex.id, removed.chip, removed.index);
      setEx((x) => (x?.id === ex.id ? { ...x, snapshot: r.snapshot } : x));
      setRemoved(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not put it back. Try again.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <section aria-labelledby="your-context-heading" className="flex flex-col gap-2">
      <h2 id="your-context-heading" ref={heading} tabIndex={-1} className="text-[13px] font-semibold outline-none">
        Your context{chips.length ? ` (${chips.length})` : ''}
      </h2>
      {removed && (
        <div role="status" className="flex items-center justify-between gap-2 text-[13px] text-ink-2">
          <span className="min-w-0 truncate" title={removed.chip.title}>Removed “{removed.chip.title}”</span>
          <Button size="sm" variant="ghost" disabled={working} onClick={() => void undo()}>Undo</Button>
        </div>
      )}
      {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
      {adding && (
        <p role="status" className="card-shell flex flex-col gap-1.5 p-3 text-[13px] text-ink-2" data-card-tone="info">
          Adding…
          <span aria-hidden className="h-3 w-3/4 animate-pulse rounded-sm bg-surface-2" />
        </p>
      )}
      {chips.length ? (
        <ul className="flex flex-col gap-2">
          {[...chips].reverse().map((c) => <ContextItem key={c.id} chip={c} onRemove={readOnly ? undefined : () => void remove(c)} disabled={working} />)}
        </ul>
      ) : !adding && !removed && (
        <p className="text-[13px] leading-relaxed text-ink-2">
          Paste links or notes into the message box, or add files with +. Only you and the AI see them. The AI also reads the board’s context.
        </p>
      )}
    </section>
  );
}

function ContextItem({ chip, onRemove, disabled }: { chip: SnapshotChip; onRemove?: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  // Pasted text is shown as written; a link or image shows the AI's summary of it.
  const body = chip.unread ? 'The page could not be read, so the AI only knows the link.' : chip.type === 'text' ? chip.source || chip.summary : chip.summary;
  const long = body.length > 140 || body.split('\n').length > 3;
  return (
    <li className="card-shell flex flex-col gap-1.5 p-3" data-card-tone="info">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <ContextIcon type={chip.type} source={sourceLine(chip.type, undefined, chip.source)} />
          <span className="card-title truncate text-[13px] font-semibold" title={chip.title}>{chip.title}</span>
        </span>
        {onRemove && (
          <Tooltip label="Remove">
            <button
              type="button"
              onClick={onRemove}
              disabled={disabled}
              aria-label={`Remove ${chip.title}`}
              className="pressable key-quiet -mt-1 -mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-45"
            >
              <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
            </button>
          </Tooltip>
        )}
      </div>
      {chip.type === 'link' && (
        <a href={chip.source} target="_blank" rel="noreferrer" className="truncate text-[12px] text-ink-2 underline decoration-line-strong underline-offset-2 hover:decoration-ink" title={chip.source}>
          {chip.source.replace(/^https?:\/\/(www\.)?/, '')}
        </a>
      )}
      {body && (
        <p tabIndex={open && long ? 0 : undefined} className={cx('text-[12px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]', open ? 'max-h-72 overflow-y-auto' : 'line-clamp-3', chip.type === 'text' && 'whitespace-pre-line')}>{body}</p>
      )}
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="self-start text-[12px] font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline">
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </li>
  );
}

/** A file or long paste waiting in the message box until Send. */
export type QueuedContext = { id: number; file: File; kind: AttachmentKind; pasted: boolean };

const ACCEPT = '.pdf,.txt,.md,.vtt,.srt,image/png,image/jpeg,image/webp,text/plain,text/markdown,text/vtt';
const TEXT_LIMIT = 20000;
const LINKS = /https?:\/\/[^\s<>"')\]]+/gi;

/**
 * Context goes in through the main message box (user, 8 Dec), as in Claude: + picks files, a long
 * paste becomes an attachment, and links in a message are read too. Everything is added to the
 * session when the message is sent.
 */
export function useChatContext(boardId: string, ex: Exploration | null, setEx: UpdateConversation, open?: () => Promise<Exploration>) {
  const [queued, setQueued] = useState<QueuedContext[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const next = useRef(1);
  const flushing = useRef(false);
  const partial = useRef<{ explorationId: string; chipIds: string[] } | null>(null);

  const queue = (files: File[], pasted = false) => {
    if (!files.length) return;
    if (queued.length + files.length > MAX_ATTACHMENTS) {
      setError(`Add up to ${MAX_ATTACHMENTS} files at a time. Send these first.`);
      return;
    }
    try {
      const items = files.map((file): QueuedContext => {
        const kind = attachmentKind(file);
        const problem = attachmentError(kind, file);
        if (problem) throw new Error(problem);
        return { id: next.current++, file, kind, pasted };
      });
      setQueued((q) => [...q, ...items]);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not attach this file.');
    }
  };
  const queuePaste = (text: string) => {
    if (queued.length >= MAX_ATTACHMENTS) return setError(`Add up to ${MAX_ATTACHMENTS} files at a time. Send these first.`);
    setQueued((q) => [...q, { id: next.current++, file: new File([text], 'Pasted text', { type: 'text/plain' }), kind: 'text', pasted: true }]);
    setError('');
  };
  const unqueue = (id: number) => {
    setQueued((q) => q.filter((item) => item.id !== id));
    setError('');
  };

  const save = async (target: Exploration, body: Parameters<typeof api.addPrivateContext>[1]) => {
    const result = await api.addPrivateContext(target.id, body);
    setEx((x) => (x?.id === target.id ? { ...x, snapshot: result.snapshot } : x));
    return result;
  };

  const saveFile = async (target: Exploration, { file, kind, pasted }: QueuedContext) => {
    const name = pasted ? undefined : file.name;
    if (kind === 'image') {
      const r = await api.uploadImage(boardId, await prepareImage(file));
      return save(target, { type: 'image', imageId: r.imageId, title: name ?? r.title, summary: r.summary });
    }
    const text = (kind === 'pdf' ? (await api.pdfText(boardId, file.slice(0, file.size, 'application/pdf'))).text : await file.text()).trim();
    if (!text) throw new Error(`${file.name} has no text to read.`);
    return save(target, { type: 'text', value: text.slice(0, TEXT_LIMIT), name, sourceTextLength: text.length });
  };

  /** Save the sources for this turn and return their IDs, including any saved before a retry. */
  const flush = async (message: string) => {
    const linksIn = [...new Set(message.match(LINKS) ?? [])];
    if (flushing.current) return null;
    if (!queued.length && !linksIn.length && !partial.current) return { exploration: ex, chipIds: [] };
    flushing.current = true;
    setAdding(true);
    setError('');
    try {
      // The first attachment can open a session in the sidebar.
      const target = ex ?? await open?.();
      if (!target) throw new Error('Could not open this conversation.');
      let snapshot = target.snapshot;
      const chipIds = new Set(partial.current?.explorationId === target.id ? partial.current.chipIds : []);
      const known = new Map(snapshot.chips.filter((c) => c.private && c.type === 'link').map((c) => [c.source, c.id]));
      const record = (result: Awaited<ReturnType<typeof save>>) => {
        snapshot = result.snapshot;
        chipIds.add(result.chip.id);
      };
      const failed: string[] = [];
      for (const item of queued) {
        try {
          record(await saveFile(target, item));
          setQueued((q) => q.filter((x) => x.id !== item.id));
        } catch (e) {
          failed.push(`${item.pasted ? 'Pasted text' : item.file.name}: ${e instanceof Error ? e.message : 'could not be added.'}`);
        }
      }
      for (const url of linksIn) {
        try {
          const knownId = known.get(url);
          if (knownId) chipIds.add(knownId);
          else record(await save(target, { type: 'link', value: url }));
        } catch (e) {
          failed.push(`${url}: ${e instanceof Error ? e.message : 'could not be read.'}`);
        }
      }
      const ids = [...chipIds];
      partial.current = failed.length ? { explorationId: target.id, chipIds: ids } : null;
      if (failed.length) {
        setError(`${failed.join(' ')} Your message was not sent. Remove it or try again.`);
        return null;
      }
      return { exploration: { ...target, snapshot }, chipIds: ids };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this conversation.');
      return null;
    } finally {
      flushing.current = false;
      setAdding(false);
    }
  };

  return { queued, queue, queuePaste, unqueue, flush, adding, error };
}
export type ChatContextState = ReturnType<typeof useChatContext>;

/** The + in the message box: opens the file picker (user, 8 Dec). */
export function AttachButton({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        aria-label="Files to add as context"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <Tooltip label="Add files: PDF, text or images">
        <button
          type="button"
          aria-label="Add files"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="pressable key-quiet flex size-8 shrink-0 items-center justify-center rounded-[8px] text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-45"
        >
          <HugeiconsIcon icon={Add01Icon} aria-hidden size={16} strokeWidth={2} />
        </button>
      </Tooltip>
    </>
  );
}

/** Files and pastes waiting in the message box. */
export function QueuedContextList({ items, onRemove, disabled }: { items: QueuedContext[]; onRemove: (id: number) => void; disabled?: boolean }) {
  if (!items.length) return null;
  return (
    <ul aria-label="Context to add when you send" className="flex min-w-0 flex-1 flex-wrap gap-1.5 py-0.5">
      <AnimatePresence>
        {items.map((item) => (
          <ContextAttachmentChip key={item.id} file={item.file} image={item.kind === 'image'} disabled={Boolean(disabled)} onRemove={() => onRemove(item.id)} />
        ))}
      </AnimatePresence>
    </ul>
  );
}
