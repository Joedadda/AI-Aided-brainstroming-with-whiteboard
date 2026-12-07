import { useEffect, useState } from 'react';
import type { ContextChip } from '../../shared/types.ts';
import { api, ApiError } from '../lib/api.ts';
import { buildSession, openSheet, resumeDraft } from '../lib/meeting.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';

// Meeting addendum 3.2: the owner's part of a meeting chip. Adding a meeting is in ContextComposer.tsx (6 Dec).

const STAGE: Record<string, string> = { reading: 'Reading the meeting…', drafting: 'Drafting the session…', checking: 'Checking the draft…' };

type Info = Awaited<ReturnType<typeof api.meeting>> | 'missing' | null;

/** The owner's view of a meeting chip: build, progress, review, "Session built, N notes". */
export function MeetingChipOwner({ chip }: { chip: ContextChip }) {
  const sourceId = chip.sourceId;
  const build = useStore((s) => (sourceId ? s.meetingBuilds[sourceId] : undefined));
  const tick = useStore((s) => s.meetingTick);
  const [info, setInfo] = useState<Info>(null);

  useEffect(() => {
    if (!sourceId || chip.status !== 'ready') return;
    let live = true;
    api
      .meeting(sourceId)
      .then((r) => live && setInfo(r))
      .catch((e) => live && setInfo(e instanceof ApiError && e.status === 404 ? 'missing' : null));
    return () => {
      live = false;
    };
  }, [sourceId, chip.status, tick, build?.status]);

  if (!sourceId || chip.status !== 'ready') return null;
  if (info === 'missing') return <p className="text-[12px] text-ink-3">The meeting text was removed, so a session cannot be built from it.</p>;

  if (build?.status === 'building')
    return (
      <p role="status" className="flex items-center gap-2 text-[12px] font-medium text-ai">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-ai" />
        {chip.type !== 'meeting' && build.stage === 'reading' ? 'Reading the sources…' : STAGE[build.stage]}
      </p>
    );
  if (build?.status === 'error')
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p role="alert" className="text-[12px] leading-relaxed text-danger">
          {build.error}
        </p>
        <Button size="sm" className="h-7" onClick={() => void buildSession(sourceId, chip.id)}>
          Try again
        </Button>
      </div>
    );
  if (build?.status === 'ready')
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ai">Draft ready</span>
        <Button size="sm" variant="primary" className="h-7" onClick={() => openSheet(sourceId, chip.id)}>
          Review
        </Button>
      </div>
    );

  const waiting = info && info.latestDraft?.status === 'draft' ? info.latestDraft : null;
  const built = info ? info.builtNotes : 0;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {waiting ? (
        <>
          <span className="text-[12px] text-ink-2">A draft is waiting for you</span>
          <Button size="sm" variant="primary" className="h-7" onClick={() => void resumeDraft(sourceId, chip.id, waiting.id)}>
            Review
          </Button>
        </>
      ) : (
        <>
          <span className="text-[12px] text-ink-2">{built > 0 ? `Session built, ${built} ${built === 1 ? 'note' : 'notes'}` : 'Turn it into notes and sections'}</span>
          <Button size="sm" variant="primary" className="h-7" onClick={() => void buildSession(sourceId, chip.id)}>
            {built > 0 ? 'Build again' : 'Build a session'}
          </Button>
        </>
      )}
    </div>
  );
}
