import * as Y from 'yjs';
import { cardsInSession } from '../shared/session-cards.ts';
import type { Snapshot } from '../shared/types.ts';
import { boardDoc } from './collab.ts';
import { q } from './db.ts';

export function refreshReservations(boardId: string, doc = boardDoc(boardId)) {
  if (!doc) return;
  const sessions = q.all<{ snapshot_json: string; id: string; name: string; color: string }>(`
    SELECT e.snapshot_json, u.id, u.name, u.color FROM explorations e JOIN users u ON e.user_id = u.id
    WHERE e.board_id = ? AND e.status = 'open' AND e.kind = 'explore'
    ORDER BY COALESCE(e.last_used_at, e.created_at) DESC, e.rowid DESC
  `, boardId);
  const owners = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const snapshot = JSON.parse(session.snapshot_json) as Snapshot;
    if (!snapshot.reservedNoteIds) continue;
    for (const { id } of cardsInSession(snapshot)) {
      const people = owners.get(id) ?? [];
      people.push(session);
      owners.set(id, people);
    }
  }
  let changed = false;
  doc.transact(() => {
    for (const [id, note] of doc.getMap<Y.Map<unknown>>('notes')) {
      const people = owners.get(id);
      const current = note.get('reservedBy');
      const owner = people?.find((person) => person.id === current) ?? people?.[0];
      if ((owner?.id ?? null) === (current ?? null)) continue;
      note.set('reservedBy', owner?.id ?? null);
      note.set('reservedByName', owner?.name ?? null);
      note.set('reservedByColor', owner?.color ?? null);
      changed = true;
    }
  });
  if (changed) q.run('UPDATE boards SET yjs_state = ? WHERE id = ?', Y.encodeStateAsUpdate(doc), boardId);
}
