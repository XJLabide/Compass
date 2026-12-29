import { seedUserDocument } from "./auth";
import { daysAgo } from "./home";

/**
 * A busy day today: an early run, two events that overlap, one from Google
 * Calendar, a class that repeats, an all-day event and two due todos. `name`
 * is used for the class, the all-day event and one todo.
 */
export async function seedCalendar(uid: string, name = "Biology lecture"): Promise<void> {
  const event = { type: "event", recurrence: "none", date: daysAgo(0), active: true };
  await Promise.all(
    (
      [
        ["calendarItems/run", { ...event, title: "Early run", startTime: "05:30", endTime: "05:45" }],
        [
          "calendarItems/call",
          { ...event, title: "Client call", startTime: "14:00", endTime: "14:45", location: "Room 4" },
        ],
        ["calendarItems/dentist", { ...event, title: "Dentist", startTime: "14:15", endTime: "15:00" }],
        [
          "calendarItems/google",
          {
            ...event,
            title: "Team sync",
            startTime: "16:00",
            endTime: "17:00",
            externalSource: "google_calendar",
            externalUrl: "https://calendar.google.com/",
          },
        ],
        [
          "calendarItems/class",
          {
            type: "class",
            title: name,
            weekdays: [0, 1, 2, 3, 4, 5, 6],
            startTime: "09:00",
            endTime: "10:15",
            location: name,
            active: true,
          },
        ],
        ["calendarItems/all-day", { ...event, title: `${name} trip` }],
        ["todos/invoice", { title: "Send invoice", dueDate: daysAgo(0), priority: "high", done: false }],
        ["todos/long", { title: `${name} notes`, dueDate: daysAgo(0), done: false }],
        ["todos/later", { title: "Renew passport", dueDate: daysAgo(-3), done: false }],
      ] as const
    ).map(([path, fields]) => seedUserDocument(uid, path, fields as never)),
  );
}
