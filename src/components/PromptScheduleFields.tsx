import type { PromptSchedule } from '@/lib/prompt-schedule'

export type ScheduleField = keyof PromptSchedule
/** ET wall-clock picker strings ("YYYY-MM-DDTHH:mm"). */
export type ScheduleInputs = Record<ScheduleField, string>

const FIELDS: { field: ScheduleField; label: string }[] = [
  { field: 'submissionStart', label: 'Writing Starts' },
  { field: 'submissionEnd', label: 'Writing Ends / Voting Starts' },
  { field: 'votingEnd', label: 'Voting Ends' },
]

interface PromptScheduleFieldsProps {
  times: ScheduleInputs
  onChange: (field: ScheduleField, value: string) => void
  /** Keeps input ids unique when several schedule forms share a page. */
  idPrefix?: string
  locked?: ScheduleField[]
}

/** The three schedule pickers, shared by the create and edit forms. */
export default function PromptScheduleFields({
  times,
  onChange,
  idPrefix = '',
  locked = [],
}: PromptScheduleFieldsProps) {
  return (
    <>
      {FIELDS.map(({ field, label }) => (
        <div key={field}>
          <label
            htmlFor={idPrefix + field}
            className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
          >
            {label} <span className="font-normal text-zinc-500">(ET)</span>
          </label>
          <input
            id={idPrefix + field}
            type="datetime-local"
            value={times[field]}
            onChange={(e) => onChange(field, e.target.value)}
            required
            disabled={locked.includes(field)}
            suppressHydrationWarning
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>
      ))}
    </>
  )
}
