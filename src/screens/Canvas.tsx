import { AiChat02Icon, ArrowLeft01Icon, Cancel01Icon, MinimizeScreenIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Exploration } from '../../shared/types.ts';
import { AgentChat, ChatTurn, useAgentTranscript } from '../canvas/AgentChat.tsx';
import { RunArea } from '../canvas/AgentPanel.tsx';
import { ChatContextList, useChatContext } from '../canvas/ChatContext.tsx';
import { SidebarRail } from '../canvas/Dock.tsx';
import { closeAgent, discardRun, openAgent, setCanvasDraft, useAgent } from '../lib/agent.ts';
import { ApiError, api } from '../lib/api.ts';
import { useConversation } from '../lib/conversation.ts';
import { go } from '../lib/router.ts';
import { refreshSessions, useSessionCards } from '../lib/sessions.ts';
import { animateSidebar } from '../lib/sidebar-motion.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import { isEmptyReport } from '../../shared/report-schema.ts';
import { DraftSheet } from './DraftSheet.tsx';
import { MeetingSheet } from './MeetingSheet.tsx';
import { SelectedCardsBar } from '../canvas/SelectedCardsBar.tsx';
import { NewSessionButton, SessionHeading } from '../canvas/SessionName.tsx';

const HEADER_ICON_BUTTON = 'pressable key-quiet flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50';

function minimiseToSidebar(boardId: string) {
  animateSidebar(() => {
    openAgent();
    go({ name: 'board', boardId });
  });
}
/** The private canvas (Build PRD 11). Everything here is served only to its owner (PC-8). */
export function Canvas({ boardId, explorationId, initialExploration, reviewReport = false }: { boardId: string; explorationId: string; initialExploration?: Exploration; reviewReport?: boolean }) {
  const [ex, setEx] = useState<Exploration | null>(() => initialExploration ?? null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  const load = useCallback(() => {
    api
      .exploration(explorationId)
      .then((result) => {
        if (result.boardId !== boardId) throw new ApiError('This private session belongs to a different board.', 404);
        setEx(result);
      })
      .catch((e) => setError({ status: e instanceof ApiError ? e.status : 0, message: e instanceof Error ? e.message : 'Could not load.' }));
  }, [boardId, explorationId]);
  useEffect(() => {
    if (!initialExploration) load();
  }, [initialExploration, load]);

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-surface px-8 text-center">
        <p className="max-w-[420px] text-ink-2">
          {error.status === 404 ? 'This private session belongs to someone else, or no longer exists. You will see its report on the board once they approve it.' : error.message}
        </p>
        <Button onClick={() => go({ name: 'board', boardId })}>Back to the board</Button>
      </div>
    );
  }
  if (!ex) {
    return (
      <p role="status" className="flex flex-1 items-center justify-center bg-surface text-ink-3">
        Opening your session…
      </p>
    );
  }
  return (
    <div className={cx('flex min-h-0 flex-1 bg-surface', initialExploration ? 'sidebar-handoff' : 'screen-enter')}>
      <SidebarRail
        tab="agent"
        onSelect={(tab) => {
          if (tab === 'agent') {
            minimiseToSidebar(boardId);
            return;
          }
          useAgent.setState({ open: false });
          useStore.setState({ dock: tab, dockOpen: true });
          go({ name: 'board', boardId });
        }}
      />
      <CanvasView boardId={boardId} ex={ex} setEx={setEx} reviewReport={reviewReport} />
    </div>
  );
}

