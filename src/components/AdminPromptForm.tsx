'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Database } from '@/types/database'
import {
  getPromptSchedule,
  toEasternInputValue,
  fromEasternInputValue,
  type PromptSchedule,
} from '@/lib/prompt-schedule'

type ScheduleField = keyof PromptSchedule

/** Default schedule as ET picker strings. */
function scheduleInputs(schedule: PromptSchedule = getPromptSchedule()) {
  return {
    submissionStart: toEasternInputValue(schedule.submissionStart),
    submissionEnd: toEasternInputValue(schedule.submissionEnd),
    votingEnd: toEasternInputValue(schedule.votingEnd),
  }
}

type PromptInsert = Database['public']['Tables']['prompts']['Insert']

interface AdminPromptFormProps {
  /** Group the new prompt belongs to (prompts.group_id is NOT NULL). */
  groupId: string
}

export default function AdminPromptForm({ groupId }: AdminPromptFormProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [object, setObject] = useState('')
  const [location, setLocation] = useState('')
  const [wordLimit, setWordLimit] = useState(300)
  // Pickers prefill with the default weekly schedule (now → Sun 8pm ET →
  // Tue noon ET) and are read/written in ET. Fields the admin hasn't edited
  // are recomputed at submit time, so an untouched "Writing Starts" is the
  // actual creation moment even if the form sat open for a while.
  const [times, setTimes] = useState(() => scheduleInputs())
  const [edited, setEdited] = useState<Record<ScheduleField, boolean>>({
    submissionStart: false,
    submissionEnd: false,
    votingEnd: false,
  })

  const setTime = (field: ScheduleField, value: string) => {
    setTimes((t) => ({ ...t, [field]: value }))
    setEdited((e) => ({ ...e, [field]: true }))
  }

  const resetSchedule = () => {
    setTimes(scheduleInputs())
    setEdited({ submissionStart: false, submissionEnd: false, votingEnd: false })
  }
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)

    const fresh = getPromptSchedule()
    const resolve = (field: ScheduleField) =>
      edited[field] ? fromEasternInputValue(times[field]) : fresh[field]

    const startDate = resolve('submissionStart')
    const endDate = resolve('submissionEnd')
    const voteEndDate = resolve('votingEnd')

    if (!startDate || !endDate || !voteEndDate) {
      setError('Please fill in all three schedule times')
      return
    }

    if (startDate >= endDate) {
      setError('Writing must end after it starts')
      return
    }

    if (endDate >= voteEndDate) {
      setError('Voting must end after writing ends')
      return
    }

    setLoading(true)

    const promptData: PromptInsert = {
      group_id: groupId,
      title,
      description,
      object: object || null,
      location: location || null,
      word_limit: wordLimit,
      submission_start: startDate.toISOString(),
      submission_end: endDate.toISOString(),
      voting_end: voteEndDate.toISOString(),
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('prompts').insert(promptData)

    if (error) {
      setError(error.message)
      setLoading(false)
    } else {
      setSuccess(true)
      setTitle('')
      setDescription('')
      setObject('')
      setLocation('')
      setWordLimit(300)
      resetSchedule()
      setLoading(false)
      router.refresh()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 p-3 rounded-lg text-sm">
          Prompt created successfully!
        </div>
      )}

      <div>
        <label
          htmlFor="title"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
        >
          Title
        </label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
          placeholder="e.g., The Last Sunset"
        />
      </div>

      <div>
        <label
          htmlFor="description"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
        >
          Description / Prompt
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
          rows={3}
          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
          placeholder="Write a story about..."
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="object"
            className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
          >
            Object
          </label>
          <input
            id="object"
            type="text"
            value={object}
            onChange={(e) => setObject(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
            placeholder="e.g., a necklace"
          />
        </div>
        <div>
          <label
            htmlFor="location"
            className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
          >
            Location
          </label>
          <input
            id="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
            placeholder="e.g., a nightclub"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="wordLimit"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
        >
          Word Limit
        </label>
        <input
          id="wordLimit"
          type="number"
          value={wordLimit}
          onChange={(e) => setWordLimit(parseInt(e.target.value) || 300)}
          required
          min={50}
          max={5000}
          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
        />
      </div>

      <fieldset className="space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Schedule</span>
          {(edited.submissionStart || edited.submissionEnd || edited.votingEnd) && (
            <button
              type="button"
              onClick={resetSchedule}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              Reset to default
            </button>
          )}
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 -mt-2">
          Defaults to now → Sunday 8pm → Tuesday noon, Eastern time. Adjust if needed.
        </p>
        <div>
          <label htmlFor="submissionStart" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Writing Starts <span className="font-normal text-zinc-500">(ET)</span>
          </label>
          <input
            id="submissionStart"
            type="datetime-local"
            value={times.submissionStart}
            onChange={(e) => setTime('submissionStart', e.target.value)}
            required
            suppressHydrationWarning
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
          />
        </div>
        <div>
          <label htmlFor="submissionEnd" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Writing Ends / Voting Starts <span className="font-normal text-zinc-500">(ET)</span>
          </label>
          <input
            id="submissionEnd"
            type="datetime-local"
            value={times.submissionEnd}
            onChange={(e) => setTime('submissionEnd', e.target.value)}
            required
            suppressHydrationWarning
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
          />
        </div>
        <div>
          <label htmlFor="votingEnd" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Voting Ends <span className="font-normal text-zinc-500">(ET)</span>
          </label>
          <input
            id="votingEnd"
            type="datetime-local"
            value={times.votingEnd}
            onChange={(e) => setTime('votingEnd', e.target.value)}
            required
            suppressHydrationWarning
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm"
          />
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2 px-4 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-lg font-medium hover:bg-zinc-800 dark:hover:bg-zinc-100 transition disabled:opacity-50 disabled:cursor-not-allowed text-sm"
      >
        {loading ? 'Creating...' : 'Create Prompt'}
      </button>
    </form>
  )
}
