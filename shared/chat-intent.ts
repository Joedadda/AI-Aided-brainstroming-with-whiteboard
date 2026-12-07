/*
  Where a message typed in the Agent chat goes. Pure text checks, shared by the client and the tests.

  - Report ask: open the report draft.
  - Ideas ask: the chat answers with numbered ideas, each with Place on board.
  - Board instruction: the whiteboard agent plans the change and the person previews and applies it.
  - Anything else is a normal chat turn.

  History: until 26 Nov (commit eff317c) the sidebar sent everything except an ideas ask to the
  agent. When the sidebar and the private canvas were merged, only messages that started with
  sort, group, move, rename, lock or "create/add ... sticky notes/sections" went to the agent, so
  "add a note about pricing" or "put these in a new section" became plain chat and changed
  nothing. Guessing wrong toward the agent is cheap (it can reply with an answer or a question),
  guessing wrong toward chat silently drops the person's request, so this errs toward the agent.
*/

// "please", "can you", "I want you to", "okay then", "go ahead and" ... in front of the verb.
const LEAD = String.raw`^\s*(?:(?:okay|ok|so|now|then|also|and|right|alright|great|thanks|thank you|hey|hi)[,.!]?\s+)*(?:(?:please|pls)[,]?\s+)?(?:(?:can|could|would|will)\s+(?:you|we)\s+(?:please\s+)?|i(?:'d|\s+would)?\s+(?:like|want|need)\s+(?:you\s+)?to\s+|i\s+want\s+to\s+|you\s+(?:can|could|should|may)\s+|let'?s\s+|go\s+ahead\s+and\s+|just\s+)*(?:please\s+)?`;

/** These verbs always mean "do something to the board" when they open a request. */
const BOARD_VERBS = String.raw`(?:sort|group|regroup|cluster|organi[sz]e|reorgani[sz]e|arrange|rearrange|categori[sz]e|bucket|tidy|clean\s+up|declutter|move|drag|shift|place|rename|retitle|relabel|lock|unlock|reopen|finali[sz]e|split|merge|combine|delete|remove)`;

/** These verbs need a board word after them, since "write", "make" or "change" alone are ordinary chat. */
const SOFT_VERBS = String.raw`(?:create|add|make|put|write|build|set\s+up|insert|draw\s+up|edit|change|update|amend|reword|rewrite|rephrase|revise|fix|correct|tweak|shorten|expand|extend|tag|colou?r|label|title|call|turn)`;

/** Words that name something on the board. "ideas" is left out on purpose: that is the ideas ask. */
const BOARD_NOUN = String.raw`(?:notes?|stickies|stickys?|sticky\s+notes?|sections?|columns?|cards?|groups?|buckets?|clusters?|themes?|categories|category|lanes?|decisions?|board|canvas|whiteboard)`;

/** Verbs that act on "these", "them" or "it" when a note is selected. "Write a summary of these" stays chat. */
const ACT_ON_SELECTION = String.raw`(?:put|add|turn|edit|change|update|amend|reword|rewrite|rephrase|revise|shorten|tweak|fix|correct|label|tag|colou?r|title)`;

const BOARD_START = new RegExp(String.raw`${LEAD}${BOARD_VERBS}\b(?!\s+(?:on|forward|along)\b)`, 'i');
const SOFT_START = new RegExp(String.raw`${LEAD}${SOFT_VERBS}\b[^.!?\n]*\b${BOARD_NOUN}\b`, 'i');
const SELECTION_START = new RegExp(String.raw`${LEAD}${ACT_ON_SELECTION}\b[^.!?\n]*\b(?:these|those|them|this|that|it)\b`, 'i');
// "These should be grouped by theme", "the pricing notes need to be moved".
const SHOULD_BE = /\b(?:should|need\s+to|needs\s+to|must|have\s+to|ought\s+to)\s+(?:all\s+)?(?:be\s+)?(?:moved|grouped|sorted|renamed|locked|added|put|placed|merged|combined|split|organi[sz]ed|arranged|reworded|rewritten|changed|updated|removed|deleted)\b/i;

export function isBoardInstruction(text: string) {
  return BOARD_START.test(text) || SOFT_START.test(text) || SELECTION_START.test(text) || SHOULD_BE.test(text) || isBuildBoardAsk(text);
}

export function isReportAsk(text: string) {
  const request = text.trim().replace(/^(?:(?:okay|ok|sounds good|great|thanks)(?:[,.!]+\s*|\s+))+/i, '');
  const match = /^(?:please\s+)?(?:(?:can|could|would|will) (?:you|we)\s+)?(?:please\s+)?(?:go ahead and\s+)?(?:draft|make|write|create|generate|put together)\s+(?:me\s+)?(?:(?:a|the|my|our)\s+)?(?:(?:short|brief|quick|draft)\s+)*report\b(.*)$/i.exec(request);
  return Boolean(match && /^(?:\s+(?:now|please|for (?:me|us|the board)|(?:from|of|on|about|based on) (?:this|our|the) (?:chat|conversation|discussion)))*[\s.!?,]*$/i.test(match[1]));
}

export function isIdeasAsk(text: string) {
  if (isBoardInstruction(text)) return false;
  return /\b(?:brainstorm|any ideas?|ideas for|suggest\s+(?:some|a few|\d+)|add\s+(?:some|a few|more|\d+)\b[^.!?]*\bideas?|(?:give me|suggest|generate|propose|share|want|need|think of|come up with|what are)\b[^.!?]*\b(?:ideas?|suggestions?|alternatives?|angles?|options?|directions?|solutions?))\b/i.test(text);
}

/*
  Fix list 2.1 step 1: "create a board for me" or "build a board from this paper" got a refusal and no
  help. Boards are only built from a meeting for now, so the Agent says so and says what it can do.
  A meeting ask is left alone: that is the one source a board can be built from.
*/
export function isBuildBoardAsk(text: string) {
  const t = text.trim();
  if (/\bmeeting|\btranscript|\bcall notes\b/i.test(t)) return false;
  return new RegExp(String.raw`${LEAD}(?:create|make|build|set\s+up|generate|start|fill|populate|turn)\b[^.!?\n]*\b(?:(?:a|the|my|our|new|whole)\s+)*(?:board|whiteboard|canvas)\b`, 'i').test(t);
}

export const BUILD_BOARD_REPLY =
    'Open Context and add your sources. Choose Build from context, select up to six items, then choose Draft board. You can edit the notes and sections before adding them to the board.';
