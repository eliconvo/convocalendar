import { FamilyEvent } from '../types/family';

export interface GoogleCalendarEventRaw {
  id: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  htmlLink?: string;
}

export async function fetchGoogleCalendarEvents(
  accessToken: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<GoogleCalendarEventRaw[]> {
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '25',
  });
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Google Calendar read failed (${res.status}): ${errBody}`);
  }
  const data = (await res.json()) as { items?: GoogleCalendarEventRaw[] };
  return data.items ?? [];
}

export async function pushEventToGoogleCalendar(
  accessToken: string,
  event: FamilyEvent,
): Promise<string> {
  const payload = event.allDay
    ? {
        summary: event.title,
        description: `${event.description}\n\nShared via ConvoCalendar (${event.memberNames.join(', ')})`.trim(),
        start: { date: event.startIso.slice(0, 10) },
        end: { date: event.endIso.slice(0, 10) },
      }
    : {
        summary: event.title,
        description: `${event.description}\n\nShared via ConvoCalendar (${event.memberNames.join(', ')})`.trim(),
        start: { dateTime: toRfc3339(event.startIso) },
        end: { dateTime: toRfc3339(event.endIso) },
        reminders: {
          useDefault: false,
          overrides: [{ method: 'popup', minutes: event.reminderMinutes }],
        },
      };

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Google Calendar sync failed (${res.status}): ${errBody}`);
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

function toRfc3339(localIso: string): string {
  if (localIso.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(localIso)) {
    return localIso;
  }
  const parsed = new Date(localIso);
  if (Number.isNaN(parsed.getTime())) {
    return `${localIso.slice(0, 16)}:00Z`;
  }
  return parsed.toISOString();
}
