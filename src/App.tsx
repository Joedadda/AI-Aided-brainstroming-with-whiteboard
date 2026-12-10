import { useEffect, useRef, useState } from 'react';
import orbitFold from './assets/orbit-fold.svg';
import orbitNote from './assets/orbit-note.svg';
import { BoardCanvas } from './canvas/BoardCanvas.tsx';
import { setAgentWorkspace } from './lib/agent.ts';
import { api } from './lib/api.ts';
import { connect, disconnect } from './lib/board.ts';
import { useProfile } from './lib/profile.ts';
import { go, useRoute } from './lib/router.ts';
import { refreshSessions } from './lib/sessions.ts';
import { Canvas } from './screens/Canvas.tsx';
import { DecisionView } from './screens/DecisionCard.tsx';
import { Home } from './screens/Home.tsx';
import { ProfileCard } from './screens/ProfileCard.tsx';
import { ReportView } from './screens/ReportView.tsx';
import { SharedPage } from './screens/Share.tsx';
import { useStore } from './store.ts';
import { Badge } from './ui/Badge.tsx';
import { Button } from './ui/Button.tsx';
import { BoardTitle, ConnectionState, ParticipantMenu, ShareLink } from './ui/BoardHeader.tsx';
import { Tooltip, TooltipProvider } from './ui/Tooltip.tsx';

export function App() {
  const route = useRoute((s) => s.route);
  const profile = useProfile((s) => s.profile);
  const [mockAI, setMockAI] = useState(false);
  useEffect(() => {
    api
      .health()
      .then((h) => setMockAI(h.mock))
      .catch(() => {});
  }, []);

  const boardId = route.name === 'home' || route.name === 'shared' ? null : route.boardId;
  const userId = profile?.userId;
  useEffect(() => setAgentWorkspace(boardId && userId ? `${userId}:${boardId}` : null), [boardId, userId]);

  // Stay connected to the board while moving between the board, a canvas and a report.
  useEffect(() => {
    if (!profile || !boardId) return;
    connect(boardId);
  }, [boardId, profile]);
  useEffect(() => () => disconnect(), []);
  useEffect(() => {
    if (!boardId) disconnect();
  }, [boardId]);

  useEffect(() => {
    if (userId && boardId) void refreshSessions(boardId);
  }, [userId, boardId, route.name]);

  const reportTitle = useStore((s) => (route.name === 'report' ? s.reports.find((r) => r.id === route.reportId)?.body.title : undefined));
  const decisionTitle = useStore((s) => route.name === 'decision'
    ? s.decisions.find((d) => d.id === route.decisionId)?.text ?? (route.decisionId === 'legacy' ? s.meta.decision?.title : undefined)
    : undefined);
  const boardTitle = useStore((s) => s.meta.title);
  // The board server refuses unknown boards: show a page that says so, not an endless "Loading".
  const notFound = useStore((s) => s.status === 'refused') && Boolean(boardId);

  // Client-side route changes reset nothing, so do it by hand: a title per view, and focus to its heading.
  const routeKey = route.name === 'home' ? 'home' : route.name === 'shared' ? route.shareId : route.name === 'board' ? 'board' : route.name === 'canvas' ? route.explorationId : route.name === 'decision' ? route.decisionId : route.reportId;
  const firstRender = useRef(true);
  useEffect(() => {
    // The shared page names itself once its version loads.
    if (route.name === 'shared') return;
    const view = notFound
      ? 'Board not found'
      : route.name === 'home' ? 'Start' : route.name === 'board' ? boardTitle || 'Untitled board' : route.name === 'canvas' ? 'Private session' : route.name === 'decision' ? (decisionTitle ?? 'Decision') : (reportTitle ?? 'Report');
    document.title = `${view} · Orbit`;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (route.name === 'board') requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-route-focus]')?.focus());
  }, [routeKey, reportTitle, decisionTitle, route.name, boardTitle, notFound]);

  // A shared version is for anyone with its link: no profile, no board, no app header.
  if (route.name === 'shared') {
    return (
      <TooltipProvider delay={400}>
        <SharedPage key={route.shareId} shareId={route.shareId} />
      </TooltipProvider>
    );
  }

  if (!profile) {
    return (
      <TooltipProvider delay={400}>
        <div className="flex h-dvh flex-col">
          <ProfileCard />
        </div>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delay={400}>
      <div className="flex h-dvh flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface ps-6 pe-5">
          <div className="flex min-w-0 items-center gap-3">
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                go({ name: 'home' });
              }}
              aria-label="Orbit home"
              className="flex h-8 shrink-0 items-center gap-2 rounded-[8px] pr-2 pl-0.5 hover:bg-surface-2"
            >
              {/* The fold is 56 px wide on the 260 px Figma note. */}
              <span aria-hidden="true" className="relative block size-7">
                <img src={orbitNote} alt="" className="block w-full" />
                <img src={orbitFold} alt="" className="absolute top-0 left-0 w-[21.54%]" />
              </span>
              <span className="text-[22px] leading-tight font-semibold tracking-tight">Orbit</span>
            </a>
            {boardId && !notFound && (
              <>
                <span aria-hidden className="h-5 w-px bg-line" />
                <BoardTitle boardId={boardId} />
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {boardId && !notFound && <ConnectionState />}
            {mockAI && (
              <Tooltip label="No AI key on the server, so the AI replies are canned. Add SARVAM_API_KEY to .env for live replies.">
                <span tabIndex={0} className="cursor-default">
                  <Badge tone="draft">Offline demo</Badge>
                </span>
              </Tooltip>
            )}
            {boardId && !notFound && <ShareLink boardId={boardId} />}
            <ParticipantMenu onBoard={Boolean(boardId && !notFound)} />
          </div>
        </header>
        {/* scroll-pt clears the report view's sticky back bar for focused elements. */}
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto scroll-pt-16">
          {notFound ? (
            <BoardNotFound />
          ) : route.name === 'home' ? (
            <Home />
          ) : route.name === 'board' ? (
            <BoardCanvas key={route.boardId} boardId={route.boardId} />
          ) : route.name === 'canvas' ? (
            <Canvas
              key={`${userId}:${route.boardId}:${route.explorationId}`}
              boardId={route.boardId}
              explorationId={route.explorationId}
              reviewReport={route.reviewReport}
              initialExploration={route.handoff?.viewerId === userId ? route.handoff?.exploration : undefined}
            />
          ) : route.name === 'decision' ? (
            <DecisionView key={route.decisionId} boardId={route.boardId} decisionId={route.decisionId} />
          ) : (
            <ReportView key={route.reportId} boardId={route.boardId} reportId={route.reportId} />
          )}
        </main>
      </div>
    </TooltipProvider>
  );
}

function BoardNotFound() {
  return (
    <div className="screen-enter flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
      <h1 className="text-[17px] font-semibold">This board was not found</h1>
      <p className="max-w-[420px] text-[14px] leading-relaxed text-ink-2">The link may be wrong, or the board was made on another computer. Ask whoever shared it to send the link again.</p>
      <Button variant="primary" onClick={() => go({ name: 'home' })}>
        Go to the start
      </Button>
    </div>
  );
}
