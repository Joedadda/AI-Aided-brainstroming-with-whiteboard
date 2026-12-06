# PRD - Inline board change confirmation

## Goal

Let people ask the Agent for board changes in the same chat they already use. They should see what will change before anything happens on the board.

## Interaction

1. The composer has one **Send** action. The **Plan board changes** button is removed.
2. When the Agent proposes a board change, it replies in the conversation with a compact **Change the board?** card. This works in the sidebar and full chat. Ordinary answers and clarifying questions stay as plain replies.
3. The card starts with a short summary and two buttons. **Apply plan** is primary and applies the selected changes. **Discard** closes the proposal and leaves the board untouched.
4. **Plan details** starts collapsed. Opening it shows the proposed edits and lets the person adjust them before applying.

## Check

Send “Group these notes by theme.” The board should stay as it was while the proposal is visible. Open and close **Plan details**, then apply the plan and verify that **Undo** reverses it. Send a second proposal and discard it. Send an ordinary question and verify that the reply appears without a card.
