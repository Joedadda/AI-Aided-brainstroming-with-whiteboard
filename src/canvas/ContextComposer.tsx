import { Add01Icon, ArrowDown01Icon, ArrowUp02Icon, Cancel01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Menu } from '@base-ui/react/menu';
import { AnimatePresence } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { guessKind, KIND_LABEL, type ContextKind } from '../../shared/context-kind.ts';
import { api } from '../lib/api.ts';
import { board } from '../lib/board.ts';
import { prepareImage } from '../lib/context-image.ts';
import { readChipPeople } from '../lib/key-people.ts';
import { buildSession } from '../lib/meeting.ts';
import { useProfile } from '../lib/profile.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import { ContextAttachmentChip } from './ContextAttachmentChip.tsx';
import { KIND_ICON, KIND_INK } from './ContextIcon.tsx';
import { FileDrop } from './FileDrop.tsx';

/*
  The one Context box (user, 6 Dec). It takes a link, pasted text or a meeting. A label above the
  box says which kind the app thinks it is, in that kind's colour and icon, and the person can change
  it. Draft attachments and text stay local. On send, long text the rules cannot place is checked
  by the AI. A guessed meeting always asks for confirmation before building notes.
*/

const MEETING_MAX = 200_000;
const TEXT_MAX = 20_000;
export const MAX_ATTACHMENTS = 4;
const KINDS: ContextKind[] = ['text', 'link', 'meeting'];
const isLink = (v: string) => /^https?:\/\/\S+$/i.test(v.trim());

type ContextAction = 'add' | 'draft';
export type AttachmentKind = 'image' | 'pdf' | 'text';
type Attachment = { id: number; file: File; kind: AttachmentKind };
type TextSource = {
  kind: ContextKind;
  value: string;
  meetingName: string;
  sourceTextLength?: number;
  attachment?: Attachment;
  confirmMeeting?: boolean;
};
type Source = TextSource | { kind: 'image' | 'pdf'; attachment: Attachment };
type Submission = { action: ContextAction; sources: Source[] };

export function attachmentKind(file: File): AttachmentKind {
  if (/\.pdf$/i.test(file.name)) return 'pdf';
  if (/\.(txt|md|vtt|srt)$/i.test(file.name)) return 'text';
  if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return 'image';
  throw new Error('Choose PDF, TXT, MD, VTT, SRT, PNG, JPEG or WebP.');
}

export function attachmentError(kind: AttachmentKind, file: File) {
  if (!file.size) return 'This file is empty.';
  if (kind === 'pdf' && file.size > 10 * 1024 * 1024) return 'Choose a PDF smaller than 10 MB.';
  if (kind === 'text' && file.size > MEETING_MAX * 3) return 'That file is too large. Paste a shorter part of it.';
  return '';
}

