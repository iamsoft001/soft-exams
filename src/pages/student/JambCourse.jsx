
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const normalize = value =>
  String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')

function checkCombination(requirement, selectedSubjects) {
  if (!requirement) {
    return {
      status: 'review',
      message: 'UTME requirements are not available.'
    }
  }

  const text = requirement.toLowerCase()

  const hasAlternatives =
    /\b(any|either|or|one of|two of|three of|four of|at least)\b|\/|&/i.test(text)

  const knownSubjects = [
    'Agricultural Science',
    'Biology',
    'Chemistry',
    'Christian Religious Studies',
    'Commerce',
    'Computer Studies',
    'Economics',
    'English Language',
    'Geography',
    'Government',
    'History',
    'Islamic Studies',
    'Literature in English',
    'Mathematics',
    'Physics',
    'Principles of Accounts'
  ]

  const required = knownSubjects.filter(subject =>
    text.includes(subject.toLowerCase())
  )

  if (!required.includes('English Language')) {
    required.push('English Language')
  }

  if (hasAlternatives || required.length === 0) {
    return {
      status: 'review',
      required,
      message:
        'This requirement contains alternatives or special conditions. Please review the official JAMB requirement carefully.'
    }
  }

  const selected = selectedSubjects.map(normalize)
  const missing = required.filter(
    subject => !selected.includes(normalize(subject))
  )

  if (missing.length === 0) {
    return {
      status: 'match',
      required,
      message:
        'Your selected subjects match the subjects identified in this requirement.'
    }
  }

  return {
    status: 'missing',
    required,
    missing,
    message:
      'Your subject plan is missing one or more required subjects.'
  }
}