function CanvasView({ boardId, ex, setEx, reviewReport }: { boardId: string; ex: Exploration; setEx: (fn: (e: Exploration | null) => Exploration | null) => void; reviewReport: boolean }) {
  const deciding = ex.kind === 'decide';
  const sessionCards = useSessionCards(ex.snapshot);
  const selectedCards = ex.snapshot.reservedNoteIds ? sessionCards : null;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | undefined>();
  const draftInFlight = useRef(false);
  const autoReview = useRef(reviewReport);
  const chatPending = useConversation((s) => s.pending?.explorationId === ex.id);
  const currentRun = useAgent((s) => s.run);
  const run = currentRun?.explorationId === ex.id ? currentRun : null;
  const transcript = useAgentTranscript(ex, setEx, chatPending);
  const agentBusy = run?.status === 'running' || transcript.busy;
  const context = useChatContext(boardId, ex, setEx);
  const contextList = <ChatContextList ex={ex} setEx={setEx} adding={context.adding} />;

  useEffect(() => {
    if (!deciding && ex.status === 'open' && !ex.readOnly) useAgent.setState({ activeCanvasId: ex.id });
  }, [deciding, ex.id, ex.status, ex.readOnly]);

  const makeReport = useCallback(async () => {
    if (draftInFlight.current) return;
    draftInFlight.current = true;
    setDrafting(true);
    setDraftError(undefined);
    try {
      const r = await api.makeReport(ex.id);
      setEx((e) => e?.id === ex.id ? {
        ...e,
        draft: { id: r.reportId, explorationId: ex.id, status: 'draft', body: r.body, selectedNotes: r.selectedNotes, createdAt: r.createdAt },
      } : e);
    } catch (e) {
      setDraftError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      draftInFlight.current = false;
      setDrafting(false);
    }
  }, [ex.id, setEx]);

  // An empty draft ("Nothing explored yet") is replaced as soon as there is a conversation to report on.
  const staleEmpty = Boolean(ex.draft && isEmptyReport(ex.draft.body) && ex.messages.some((m) => m.role === 'assistant'));
  // A later conversation turn makes any previous draft stale. Regenerate only on request.
  const lastTalk = ex.messages.reduce((t, m) => Math.max(t, m.at), 0);
  const outdated = Boolean(ex.draft && lastTalk > ex.draft.createdAt);
  const current = Boolean(ex.draft && !staleEmpty && !outdated);
  const hasConversation = ex.messages.some((m) => m.role === 'user') && ex.messages.some((m) => m.role === 'assistant');
  const onMakeReport = useCallback((refreshUnedited = false) => {
    setDraftError(undefined);
    setSheetOpen(true);
    if (!ex.draft || staleEmpty || outdated || (refreshUnedited && !ex.draft.editedAt)) void makeReport();
  }, [ex.draft, staleEmpty, outdated, makeReport]);

  useEffect(() => {
    if (deciding || !autoReview.current || agentBusy || chatPending || ex.readOnly || ex.status !== 'open') return;
    autoReview.current = false;
    if (hasConversation || ex.draft) onMakeReport(true);
  }, [deciding, agentBusy, chatPending, ex.readOnly, ex.status, hasConversation, ex.draft, onMakeReport]);

  const clearActiveCanvas = () => {
    if (run) discardRun();
    setCanvasDraft(ex.id, '');
    if (useAgent.getState().activeCanvasId === ex.id) useAgent.setState({ activeCanvasId: null });
  };

  const closeCanvas = () => {
    closeAgent();
    useStore.setState({ dock: 'board' });
    go({ name: 'board', boardId });
  };

  if (ex.readOnly || (ex.status === 'closed' && !ex.decisionId)) return <SavedCanvas boardId={boardId} ex={ex} />;

  if (ex.status === 'closed') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <p className="text-ink-2">{ex.decisionId ? 'Decision locked' : 'This session is closed. If you approved a report, it is on the board.'}</p>
        {ex.decisionId && (
          <>
            <p className="max-w-lg">{ex.decisionDraft?.text}</p>
            <Button onClick={() => go({ name: 'decision', boardId, decisionId: ex.decisionId! })}>View decision</Button>
          </>
        )}
        <Button onClick={() => go({ name: 'board', boardId })}>Back to the board</Button>
      </div>
    );
  }

  return (
    <div className="agent-expanded-panel flex min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between gap-4 ps-4 pe-2">
        {/* Outside a decision chat the title leads the session brief below, so the header just says where you are. */}
        {deciding ? (
          <SessionHeading as="h1" boardId={boardId} explorationId={ex.id} initialName={ex.name ?? null} editable />
        ) : (
          <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-ink-2">
            <HugeiconsIcon icon={AiChat02Icon} aria-hidden size={16} className="shrink-0" />
            Private session
          </p>
        )}
        <div className="flex shrink-0 items-center gap-1">
          <p className="me-2 text-[13px] text-ink-3">{deciding ? 'Your chat and draft are private. Locking shares your decision with the board.' : 'Only you see this until you apply a plan or approve a report.'}</p>
          {!deciding && (
            <NewSessionButton
              boardId={boardId}
              currentId={ex.id}
              busy={agentBusy || drafting || chatPending}
              onShown={(id) => { if (id !== ex.id) go({ name: 'canvas', boardId, explorationId: id }); }}
              className={HEADER_ICON_BUTTON}
            />
          )}
          <Tooltip label="Minimise Agent chat">
            <button type="button" className={HEADER_ICON_BUTTON} aria-label="Minimise Agent chat" onClick={() => minimiseToSidebar(boardId)}>
              <HugeiconsIcon icon={MinimizeScreenIcon} aria-hidden size={24} strokeWidth={2} className="shrink-0" />
            </button>
          </Tooltip>
          <Tooltip label="Close session">
            <button type="button" className={HEADER_ICON_BUTTON} aria-label="Close session" onClick={closeCanvas}>
              <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={24} strokeWidth={2} className="shrink-0" />
            </button>
          </Tooltip>
        </div>
      </header>
      <DraftSheet
        boardId={boardId}
        ex={ex}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        drafting={drafting}
        error={draftError}
        onRegenerate={() => void makeReport()}
        onApproved={clearActiveCanvas}
        onSaved={(id, body, editedAt) => setEx((e) => (e?.draft?.id === id ? { ...e, draft: { ...e.draft, body, editedAt } } : e))}
      />
      {!deciding && (
        <MeetingSheet
          viewCentre={() => ({ x: 0, y: 0 })}
          onPlaced={(ids) => {
            useStore.setState({ reveal: ids });
            go({ name: 'board', boardId });
          }}
        />
      )}

      <div className="flex min-h-0 flex-1">
        <section aria-label="Chat with the AI" className="flex min-w-0 flex-1 flex-col">
          {!deciding && (
            <SelectedCardsBar
              explorationId={ex.id}
              cards={selectedCards}
              title={<SessionHeading as="h1" variant="title" boardId={boardId} explorationId={ex.id} initialName={ex.name ?? null} editable />}
            />
          )}
          <AgentChat
            boardId={boardId}
            ex={ex}
            setEx={setEx}
            run={run}
            runReply={run && <RunArea boardId={boardId} run={run} />}
            busy={agentBusy || drafting}
            onRequestReport={deciding ? undefined : () => onMakeReport(true)}
            context={context}
            intro={deciding && (
                  <section aria-label="What the AI was given" className="flex flex-col gap-2">
                    <h2 className="text-[13px] font-semibold">What the AI was given</h2>
                    <ul className="flex flex-wrap gap-2">
                      {ex.snapshot.reports?.map(({ id, body }) => (
                        <li key={id} className="rounded-full border border-line px-3 py-1 text-[13px]">{body.title}</li>
                      ))}
                    </ul>
                  </section>
            )}
            footer={(
              <>
                {transcript.error && <p role="alert" className="text-[13px] text-danger">{transcript.error} <Button size="sm" onClick={transcript.retry}>Retry</Button></p>}
              </>
            )}
          />
        </section>
        {deciding ? <DecisionDraftPanel boardId={boardId} ex={ex} setEx={setEx} autoDraft={reviewReport} chatBusy={chatPending || agentBusy} contextList={contextList} /> : <aside className="flex w-80 shrink-0 flex-col gap-6 overflow-y-auto px-5 py-4" aria-label="Context and findings">
          {contextList}
          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h2 id="findings-heading" className="text-[13px] font-semibold">Findings</h2>
            <Button variant="primary" className="w-full" onClick={() => onMakeReport()} disabled={drafting || chatPending || agentBusy || (!ex.draft && !hasConversation)}>
              {drafting ? 'Drafting…' : current ? 'Review draft' : 'Make report'}
            </Button>
            {drafting && !ex.draft ? (
              <p role="status" className="text-[13px] text-ink-2">
                The AI is drafting the report…
              </p>
            ) : ex.draft ? (
              <div className="flex flex-col gap-3">
                <ul className="flex flex-col gap-2">
                  {ex.draft.body.findings.map((f, i) => (
                    <li key={i} className="text-[13px] leading-relaxed">
                      <p className="text-ink">{f.text}</p>
                      <p className="mt-1 text-ink-2">
                        <span className="font-medium text-ink-3">Reason: </span>
                        {f.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-[13px] leading-relaxed text-ink-2">
                {hasConversation ? 'Make a report to turn this conversation into findings you can review.' : 'Ask the agent something first. The report is written from that conversation.'}
              </p>
            )}
          </div>
        </aside>}
      </div>
    </div>
  );
}

function DecisionDraftPanel({ boardId, ex, setEx, autoDraft, chatBusy, contextList }: {
  boardId: string;
  ex: Exploration;
  setEx: (fn: (e: Exploration | null) => Exploration | null) => void;
  autoDraft: boolean;
  chatBusy: boolean;
  contextList: ReactNode;
}) {
  const [draft, setDraft] = useState(ex.decisionDraft);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const autoStarted = useRef(false);
  const generate = useCallback(async () => {
    setWorking(true);
    setError('');
    try {
      const result = await api.draftDecision(ex.id);
      setDraft(result);
      setEx((current) => current?.id === ex.id ? { ...current, decisionDraft: result } : current);
      void refreshSessions(boardId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not draft a decision.');
    } finally {
      setWorking(false);
    }
  }, [boardId, ex.id, setEx]);

  useEffect(() => {
    if (!autoDraft || autoStarted.current || ex.decisionDraft) return;
    autoStarted.current = true;
    void generate();
  }, [autoDraft, ex.decisionDraft, generate]);

  const lock = async () => {
    if (!draft?.text.trim()) return;
    setWorking(true);
    setError('');
    try {
      const { decisionId } = await api.lockSessionDecision(ex.id, draft);
      void refreshSessions(boardId);
      go({ name: 'decision', boardId, decisionId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not lock the decision.');
      setWorking(false);
    }
  };

  return (
    <aside aria-label="Context and decision draft" className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto px-5 py-4">
      {contextList}
      <h2 className="mt-3 border-t border-line pt-5 text-[13px] font-semibold">Decision draft</h2>
      {!draft && <Button variant="primary" disabled={working || chatBusy} onClick={() => void generate()}>{working ? 'Drafting decision…' : 'Draft decision'}</Button>}
      {draft && (
        <>
          <label className="flex flex-col gap-1 text-[13px]">
            Decision
            <textarea className="rounded-md border border-line p-2" rows={4} maxLength={300} value={draft.text} disabled={working} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[13px]">
            Reasons
            <textarea className="rounded-md border border-line p-2" rows={5} maxLength={500} value={draft.reasons} disabled={working} onChange={(e) => setDraft({ ...draft, reasons: e.target.value })} />
          </label>
          <Button variant="primary" disabled={working || chatBusy || !draft.text.trim()} onClick={() => void lock()}>
            {working ? 'Locking decision…' : 'Lock decision'}
          </Button>
          {/* Fix list 3.3: the draft is written from every report in the session. Say which. */}
          {ex.snapshot.reports?.length ? (
            <section aria-label="Reports this draft drew from" className="flex flex-col gap-1.5 border-t border-line pt-3">
              <h3 className="text-[12px] font-medium text-ink-3">Drawn from {ex.snapshot.reports.length} {ex.snapshot.reports.length === 1 ? 'report' : 'reports'}</h3>
              <ul className="flex flex-col gap-1">
                {ex.snapshot.reports.map(({ id, body }) => (
                  <li key={id}>
                    <button type="button" onClick={() => go({ name: 'report', boardId, reportId: id })} className="text-start text-[13px] text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
                      {body.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    </aside>
  );
}

/** The finished example's scripted chats, opened by anyone on the board. Nothing here can be changed. */
function SavedCanvas({ boardId, ex }: { boardId: string; ex: Exploration }) {
  const report = useStore((s) => s.reports.find((r) => r.explorationId === ex.id));
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between gap-4 ps-4 pe-2">
        <div className="flex min-w-0 items-center gap-4">
          <Tooltip label="Back to board">
            <Button variant="ghost" size="sm" className="w-8 px-0" aria-label="Back to board" onClick={() => go({ name: 'board', boardId })}>
              <HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden size={18} strokeWidth={1.75} className="size-[18px] shrink-0" />
            </Button>
          </Tooltip>
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: ex.ownerColor }} />
            <h1 className="truncate text-[15px] font-semibold">{ex.name || (ex.readOnly ? `${ex.ownerName}'s private session` : 'Private session')}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-ink-3">{ex.readOnly ? 'Part of the finished example. Read only.' : 'Closed session'}</p>
          {report && (
            <Button variant="primary" onClick={() => go({ name: 'report', boardId, reportId: report.id })}>
              Read the report
            </Button>
          )}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <section aria-label={`${ex.ownerName}'s chat with the AI`} className="flex min-w-0 flex-1 flex-col">
          <ScrollArea className="flex-1" label="Conversation">
            <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 py-4 text-[15px] leading-relaxed">
              {ex.messages.map((m) => (
                <ChatTurn key={m.id} message={m} author={ex.ownerName} />
              ))}
              {report && <p className="text-[13px] text-ink-3">{ex.ownerName} made the report and approved it for the board.</p>}
            </div>
          </ScrollArea>
        </section>
        <aside className="w-80 shrink-0 overflow-y-auto px-5 py-4" aria-label="Findings">
          <section aria-labelledby="findings-heading">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="findings-heading" className="text-[13px] font-semibold">
                Findings
              </h2>
            </div>
            <ul className="flex flex-col gap-2">
              {report?.body.findings.map((f, i) => (
                <li key={i} className="text-[13px] leading-relaxed">
                  <p className="text-ink">{f.text}</p>
                  <p className="mt-1 text-ink-2">
                    <span className="font-medium text-ink-3">Reason: </span>
                    {f.reason}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