export function ContextComposer({ boardId, active, onAdd, onDraft, drafting, onFileDrop }: {
  boardId: string;
  active: boolean;
  onAdd: () => void;
  onDraft: (chipId: string) => void;
  drafting: boolean;
  onFileDrop?: () => void;
}) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<ContextKind | null>(null);
  const [askedFor, setAskedFor] = useState('');
  const [pending, setPending] = useState<Submission | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nextAttachmentId = useRef(0);
  const submitting = useRef(false);
  const profileId = useProfile((s) => s.profile?.userId);
  const draftRequested = useStore((s) => s.boardDraftRequested);

  useEffect(() => {
    if (!draftRequested) return;
    useStore.setState({ boardDraftRequested: false });
    inputRef.current?.focus({ preventScroll: true });
  }, [draftRequested]);

  const value = text.trim();
  const rules = useMemo(() => guessKind(value), [value]);
  const kind = picked ?? rules.kind;
  const meetingToConfirm = pending?.sources.find(
    (source): source is TextSource => 'value' in source && Boolean(source.confirmMeeting),
  );
  const asking = Boolean(meetingToConfirm) || (!picked && kind === 'meeting' && askedFor !== value);
  const hasAttachments = attachments.length > 0;
  const isCurrentBoard = () => useStore.getState().boardId === boardId;

  const resetText = () => {
    setText('');
    setName('');
    setPicked(null);
    setAskedFor('');
  };

  const closeQuestion = () => {
    setAskedFor(value);
    setPending(null);
  };

  const pick = (next: ContextKind) => {
    setPicked(next);
    closeQuestion();
  };

  const queueFiles = (files: File[]) => {
    if (submitting.current || !files.length) return;
    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      setError('Add up to four attachments before sending.');
      return;
    }
    try {
      const queued = files.map((file): Attachment => {
        const kind = attachmentKind(file);
        const problem = attachmentError(kind, file);
        if (problem) throw new Error(problem);
        return { id: nextAttachmentId.current++, file, kind };
      });
      setAttachments((current) => [...current, ...queued]);
      setPending(null);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach this file.');
    }
  };

  const removeAttachment = (id: number) => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
    setPending(null);
    setError('');
    inputRef.current?.focus({ preventScroll: true });
  };

  const prepareText = async (value: string, meetingName: string, chosen: ContextKind | null, attachment?: Attachment): Promise<TextSource> => {
    const guess = guessKind(value);
    let kind = chosen ?? guess.kind;
    if (!chosen && !guess.sure) {
      try {
        kind = (await api.contextKind(boardId, value)).kind;
      } catch {
        // Keep the local guess if classification is unavailable.
      }
    }
    return { kind, value, meetingName, attachment, confirmMeeting: !chosen && kind === 'meeting' };
  };

  const prepare = async (action: ContextAction): Promise<Submission> => {
    const sources: Source[] = [];
    if (value) sources.push(await prepareText(value, name.trim(), picked));
    for (const attachment of attachments) {
      if (!isCurrentBoard()) break;
      if (attachment.kind !== 'text') {
        sources.push({ kind: attachment.kind, attachment });
        continue;
      }
      const original = (await attachment.file.text()).trim();
      const fileText = original.slice(0, MEETING_MAX);
      if (!fileText) throw new Error(`${attachment.file.name} has no text. Remove it and try again.`);
      const title = attachment.file.name.replace(/\.[^.]+$/, '').slice(0, 80);
      sources.push({ ...await prepareText(fileText, title, null, attachment), sourceTextLength: original.length });
    }
    return { action, sources };
  };

  const addChip = (kind: ContextKind | 'image', value: string) => {
    const id = board.addChip(kind, value);
    onAdd();
    return id;
  };

  const saveText = async (source: TextSource, action: ContextAction) => {
    const { kind, value, meetingName, attachment } = source;
    if (kind === 'meeting') {
      const chipId = attachment ? null : addChip('meeting', meetingName);
      try {
        const r = await api.addMeeting(boardId, value, meetingName || undefined);
        if (!isCurrentBoard()) return;
        const id = chipId ?? addChip('meeting', meetingName);
        board.updateChip(id, { title: r.title, summary: r.summary, status: 'ready', sourceId: r.sourceId, sourceName: meetingName, fullText: r.text });
        void readChipPeople(boardId, id, r.text);
        void buildSession(r.sourceId, id);
      } catch (err) {
        if (chipId && isCurrentBoard()) board.dropChip(chipId);
        throw err;
      }
      return;
    }

    const type = kind === 'link' && isLink(value) ? 'link' : 'text';
    const sent = type === 'text' ? value.slice(0, TEXT_MAX) : value;
    const chipId = attachment ? null : addChip(type, sent);
    try {
      const r = await api.context(boardId, type, sent);
      if (!isCurrentBoard()) return;
      if (r.status === 'error') {
        const message = r.message ?? 'Could not read this source.';
        if (!chipId || action === 'draft') throw new Error(message);
        board.updateChip(chipId, { status: 'error', message });
        return;
      }
      const sourceTextLength = type === 'text' && sent.length < value.length
        ? source.sourceTextLength ?? value.length
        : r.sourceTextLength;
      const fullText = attachment && type === 'text' ? value : r.fullText;
      const id = chipId ?? addChip(type, sent);
      board.updateChip(id, {
        title: attachment?.file.name ?? r.title, summary: r.summary, status: 'ready', people: r.people ?? [],
        ...(fullText ? { fullText } : {}),
        ...(sourceTextLength ? { sourceTextLength } : {}),
      });
      if (action === 'draft') onDraft(id);
    } catch (err) {
      if (chipId && isCurrentBoard()) board.dropChip(chipId);
      throw err;
    }
  };

  const saveSource = async (source: Source, action: ContextAction) => {
    if ('value' in source) return saveText(source, action);
    const { file } = source.attachment;
    if (source.kind === 'pdf') {
      const { text } = await api.pdfText(boardId, file.slice(0, file.size, 'application/pdf'));
      if (isCurrentBoard()) await saveText({ kind: 'text', value: text, meetingName: '', attachment: source.attachment }, action);
      return;
    }
    const prepared = await prepareImage(file);
    if (!isCurrentBoard()) return;
    const result = await api.uploadImage(boardId, prepared);
    if (!isCurrentBoard()) {
      void api.deleteImage(result.imageId).catch(() => {});
      return;
    }
    board.updateChip(addChip('image', file.name), { ...result, status: 'ready' });
  };

  const runSubmission = async (getSubmission: () => Promise<Submission>) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setPending(null);
    const errors: string[] = [];
    try {
      const submission = await getSubmission();
      if (!isCurrentBoard()) return;
      if (submission.sources.some((source) => 'value' in source && source.confirmMeeting)) {
        setPending(submission);
        requestAnimationFrame(() => yesRef.current?.focus({ preventScroll: true }));
        return;
      }
      for (const source of submission.sources) {
        if (!isCurrentBoard()) return;
        const attachment = source.attachment;
        try {
          await saveSource(source, submission.action);
          if (!isCurrentBoard()) return;
          if (attachment) setAttachments((current) => current.filter(({ id }) => id !== attachment.id));
          else resetText();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Could not add this context. Try again.';
          errors.push(attachment ? `${attachment.file.name}: ${message}` : message);
        }
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Could not read this attachment. Try again.');
    } finally {
      submitting.current = false;
      if (isCurrentBoard()) {
        setBusy(false);
        setError(errors.join(' '));
      }
    }
  };

  const answer = (meeting: boolean) => {
    const kind = meeting ? 'meeting' : 'text';
    if (pending && meetingToConfirm) {
      if (!meetingToConfirm.attachment) pick(kind);
      void runSubmission(async () => ({
        ...pending,
        sources: pending.sources.map((source) => source === meetingToConfirm
          ? { ...meetingToConfirm, kind, confirmMeeting: false }
          : source),
      }));
      return;
    }
    pick(kind);
    requestAnimationFrame(() => document.getElementById(meeting ? 'meeting-name' : 'add-context')?.focus());
  };

  const submit = (e: FormEvent, action: ContextAction = 'add') => {
    e.preventDefault();
    if (submitting.current || pending || (!value && !hasAttachments)) return;
    if (action === 'draft' && (!value || hasAttachments || drafting)) return;
    void runSubmission(() => prepare(action));
  };

  const tooLongForText = kind === 'text' && value.length > TEXT_MAX;
  const help = hasAttachments
    ? 'Send to add these files to shared context. You can build from them once added.'
    : !value
      ? ''
      : kind === 'meeting'
        ? 'The AI drafts notes and decisions for you to review. Nothing goes on the board until you add it. Everyone on the board can read the meeting text.'
        : kind === 'link'
          ? 'The AI reads the page and writes a short summary. Everyone on the board sees it.'
          : tooLongForText
            ? 'Only the first 20,000 characters are kept as text. If this is a meeting, change the kind to Meeting.'
            : 'The AI writes a short summary. Everyone on the board sees it.';

  return (
    <form
      onPaste={(event) => {
        if (!event.clipboardData.files.length) return;
        event.preventDefault();
        queueFiles(Array.from(event.clipboardData.files));
      }}
      onSubmit={submit}
      className="flex flex-col gap-2"
      aria-busy={busy}
    >
      {onFileDrop && (
        <FileDrop destination="Add to board context" disabled={busy} onFiles={(files) => {
          onFileDrop();
          queueFiles(files);
        }} />
      )}
      {/* User, 6 Dec: the title is the kind. Empty box: "Add context". With text: the kind's icon, name and
          a chevron, in its colour, which opens the menu to change it. The box keeps "Add context" as its name. */}
      <div className="flex min-h-7 items-center">
        <label htmlFor="add-context" className={cx('text-[13px] font-semibold', value && 'sr-only')}>
          Add context
        </label>
        {value && <KindLabel kind={kind} picked={Boolean(picked)} disabled={busy} canLink={isLink(value)} onPick={pick} onImage={() => fileRef.current?.click()} />}
      </div>
      <div className="relative">
        <div data-context-input className="rounded-md border border-line-strong bg-surface focus-within:border-ink-3 keys:focus-within:outline-2 keys:focus-within:outline-offset-2 keys:focus-within:outline-accent">
          <textarea
            ref={inputRef}
            id="add-context"
            value={text}
            readOnly={busy}
            onChange={(e) => {
              setText(e.target.value);
              setPending(null);
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
              if (e.key === 'Escape' && asking) closeQuestion();
            }}
            rows={2}
            maxLength={MEETING_MAX}
            aria-describedby={busy || help ? 'context-help' : undefined}
            className="block max-h-[140px] min-h-[46px] w-full resize-none overflow-y-auto [field-sizing:content] bg-transparent px-2.5 pt-2 text-[13px] leading-snug outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          <div className="flex items-start gap-1.5 p-1.5">
            <input
              ref={fileRef}
              type="file"
              multiple accept=".pdf,.txt,.md,.vtt,.srt,image/png,image/jpeg,image/webp,text/plain,text/markdown,text/vtt"
              aria-label="Context attachments"
              disabled={busy}
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                queueFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
            <Tooltip label="Attach a document or image">
              <button
                type="button"
                aria-label="Attach a file"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="pressable key-quiet flex size-8 shrink-0 items-center justify-center rounded-[8px] text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-45"
              >
                <HugeiconsIcon icon={Add01Icon} aria-hidden size={16} strokeWidth={2} />
              </button>
            </Tooltip>
            {hasAttachments && (
              <ul aria-label="Attachments to send" className="flex min-w-0 flex-1 flex-wrap gap-1.5 py-0.5">
                <AnimatePresence>
                  {attachments.map(({ id, file, kind }) => (
                    <ContextAttachmentChip key={id} file={file} image={kind === 'image'} disabled={busy} onRemove={() => removeAttachment(id)} />
                  ))}
                </AnimatePresence>
              </ul>
            )}
            <Tooltip label={hasAttachments ? 'Send (Ctrl+Enter)' : kind === 'meeting' && picked ? 'Add and build notes (Ctrl+Enter)' : 'Add (Ctrl+Enter)'}>
              <button
                type="submit"
                aria-label={hasAttachments ? 'Send' : kind === 'meeting' && picked ? 'Add and build notes' : 'Add'}
                disabled={(!value && !hasAttachments) || busy || Boolean(pending)}
                className="pressable key-primary ms-auto flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-action text-white hover:bg-action-hover disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-3"
              >
                <HugeiconsIcon icon={ArrowUp02Icon} aria-hidden size={16} strokeWidth={2} />
              </button>
            </Tooltip>
          </div>
        </div>
        {asking && (
          <div
            role="group"
            aria-labelledby="meeting-question"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closeQuestion();
                document.getElementById('add-context')?.focus();
              }
            }}
            className="menu-pop absolute top-full right-0 z-30 mt-1.5 flex w-[min(100%,260px)] flex-col gap-2 rounded-[11px] border border-line bg-surface p-3 shadow-raised"
          >
            <p id="meeting-question" className="text-[13px] font-semibold text-ink">
              {meetingToConfirm?.attachment ? 'Is this file from a meeting?' : 'Is this from a meeting?'}
            </p>
            {meetingToConfirm?.attachment && (
              <p className="truncate text-[12px] text-ink-2" title={meetingToConfirm.attachment.file.name}>
                {meetingToConfirm.attachment.file.name}
              </p>
            )}
            <p className="text-[12px] leading-relaxed text-ink-2">
              {pending?.action === 'draft'
                ? 'Choose whether to review it as a meeting or as general context.'
                : 'Yes turns it into notes and sections for you to review. No adds it as text.'}
            </p>
            <div className="flex gap-1.5">
              <Button ref={yesRef} type="button" size="sm" variant="primary" onClick={() => answer(true)}>
                Yes, a meeting
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => answer(false)}>
                No
              </Button>
            </div>
          </div>
        )}
      </div>
      {active && profileId && !asking && !busy && (
        <ContextSendHint key={profileId} profileId={profileId} onDismiss={() => inputRef.current?.focus({ preventScroll: true })} />
      )}
      {kind === 'meeting' && value && (
        <>
          <label htmlFor="meeting-name" className="sr-only">
            Meeting name (optional)
          </label>
          <input
            id="meeting-name"
            value={name}
            readOnly={busy}
            onChange={(e) => {
              setName(e.target.value);
              setPending(null);
            }}
            maxLength={80}
            placeholder="Meeting name (optional)"
            className="h-8 min-w-0 rounded-md border border-line-strong bg-surface px-2.5 text-[13px] placeholder:text-ink-3 focus-visible:border-ink-3"
          />
        </>
      )}
      {(busy || help) && (
        <p id="context-help" role="status" className="text-[12px] leading-relaxed text-ink-3">
          {busy ? 'Adding context…' : help}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[12px] leading-relaxed text-danger">
          {error}
        </p>
      )}
      <Button type="button" variant="primary" className="w-full" disabled={!value || hasAttachments || busy || drafting || Boolean(pending)}
        onClick={(event) => submit(event, 'draft')}
      >
        Draft board
      </Button>
    </form>
  );
}

