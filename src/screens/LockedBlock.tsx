import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useId, useState } from 'react';
import { inForce, type Decision } from '../../shared/decision-schema.ts';
import type { SnapshotNote } from '../../shared/types.ts';
import { membersOf } from '../../shared/ydoc.ts';
import { LockGlyph, lockedLine, scopeOf } from '../canvas/LockPanel.tsx';
import { useProfile } from '../lib/profile.ts';
import { go } from '../lib/router.ts';
import { useStore } from '../store.ts';
import { Badge } from '../ui/Badge.tsx';

/** Show decisions affecting the session first, with the full board list available. */
export function LockedBlock({ boardId, seen, cards }: { boardId: string; seen: Map<string, string> | null; cards: SnapshotNote[] | null }) {
  const all = useStore((s) => s.decisions);
  const sections = useStore((s) => s.sections);
  const boardCards = useStore((s) => s.cards);
  const me = useProfile((s) => s.profile?.userId);
  const [expanded, setExpanded] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const listId = useId();
  const restId = useId();

  const live = inForce(all);
  if (!live.length) return null;
  const noteIds = new Set(cards?.map(({ id }) => id));
  const selectedCards = boardCards.filter((card) => noteIds.has(card.id));
  const sectionIds = new Set(sections.filter((section) => membersOf(section, selectedCards).length > 0).map(({ id }) => id));
  const relevant = cards === null ? live : live.filter((decision) => {
    const { sectionId } = scopeOf(decision, sections, all);
    return !sectionId || sectionIds.has(sectionId) || decision.sourceNoteIds.some((id) => noteIds.has(id));
  });
  const rest = live.filter((decision) => !relevant.includes(decision));
  const isNew = (d: Decision) => Boolean(seen && seen.get(d.id) !== 'locked');
  const changedBy = seen
    ? [
        ...live.filter(isNew).map((d) => (d.lockedBy === me ? 'you' : d.lockedByName)),
        ...all.filter((d) => d.status === 'reopened' && seen.get(d.id) === 'locked').map((d) => (d.reopenedBy === me ? 'you' : (d.reopenedByName ?? 'someone'))),
      ]
    : [];
  const names = [...new Set(changedBy)];

  const viewOnBoard = (d: Decision) => {
    const scope = scopeOf(d, sections, all);
    const ids = scope.sectionId ? [scope.sectionId] : d.sourceNoteIds;
    useStore.setState({ reveal: ids.length ? ids : undefined });
    go({ name: 'board', boardId });
  };

  const renderList = (decisions: Decision[]) => (
    <ul className="flex flex-col gap-3">
      {decisions.map((d) => {
        const scope = scopeOf(d, sections, all);
        return (
          <li key={d.id} className="flex items-start gap-2">
            <span className="mt-0.5 text-ink">
              <LockGlyph className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-snug text-ink [overflow-wrap:anywhere]">{d.text}</p>
              {d.reasons && <p className="mt-0.5 text-[12px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{d.reasons}</p>}
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[12px]">
                <p className="text-ink-3">
                  {lockedLine(d, me)} {'·'} {scope.sectionId ? `Section: ${scope.label}` : 'Whole problem'}
                </p>
                <button type="button" onClick={() => viewOnBoard(d)} className="font-medium text-ink underline-offset-2 hover:underline">
                  View on board
                </button>
              </div>
            </div>
            {isNew(d) && <Badge>New</Badge>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="flex min-h-6 items-center gap-1.5 rounded-sm text-[14px] font-semibold text-ink hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {cards === null ? 'Locked decisions' : 'Locked decisions that affect these cards'}
        <span className="font-normal text-ink-3 tabular-nums">{relevant.length}</span>
        <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={16} strokeWidth={1.75} className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`} />
      </button>

      <div id={listId} hidden={!expanded} className="mt-2">
        {names.length > 0 && (
          <p className="mb-2 text-[12px] text-ink-2" aria-live="polite">
            Changed since you started, by {names.join(', ')}.
          </p>
        )}
        {expanded && (
          <>
            {renderList(relevant)}
            {rest.length > 0 && (
              <>
                <button
                  type="button"
                  aria-expanded={showRest}
                  aria-controls={restId}
                  onClick={() => setShowRest((value) => !value)}
                  className="mt-2 rounded-sm text-[13px] font-medium text-ink-2 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {showRest ? 'Hide' : 'Show'} {rest.length} other locked {rest.length === 1 ? 'decision' : 'decisions'} on this board
                </button>
                <div id={restId} hidden={!showRest} className="mt-2">{renderList(rest)}</div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
