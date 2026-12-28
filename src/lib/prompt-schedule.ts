/**
 * Fixed weekly prompt schedule, anchored to US Eastern time (America/New_York,
 * so EST in winter / EDT in summer — the deadline is always 8pm on the clock
 * in New York):
 *
 *   writing opens  → the moment the prompt is created
 *   writing closes → Sunday 8:00pm ET of the current week (weeks run Mon–Sun)
 *   voting closes  → the following Tuesday 12:00pm ET
 *
 * If the prompt is created on Sunday at/after 8pm ET, this week's deadline has
 * already passed, so the schedule rolls to next Sunday.
 *
 * Dependency-free: uses Intl to read New York wall-clock time. Client-safe.
 */

export const SCHEDULE_TIME_ZONE = 'America/New_York'

const WRITING_CLOSE_HOUR = 20 // Sunday 8pm
const VOTING_CLOSE_HOUR = 12 // Tuesday noon
const DAYS_SUNDAY_TO_TUESDAY = 2

export interface PromptSchedule {
  submissionStart: Date
  submissionEnd: Date
  votingEnd: Date
}

interface WallClock {
  year: number
  month: number // 1–12
  day: number
  hour: number
  minute: number
  second: number
  weekday: number // 0 = Sunday
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SCHEDULE_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  weekday: 'short',
})

/** Wall-clock time in New York for a given instant. */
function toEastern(date: Date): WallClock {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(date).map((p) => [p.type, p.value])
  )
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS.indexOf(parts.weekday),
  }
}

/** The instant at which New York's clock reads the given wall-clock time. */
function fromEastern(year: number, month: number, day: number, hour: number, minute = 0): Date {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute)
  // Offset = (NY wall clock read as if UTC) − instant. Resolve twice so a DST
  // change between the guess and the answer is accounted for.
  let instant = asUtc
  for (let i = 0; i < 2; i++) {
    const wc = toEastern(new Date(instant))
    const wcAsUtc = Date.UTC(wc.year, wc.month - 1, wc.day, wc.hour, wc.minute, wc.second)
    instant = asUtc - (wcAsUtc - instant)
  }
  return new Date(instant)
}

/** Calendar date `days` after (year, month, day), as y/m/d. */
function addDays(year: number, month: number, day: number, days: number) {
  const d = new Date(Date.UTC(year, month - 1, day + days))
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

export function getPromptSchedule(now: Date = new Date()): PromptSchedule {
  const et = toEastern(now)

  // Days until this week's Sunday (0 if today is Sunday).
  let sunday = addDays(et.year, et.month, et.day, (7 - et.weekday) % 7)
  let submissionEnd = fromEastern(sunday.year, sunday.month, sunday.day, WRITING_CLOSE_HOUR)

  if (submissionEnd.getTime() <= now.getTime()) {
    sunday = addDays(sunday.year, sunday.month, sunday.day, 7)
    submissionEnd = fromEastern(sunday.year, sunday.month, sunday.day, WRITING_CLOSE_HOUR)
  }

  const tuesday = addDays(sunday.year, sunday.month, sunday.day, DAYS_SUNDAY_TO_TUESDAY)
  const votingEnd = fromEastern(tuesday.year, tuesday.month, tuesday.day, VOTING_CLOSE_HOUR)

  return { submissionStart: now, submissionEnd, votingEnd }
}

/** e.g. "Sun, Jan 3, 8:00 PM ET" — always shown in New York time. */
export function formatEastern(date: Date): string {
  return (
    date.toLocaleString('en-US', {
      timeZone: SCHEDULE_TIME_ZONE,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' ET'
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Instant → `<input type="datetime-local">` value ("YYYY-MM-DDTHH:mm") showing
 * New York wall-clock time, so pickers read in ET regardless of the admin's
 * own time zone.
 */
export function toEasternInputValue(date: Date): string {
  const et = toEastern(date)
  return `${et.year}-${pad(et.month)}-${pad(et.day)}T${pad(et.hour)}:${pad(et.minute)}`
}

/** Inverse of toEasternInputValue: a datetime-local value read as ET. */
export function fromEasternInputValue(value: string): Date | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!m) return null
  const [, y, mo, d, h, mi] = m.map(Number)
  return fromEastern(y, mo, d, h, mi)
}

/**
 * Move a datetime-local value by the wall-clock distance between `from` and
 * `to`. Works on clock time rather than elapsed time, so noon stays noon across
 * a DST change. Returns null if any value is incomplete.
 */
export function shiftInputValue(value: string, from: string, to: string): string | null {
  const [v, f, t] = [value, from, to].map((s) => Date.parse(`${s}Z`))
  const shifted = new Date(v + t - f)
  return Number.isNaN(shifted.getTime()) ? null : shifted.toISOString().slice(0, 16)
}

/** Why a schedule is invalid, or null if its times are in order. */
export function getScheduleError(schedule: PromptSchedule): string | null {
  if (schedule.submissionStart >= schedule.submissionEnd) return 'Writing must end after it starts'
  if (schedule.submissionEnd >= schedule.votingEnd) return 'Voting must end after writing ends'
  return null
}
