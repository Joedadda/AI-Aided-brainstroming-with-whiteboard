import { Add01Icon, ArrowDown01Icon, ArrowUp02Icon, Loading03Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Menu } from '@base-ui/react/menu';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { guessKind, KIND_CHECK_MIN, KIND_LABEL, type ContextKind } from '../../shared/context-kind.ts';
import { api, ApiError } from '../lib/api.ts';
import { board } from '../lib/board.ts';
import { prepareImage } from '../lib/context-image.ts';
import { readChipPeople } from '../lib/key-people.ts';
import { buildSession } from '../lib/meeting.ts';
import { Button } from '../ui/Button.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import { KIND_ICON, KIND_INK } from './ContextIcon.tsx';

/*
  The one Context box (user, 6 Dec). It takes a link, pasted text or a meeting. A label above the
  box says which kind the app thinks it is, in that kind's colour and icon, and the person can change
  it. Clear cases are settled by rules as they type (shared/context-kind.ts); long text the rules
  cannot place is asked of the AI once, after a short pause. When the app thinks it is a meeting, a
  small question opens under the send button: a meeting is the one kind that builds notes, so it is
  never assumed.
*/

const MEETING_MAX = 200_000;
const TEXT_MAX = 20_000;
const CHECK_DELAY = 600;
const KINDS: ContextKind[] = ['text', 'link', 'meeting'];
const isLink = (v: string) => /^https?:\/\/\S+$/i.test(v.trim());