const seenContextHints = new Set<string>();

function ContextSendHint({ profileId, onDismiss }: { profileId: string; onDismiss: () => void }) {
  const storageKey = `orbit:context-send-hint:${profileId}`;
  const [visible, setVisible] = useState(() => {
    if (seenContextHints.has(profileId)) return false;
    try {
      return localStorage.getItem(storageKey) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!visible) return;
    seenContextHints.add(profileId);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // Keep the hint one-time for this page if local storage is unavailable.
    }
  }, [profileId, storageKey, visible]);

  if (!visible) return null;

  return (
    <div role="note" aria-label="Context tip" className="relative mt-0.5 flex w-full max-w-64 items-start gap-1 self-end rounded-md border border-accent/30 bg-accent-soft ps-3 pe-1 text-ink motion-safe:transition-opacity motion-safe:duration-150 motion-safe:starting:opacity-0">
      <span aria-hidden className="pointer-events-none absolute -top-[5px] end-[17px] size-2 rotate-45 border-s border-t border-accent/30 bg-accent-soft" />
      <p className="flex-1 py-2 text-[12px] leading-snug">Add it as context, or use it to draft the board.</p>
      <button
        type="button"
        aria-label="Dismiss context tip"
        onClick={() => {
          setVisible(false);
          onDismiss();
        }}
        className="pressable key-quiet mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[6px] text-ink-2 hover:bg-accent/10 hover:text-ink"
      >
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/** The kind as the box's title: icon, name and chevron in the kind's colour, and a menu to change it. */
function KindLabel({ kind, picked, disabled, canLink, onPick, onImage }: { onImage: () => void; kind: ContextKind; picked: boolean; disabled: boolean; canLink: boolean; onPick: (k: ContextKind) => void }) {
  const said = picked ? 'You chose this kind.' : 'The app guessed this kind. Change it if it is wrong.';
  return (
    <Menu.Root>
      <Tooltip label={said}>
        <Menu.Trigger
          disabled={disabled}
          aria-label={`Kind: ${KIND_LABEL[kind]}. ${said}`}
          className={cx('-mx-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-1 text-[13px] font-semibold underline-offset-2 outline-none hover:underline data-[popup-open]:underline keys:focus-visible:outline-2 keys:focus-visible:outline-accent', KIND_INK[kind])}
        >
          <HugeiconsIcon icon={KIND_ICON[kind]} aria-hidden size={14} strokeWidth={1.75} />
          {KIND_LABEL[kind]}
          <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden size={14} strokeWidth={1.75} className="transition-transform duration-200 motion-reduce:transition-none in-data-[popup-open]:rotate-180" />
        </Menu.Trigger>
      </Tooltip>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="start" className="z-50">
          <Menu.Popup className="menu-pop rounded-[11px] border border-line bg-surface p-1 text-[13px] shadow-raised outline-none">
            <Menu.Item onClick={onImage} className="flex h-8 cursor-pointer items-center gap-2 rounded-[7px] px-2 text-[13px] data-[highlighted]:bg-surface-2"><HugeiconsIcon icon={KIND_ICON.image} aria-hidden size={14}/>Image</Menu.Item>
            {KINDS.map((k) => (
              <Menu.Item
                key={k}
                disabled={k === 'link' && !canLink}
                onClick={() => onPick(k)}
                className="flex h-8 cursor-pointer items-center gap-2 rounded-[7px] pr-2 pl-2 text-ink outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-surface-2"
              >
                <HugeiconsIcon icon={KIND_ICON[k]} aria-hidden size={14} strokeWidth={1.75} className={KIND_INK[k]} />
                <span className="flex-1">{KIND_LABEL[k]}</span>
                <HugeiconsIcon icon={Tick02Icon} aria-hidden size={14} strokeWidth={2} className={cx('ml-4', k !== kind && 'invisible')} />
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
