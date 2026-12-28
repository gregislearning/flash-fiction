'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getPromptPhase } from '@/lib/utils'
import {
  fromEasternInputValue,
  getScheduleError,
  shiftInputValue,
  toEasternInputValue,
  type PromptSchedule,
} from '@/lib/prompt-schedule'
import type { Prompt } from '@/types/database'
import PromptScheduleFields, { type ScheduleField, type ScheduleInputs } from './PromptScheduleFields'
import { useToast } from './Toast'

interface EditPromptScheduleProps {
  prompt: Prompt
  /** Every prompt in the group, used to warn about overlapping rounds. */
  prompts: Prompt[]
  onClose: () => void
}

/** Consequences the admin should confirm before saving. */
function getWarnings(prompt: Prompt, prompts: Prompt[], next: PromptSchedule, reopening: boolean) {
  const now = new Date()
  const warnings: string[] = []

  if (reopening) {
    warnings.push(
      'Writing will reopen: stories are hidden again and authors can edit them. Votes cast so far are kept.'
    )
  }
  if (next.votingEnd <= now) {
    warnings.push('This round will end immediately and show results. Its schedule can’t be edited after that.')
  } else if (next.submissionEnd <= now && getPromptPhase(prompt) !== 'voting') {
    warnings.push('Writing will close and voting will open immediately.')
  }

  const overlapping = prompts.filter(
    (p) =>
      p.id !== prompt.id &&
      new Date(p.voting_end) > now &&
      new Date(p.submission_start) < next.votingEnd &&
      new Date(p.voting_end) > next.submissionStart
  )
  if (next.votingEnd > now && overlapping.length > 0) {
    const titles = overlapping.map((p) => `"${p.title}"`).join(', ')
    warnings.push(
      `This round overlaps with ${titles}. Only one round is shown at a time, and voting takes priority over writing.`
    )
  }

  return warnings
}

export default function EditPromptSchedule({ prompt, prompts, onClose }: EditPromptScheduleProps) {
  const [original] = useState<PromptSchedule>(() => ({
    submissionStart: new Date(prompt.submission_start),
    submissionEnd: new Date(prompt.submission_end),
    votingEnd: new Date(prompt.voting_end),
  }))
  const [initial] = useState<ScheduleInputs>(() => ({
    submissionStart: toEasternInputValue(original.submissionStart),
    submissionEnd: toEasternInputValue(original.submissionEnd),
    votingEnd: toEasternInputValue(original.votingEnd),
  }))
  const [times, setTimes] = useState(initial)
  const [votingEndEdited, setVotingEndEdited] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const router = useRouter()
  const showToast = useToast()

  const phase = getPromptPhase(prompt)

  const handleChange = (field: ScheduleField, value: string) => {
    if (field === 'votingEnd') setVotingEndEdited(true)
    setTimes((t) => {
      const next = { ...t, [field]: value }
      // Voting end follows writing end, keeping the voting window the same
      // length, until the admin sets it themselves.
      if (field === 'submissionEnd' && !votingEndEdited) {
        next.votingEnd =
          shiftInputValue(initial.votingEnd, initial.submissionEnd, value) ?? t.votingEnd
      }
      return next
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Pickers drop seconds, so untouched fields keep their exact stored time.
    const changed = (field: ScheduleField) => times[field] !== initial[field]
    const resolve = (field: ScheduleField) =>
      changed(field) ? fromEasternInputValue(times[field]) : original[field]

    const submissionStart = resolve('submissionStart')
    const submissionEnd = resolve('submissionEnd')
    const votingEnd = resolve('votingEnd')
    if (!submissionStart || !submissionEnd || !votingEnd) {
      setError('Please fill in all three schedule times')
      return
    }
    const next = { submissionStart, submissionEnd, votingEnd }

    if (!changed('submissionStart') && !changed('submissionEnd') && !changed('votingEnd')) {
      onClose()
      return
    }

    const scheduleError = getScheduleError(next)
    if (scheduleError) {
      setError(scheduleError)
      return
    }

    // The phase may have moved on while the form was open.
    const currentPhase = getPromptPhase(prompt)
    if (currentPhase === 'results') {
      setError('Voting has ended, so this schedule can no longer be changed')
      return
    }
    if (currentPhase !== 'upcoming' && changed('submissionStart')) {
      setError('Writing has already started, so its start time can no longer be changed')
      return
    }

    const reopening = currentPhase === 'voting' && changed('submissionEnd')
    if (reopening && submissionEnd <= new Date()) {
      setError('To reopen writing, choose an end time in the future')
      return
    }

    const warnings = getWarnings(prompt, prompts, next, reopening)
    if (warnings.length > 0 && !confirm([...warnings, 'Save this schedule?'].join('\n\n'))) {
      return
    }

    setSaving(true)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createClient() as any)
      .from('prompts')
      .update({
        ...(changed('submissionStart') && { submission_start: submissionStart.toISOString() }),
        ...(changed('submissionEnd') && { submission_end: submissionEnd.toISOString() }),
        ...(changed('votingEnd') && { voting_end: votingEnd.toISOString() }),
      })
      .eq('id', prompt.id)
      .select('id')
    setSaving(false)

    // RLS blocks an update by matching no rows, which is not reported as an error.
    if (error || data.length === 0) {
      setError(error?.message ?? 'Schedule not saved. The prompt may have been deleted, or you may no longer be an admin.')
      return
    }

    showToast(reopening ? 'Writing reopened.' : 'Schedule updated.')
    onClose()
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-4">
      {error && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm"
        >
          {error}
        </div>
      )}
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Changing when writing ends moves the voting end by the same amount, unless you set it
        yourself.
        {phase === 'voting' &&
          ' Moving the writing end into the future reopens writing. Votes already cast are kept.'}
      </p>
      <PromptScheduleFields
        times={times}
        onChange={handleChange}
        idPrefix={`${prompt.id}-`}
        locked={phase === 'upcoming' ? [] : ['submissionStart']}
      />
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="py-2 px-4 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-lg font-medium hover:bg-zinc-800 dark:hover:bg-zinc-100 transition disabled:opacity-50 disabled:cursor-not-allowed text-sm"
        >
          {saving ? 'Saving...' : 'Save schedule'}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="py-2 px-4 text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