export function ContextComposer({ boardId, onAdd }: { boardId: string; onAdd: () => void }) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [fileNote, setFileNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The kind the person picked, from the label or the question.
  const [picked, setPicked] = useState<ContextKind | null>(null);
  // The AI's answer, kept with the text it was for.
  const [checked, setChecked] = useState<{ text: string; kind: ContextKind } | null>(null);
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  // The question was answered once for this text; it does not come back by itself.
  const [askedFor, setAskedFor] = useState('');
  const [sendAfterAnswer, setSendAfterAnswer] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);

  const value = text.trim();
  const rules = useMemo(() => guessKind(value), [value]);

  const guessed: ContextKind = rules.sure ? rules.kind : checked?.text === value ? checked.kind : rules.kind;
  const kind: ContextKind = picked ?? guessed;
  const needsAnswer = !picked && kind === 'meeting';

  // Ask the AI only for long text the rules cannot place, once per text, after typing pauses.
  useEffect(() => {
    if (picked || rules.sure || value.length < KIND_CHECK_MIN || checked?.text === value) return;
    let live = true;
    const t = setTimeout(() => {
      setChecking(true);
      api
        .contextKind(boardId, value)
        .then((r) => live && setChecked({ text: value, kind: r.kind }))
        // No answer: it stays Text, and the person can still change the label.
        .catch(() => live && setChecked({ text: value, kind: 'text' }))
        .finally(() => live && setChecking(false));
    }, CHECK_DELAY);
    return () => {
      live = false;
      clearTimeout(t);
      setChecking(false);
    };
  }, [boardId, value, picked, rules.sure, checked?.text]);

  // When it starts to look like a meeting, ask. Not again for the same text once answered or closed.
  useEffect(() => {
    if (needsAnswer && askedFor !== value) setAsking(true);
    if (!needsAnswer) setAsking(false);
  }, [needsAnswer, value, askedFor]);

  const reset = () => {
    setText('');
    setName('');
    setFileNote('');
    setPicked(null);
    setChecked(null);
    setAsking(false);
    setAskedFor('');
    setSendAfterAnswer(false);
  };

  const pick = (k: ContextKind) => {
    setPicked(k);
    setAsking(false);
    setAskedFor(value);
  };

  // Escape or Not now: closed for this text, and the label stays a guess. Sending asks again.
  const closeQuestion = () => {
    setAsking(false);
    setAskedFor(value);
    setSendAfterAnswer(false);
  };

  const answer = (meeting: boolean) => {
    pick(meeting ? 'meeting' : 'text');
    if (sendAfterAnswer) {
      setSendAfterAnswer(false);
      void send(meeting ? 'meeting' : 'text');
    } else {
      requestAnimationFrame(() => document.getElementById(meeting ? 'meeting-name' : 'add-context')?.focus());
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MEETING_MAX * 3) return setFileNote('That file is too large. Paste a shorter part of it.');
    const t = await f.text();
    setText(t.slice(0, MEETING_MAX));
    if (!name.trim()) setName(f.name.replace(/\.[^.]+$/, '').slice(0, 80));
    setFileNote(t.length > MEETING_MAX ? 'The file is long. Only the first 200,000 characters are in the box.' : '');
    setError('');
  };

  const addFiles = async (files: File[]) => {
    if (busy || !files.length) return;
    setError('');
    if (files.length > 4) return setError('Add up to four images at once.');
    const supported = (f: File) => /\.(pdf|txt|md|vtt|srt)$/i.test(f.name) || ['image/png','image/jpeg','image/webp'].includes(f.type);
    if (!files.every(supported)) return setError('Choose PDF, TXT, MD, VTT, SRT, PNG, JPEG or WebP.');
    if (files.length > 1 && files.some(f => !f.type.startsWith('image/'))) return setError('Choose one document or up to four images.');
    setBusy(true);
    try {
      for (const file of files) {
        if (/\.pdf$/i.test(file.name)) {
          if (file.size > 10*1024*1024) throw new Error('Choose a PDF smaller than 10 MB.');
          const {text: extracted} = await api.pdfText(boardId, file.slice(0,file.size,'application/pdf'));
          const id = board.addChip('text', extracted.slice(0,TEXT_MAX));
          onAdd();
          try {
            const r = await api.context(boardId,'text',extracted.slice(0,TEXT_MAX));
            board.updateChip(id,{title:file.name,summary:r.summary,fullText:extracted,status:r.status,people:r.people});
          } catch (e) { board.dropChip(id); throw e; }
        } else if (file.type.startsWith('image/')) {
          const id = board.addChip('image',file.name);
          onAdd();
          try {
            const result = await api.uploadImage(boardId,await prepareImage(file));
            board.updateChip(id,{...result,status:'ready'});
          } catch (e) {
            board.updateChip(id, {status:'error', message:e instanceof Error ? e.message : 'Could not read this image. Try a smaller one.'});
          }
        } else await onFile(file);
      }
    } catch (e) {setError(e instanceof Error ? e.message : 'Could not read the file.');}
    finally {setBusy(false);}
  };

  const send = async (as: ContextKind) => {
    if (!value || busy) return;
    setError('');
    if (as === 'meeting') {
      setBusy(true);
      const meetingName = name.trim();
      const chipId = board.addChip('meeting', meetingName);
      onAdd();
      try {
        const r = await api.addMeeting(boardId, value, meetingName || undefined);
        board.updateChip(chipId, { title: r.title, summary: r.summary, status: 'ready', sourceId: r.sourceId, sourceName: meetingName, fullText: r.text });
        void readChipPeople(boardId, chipId, r.text);
        reset();
        void buildSession(r.sourceId, chipId);
      } catch (err) {
        // The text stays in the box, so nothing is lost.
        board.dropChip(chipId);
        setError(err instanceof ApiError || err instanceof Error ? err.message : 'The meeting could not be added. Try again.');
      } finally {
        setBusy(false);
      }
      return;
    }
    const type = as === 'link' && isLink(value) ? 'link' : 'text';
    const v = type === 'text' ? value.slice(0, TEXT_MAX) : value;
    const id = board.addChip(type, v);
    reset();
    onAdd();
    try {
      const r = await api.context(boardId, type, v);
      board.updateChip(id, r.status === 'ready' ? { title: r.title, summary: r.summary, status: 'ready', people: r.people ?? [], ...(r.fullText ? {fullText:r.fullText} : {}) } : { status: 'error', message: r.message ?? "The page could not be read. Paste the page's text instead." });
    } catch (err) {
      board.updateChip(id, { status: 'error', message: err instanceof Error ? err.message : 'The AI could not summarise this. Try again.' });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value || busy) return;
    // A guessed meeting is confirmed first; the answer then sends.
    if (needsAnswer) {
      setSendAfterAnswer(true);
      setAsking(true);
      requestAnimationFrame(() => yesRef.current?.focus());
      return;
    }
    void send(kind);
  };

  const tooLongForText = kind === 'text' && value.length > TEXT_MAX;
  const help = fileNote
    ? fileNote
    : !value
      ? 'Paste a link, notes or a meeting transcript. Everyone on the board can read it, and the AI uses it.'
      : kind === 'meeting'
        ? 'The AI drafts notes and decisions for you to review. Nothing goes on the board until you add it. Everyone on the board can read the meeting text.'
        : kind === 'link'
          ? 'The AI reads the page and writes a short summary. Everyone on the board sees it.'
          : tooLongForText
            ? 'Only the first 20,000 characters are kept as text. If this is a meeting, change the kind to Meeting.'
            : 'The AI writes a short summary. Everyone on the board sees it.';

  return (
    <form onDragOver={e => {if(e.dataTransfer.types.includes('Files')) e.preventDefault();}} onDrop={e => {if(e.dataTransfer.files.length){e.preventDefault(); void addFiles(Array.from(e.dataTransfer.files));}}} onPaste={e => {if(e.clipboardData.files.length){e.preventDefault(); void addFiles(Array.from(e.clipboardData.files));}}} onSubmit={submit} className="flex flex-col gap-2" aria-busy={busy}>
      {/* User, 6 Dec: the title is the kind. Empty box: "Add context". With text: the kind's icon, name and
          a chevron, in its colour, which opens the menu to change it. The box keeps "Add context" as its name. */}
      <div className="flex min-h-7 items-center">
        <label htmlFor="add-context" className={cx('text-[13px] font-semibold', value && 'sr-only')}>
          Add context
        </label>
        {value && <KindLabel kind={kind} picked={Boolean(picked)} checking={checking && !picked} canLink={isLink(value)} onPick={pick} onImage={() => fileRef.current?.click()} />}
      </div>
      <div className="relative">
        <div className="rounded-md border border-line-strong bg-surface focus-within:border-ink-3 keys:focus-within:outline-2 keys:focus-within:outline-offset-2 keys:focus-within:outline-accent">
          <textarea
            id="add-context"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileNote('');
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
              if (e.key === 'Escape' && asking) closeQuestion();
            }}
            rows={2}
            maxLength={MEETING_MAX}
            placeholder="Paste a link, notes or a meeting transcript"
            aria-describedby="context-help"
            className="block max-h-[140px] min-h-[46px] w-full resize-none overflow-y-auto [field-sizing:content] bg-transparent px-2.5 pt-2 text-[13px] leading-snug outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          <div className="flex items-center justify-between p-1.5">
            <input
              ref={fileRef}
              type="file"
              multiple accept=".pdf,.txt,.md,.vtt,.srt,image/png,image/jpeg,image/webp,text/plain,text/markdown,text/vtt"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                void addFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
            <Tooltip label="Upload a document or image">
              <button
                type="button"
                aria-label="Upload a file"
                onClick={() => fileRef.current?.click()}
                className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-2 hover:bg-surface-2 hover:text-ink"
              >
                <HugeiconsIcon icon={Add01Icon} aria-hidden size={16} strokeWidth={2} />
              </button>
            </Tooltip>
            <Tooltip label={kind === 'meeting' && picked ? 'Add and build notes (Ctrl+Enter)' : 'Add (Ctrl+Enter)'}>
              <button
                type="submit"
                aria-label={kind === 'meeting' && picked ? 'Add and build notes' : 'Add'}
                disabled={!value || busy}
                className="pressable key-primary flex size-8 items-center justify-center rounded-[8px] bg-action text-white hover:bg-action-hover disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-3"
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
              Is this from a meeting?
            </p>
            <p className="text-[12px] leading-relaxed text-ink-2">Yes turns it into notes and sections for you to review. No adds it as text.</p>
            <div className="flex gap-1.5">
              <Button ref={yesRef} size="sm" variant="primary" onClick={() => answer(true)}>
                Yes, a meeting
              </Button>
              <Button size="sm" variant="ghost" onClick={() => answer(false)}>
                No
              </Button>
            </div>
          </div>
        )}
      </div>
      {kind === 'meeting' && value && (
        <>
          <label htmlFor="meeting-name" className="sr-only">
            Meeting name (optional)
          </label>
          <input
            id="meeting-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Meeting name (optional)"
            className="h-8 min-w-0 rounded-md border border-line-strong bg-surface px-2.5 text-[13px] placeholder:text-ink-3 focus-visible:border-ink-3"
          />
        </>
      )}
      <p id="context-help" role="status" className="text-[12px] leading-relaxed text-ink-3">
        {busy ? 'Adding context…' : help}
      </p>
      {error && (
        <p role="alert" className="text-[12px] leading-relaxed text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** The kind as the box's title: icon, name and chevron in the kind's colour, and a menu to change it. */
function KindLabel({ kind, picked, checking, canLink, onPick, onImage }: { onImage: () => void; kind: ContextKind; picked: boolean; checking: boolean; canLink: boolean; onPick: (k: ContextKind) => void }) {
  const said = picked ? 'You chose this kind.' : checking ? 'Checking what kind this is.' : 'The app guessed this kind. Change it if it is wrong.';
  return (
    <Menu.Root>
      <Tooltip label={said}>
        <Menu.Trigger
          aria-label={`Kind: ${KIND_LABEL[kind]}. ${said}`}
          className={cx('-mx-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-1 text-[13px] font-semibold underline-offset-2 outline-none hover:underline data-[popup-open]:underline keys:focus-visible:outline-2 keys:focus-visible:outline-accent', KIND_INK[kind])}
        >
          <HugeiconsIcon icon={checking ? Loading03Icon : KIND_ICON[kind]} aria-hidden size={14} strokeWidth={1.75} className={cx(checking && 'animate-spin motion-reduce:animate-none')} />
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
