import { courseCodes, localDate } from "./socialPlanning.js";
import { sharedSlotDraft } from "./planningUi.js";
import { buddySharedSlot } from "./buddyDiscovery.js";

export function rankSuggestions(matches, context) {
  const today = context && localDate(context.now);
  return matches.map(match => {
    const slot = context ? buddySharedSlot({ ...context, candidate: match }) : null;
    const timeBonus = !slot ? 0 : slot.date === today ? 12 : 6;
    return { ...match, slot, timeBonus, priority: match.rank + timeBonus };
  }).sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

export function studyDraft(slot, friends, enrolled) {
  const people = slot.memberCloudIds.map(id => friends.find(friend => friend.cloudId === id));
  const course = courseCodes(enrolled).find(code => people.every(person => courseCodes(person?.courses).includes(code)));
  return { ...sharedSlotDraft(slot), title: course ? course + " study session" : "Study session", place: "Library" };
}

export function weekDates(now) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() + index);
    return localDate(date);
  });
}

export function studyPoll(now) {
  const options = weekDates(now).slice(1, 4).map(date =>
    new Date(date + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) + " · 6–7 pm IST"
  );
  return { question: "When can we study together? Select all times that work.", options, multi: true };
}
