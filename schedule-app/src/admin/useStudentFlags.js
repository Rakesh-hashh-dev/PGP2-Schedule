import { useMemo } from 'react';
import { openFeedbackByUser, studentFlags } from './students.js';

// What each student needs, worked out once for the whole list.
export function useStudentFlags(admin, site, inactiveDays) {
  const { allUsers, feedbackList, feedbackTriage } = admin;
  const { legend, moves, now, students: { byId }, taught } = site;
  return useMemo(() => {
    const open = openFeedbackByUser(feedbackList, feedbackTriage), clashes = new Map();
    for (const row of moves) if (row.status === 'open') clashes.set(row.user.user_id, (clashes.get(row.user.user_id) || 0) + 1);
    return new Map(allUsers.map(user => {
      const messages = open.get(user.user_id) || [];
      return [user.user_id, studentFlags(user, { feedback: messages.length, clash: clashes.get(user.user_id), roster: byId.get(user.user_id), taught, legend, now, inactiveDays })
        .map(flag => (flag.id === 'inbox' ? { ...flag, to: messages[0] } : flag))];
    }));
  }, [allUsers, feedbackList, feedbackTriage, moves, byId, taught, legend, now, inactiveDays]);
}