export default function JambCourse() {
  const [subjects, setSubjects] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [preferences, setPreferences] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [hasSavedPlan, setHasSavedPlan] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const englishSubject = subjects.find(
    subject => subject.name === 'English Language'
  )

  const selectedSubjects = subjects
    .filter(subject => selectedIds.includes(subject.id))
    .map(subject => subject.name)

  const loadData = async () => {
    setLoading(true)
    setError('')

    try {
      const [subjectResult, preferenceResult, planResult] =
        await Promise.all([
          supabase
            .from('subjects')
            .select('id, name')
            .eq('body', 'JAMB')
            .eq('active', true)
            .order('name'),

          supabase
            .from('student_jamb_preferences')
            .select(`
              id,
              institution:institutions(name, state),
              programme:jamb_programmes(
                title,
                jamb_status,
                utme_subjects,
                jamb_programme_id
              )
            `)
            .order('created_at', { ascending: false }),

          supabase
            .from('student_jamb_subject_plans')
            .select('id')
            .maybeSingle()
        ])

      if (subjectResult.error) throw subjectResult.error
      if (preferenceResult.error) throw preferenceResult.error
      if (planResult.error) throw planResult.error

      const availableSubjects = subjectResult.data || []

      setSubjects(availableSubjects)
      setPreferences(preferenceResult.data || [])

      if (planResult.data?.id) {
        const savedResult = await supabase
          .from('student_jamb_subject_plan_subjects')
          .select('subject_id')
          .eq('plan_id', planResult.data.id)

        if (savedResult.error) throw savedResult.error

        const savedIds = (savedResult.data || [])
          .map(item => item.subject_id)

        setSelectedIds(savedIds)
        setHasSavedPlan(savedIds.length === 4)
    } else {
  const english = availableSubjects.find(
    subject => subject.name === 'English Language'
  )

  setSelectedIds(english ? [english.id] : [])
  setHasSavedPlan(false)
}
    } catch (err) {
      setError(err.message || 'Unable to load your JAMB admission plan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const toggleSubject = (subjectId, checked) => {
    setError('')
    setNotice('')

    const subject = subjects.find(item => item.id === subjectId)

    if (subject?.name === 'English Language') {
      return
    }

    if (checked) {
      if (selectedIds.length >= 4) {
        setNotice('You can only select four UTME subjects in total.')
        return
      }

      setSelectedIds(previous => [...previous, subjectId])
    } else {
      setSelectedIds(previous =>
        previous.filter(id => id !== subjectId)
      )
    }

    setHasSavedPlan(false)
  }

  const savePlan = async () => {
    setError('')
    setNotice('')

    if (!englishSubject) {
      setError('English Language is unavailable in the active JAMB subjects.')
      return
    }

    if (selectedIds.length !== 4) {
      setError('Please select exactly four subjects, including English Language.')
      return
    }

    if (!selectedIds.includes(englishSubject.id)) {
      setError('English Language is compulsory.')
      return
    }

    setSaving(true)

    try {
      const { error: saveError } = await supabase.rpc(
        'save_student_jamb_subject_plan',
        {
          p_subjects: selectedIds
        }
      )

      if (saveError) throw saveError

      setHasSavedPlan(true)
      setNotice('Your four JAMB subjects have been saved successfully.')
    } catch (err) {
      setError(err.message || 'Unable to save your JAMB subject plan.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell title="JAMB Course and Admission Planner">
      <div className="space-y-5">

        <div className="card space-y-3">
          <h2 className="text-lg font-bold text-navy">
            Plan your JAMB admission
          </h2>

          <p className="text-sm leading-6 text-slate-600">
            Choose your four UTME subjects, including compulsory
            English Language. Compare your selection with the official
            requirements of your preferred courses.
          </p>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/dashboard/jamb-institutions"
              className="btn-primary inline-flex items-center justify-center"
            >
              Find institution and course
            </Link>

            <Link
              to="/dashboard/jamb-preferences"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-navy"
            >
              My Preferred Courses
            </Link>
          </div>
        </div>

        <div className="card space-y-4">
          <div>
            <h2 className="font-semibold text-navy">
              Select your four UTME subjects
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              English Language is compulsory. Select three other subjects.
            </p>
          </div>

          {loading && (
            <p className="text-sm text-slate-500">
              Loading JAMB subjects...
            </p>
          )}

          {!loading && subjects.length === 0 && (
            <p className="text-sm text-red-600">
              No active JAMB subjects were found.
            </p>
          )}

          {!loading && subjects.length > 0 && (
            <>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-navy">
                    Subjects selected
                  </span>

                  <span className="text-sm font-bold text-royal">
                    {selectedIds.length} / 4
                  </span>
                </div>

                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-royal transition-all"
                    style={{
                      width: `${Math.min(selectedIds.length / 4, 1) * 100}%`
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {subjects.map(subject => {
                  const isEnglish = subject.name === 'English Language'
                  const checked = selectedIds.includes(subject.id)

                  return (
                    <label
                      key={subject.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${
                        checked
                          ? 'border-royal bg-blue-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isEnglish}
                        onChange={event =>
                          toggleSubject(subject.id, event.target.checked)
                        }
                        className="h-4 w-4 accent-blue-700"
                      />

                      <span className="flex-1 text-sm font-medium text-slate-700">
                        {subject.name}
                      </span>

                      {isEnglish && (
                        <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-700">
                          Compulsory
                        </span>
                      )}
                    </label>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Select exactly four subjects.
                </p>

                <button
                  type="button"
                  onClick={savePlan}
                  disabled={saving || selectedIds.length !== 4}
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save my JAMB subjects'}
                </button>
              </div>
            </>
          )}

          {notice && (
            <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              {notice}
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-navy">
              Your current JAMB subject plan
            </h2>

            {hasSavedPlan && (
              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                Saved
              </span>
            )}
          </div>

          {loading && (
            <p className="text-sm text-slate-500">
              Loading your saved plan...
            </p>
          )}

          {!loading && selectedSubjects.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedSubjects.map(subject => (
                <span
                  key={subject}
                  className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700"
                >
                  {subject}
                </span>
              ))}
            </div>
          )}

          {!loading && selectedSubjects.length === 0 && (
            <p className="text-sm text-slate-500">
              You haven't selected your UTME subjects yet.
            </p>
          )}

          {!loading && selectedIds.length > 0 && selectedIds.length !== 4 && (
            <p className="text-sm text-amber-700">
              Your current selection is incomplete. Select exactly four
              subjects and save your plan.
            </p>
          )}
        </div>

        <div className="card space-y-4">
          <h2 className="font-semibold text-navy">
            Your preferred courses
          </h2>

          {loading && (
            <p className="text-sm text-slate-500">
              Loading preferred courses...
            </p>
          )}

          {!loading && preferences.length === 0 && (
            <p className="text-sm text-slate-500">
              You haven't saved any preferred courses yet.
            </p>
          )}

          {!loading && preferences.map(item => {
            const programme = item.programme
            const institution = item.institution

            const comparison = selectedIds.length === 4
              ? checkCombination(
                  programme?.utme_subjects,
                  selectedSubjects
                )
              : null

            return (
              <div
                key={item.id}
                className="space-y-3 rounded-lg border border-slate-200 p-3"
              >
                <div>
                  <h3 className="font-bold text-navy">
                    {programme?.title || 'Programme title unavailable'}
                  </h3>

                  <p className="mt-1 text-sm text-royal">
                    {institution?.name || 'Institution unavailable'}
                  </p>

                  <p className="text-xs text-slate-500">
                    {institution?.state || ''}
                    {programme?.jamb_status
                      ? ` · ${programme.jamb_status}`
                      : ''}
                  </p>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-navy">
                    Official UTME subject combination
                  </h4>

                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {programme?.utme_subjects ||
                      'Not provided in the JAMB record.'}
                  </p>
                </div>

                {comparison && (
                  <div className="rounded-lg bg-slate-50 p-3">
                    <h4 className="text-sm font-semibold text-navy">
                      Your subject combination check
                    </h4>

                    <p className={`mt-1 text-sm font-medium ${
                      comparison.status === 'match'
                        ? 'text-green-700'
                        : comparison.status === 'missing'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}>
                      {comparison.status === 'match'
                        ? 'Subject match'
                        : comparison.status === 'missing'
                          ? 'Subjects missing'
                          : 'Manual review needed'}
                    </p>

                    <p className="mt-1 text-sm text-slate-600">
                      {comparison.message}
                    </p>

                    {comparison.missing?.length > 0 && (
                      <p className="mt-2 text-sm text-red-700">
                        Missing: {comparison.missing.join(', ')}
                      </p>
                    )}
                  </div>
                )}

                {!comparison && (
                  <p className="text-sm text-amber-700">
                    Save exactly four UTME subjects to compare them
                    with this course.
                  </p>
                )}

                <p className="text-xs text-slate-400">
                  JAMB Programme ID:{' '}
                  {programme?.jamb_programme_id || 'Unavailable'}
                </p>
              </div>
            )
          })}
        </div>

        <p className="text-xs leading-5 text-slate-400">
          Subject comparison is a guidance tool, not an official
          admission decision. Requirements containing alternatives
          or special conditions are flagged for manual review.
          Always confirm with JAMB and your preferred institution.
        </p>

      </div>
    </AppShell>
  )
}
