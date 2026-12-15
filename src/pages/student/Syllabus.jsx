
import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const BODIES = ['WAEC', 'NECO', 'JAMB']

function StatusBadge({ status }) {
  const styles = {
    completed: 'bg-green-100 text-green-700',
    in_progress: 'bg-blue-100 text-blue-700',
    not_started: 'bg-slate-100 text-slate-600'
  }

  const labels = {
    completed: 'Completed',
    in_progress: 'In progress',
    not_started: 'Not started'
  }

  return (
    <span
      className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${styles[status]}`}
    >
      {labels[status]}
    </span>
  )
}

export default function Syllabus() {
  const [body, setBody] = useState('WAEC')
  const [subjects, setSubjects] = useState([])
  const [sid, setSid] = useState('')
  const [ver, setVer] = useState(null)
  const [topics, setTopics] = useState([])
  const [counts, setCounts] = useState({})
  const [progress, setProgress] = useState({})
  const [expandedSections, setExpandedSections] = useState({})
  const [expandedTopics, setExpandedTopics] = useState({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState({})
  const [error, setError] = useState('')

  // Load subjects when examination body changes
  useEffect(() => {
    let active = true

    async function loadSubjects() {
      setSid('')
      setTopics([])
      setVer(null)
      setProgress({})
      setCounts({})
      setSubjects([])
      setError('')

      const { data, error } = await supabase
        .from('subjects')
        .select('id, name')
        .eq('body', body)
        .eq('active', true)
        .order('name')

      if (!active) return

      if (error) {
        setError(error.message)
        return
      }

      setSubjects(data || [])
    }

    loadSubjects()

    return () => {
      active = false
    }
  }, [body])

  // Load approved syllabus and student progress
  useEffect(() => {
    if (!sid) return

    let active = true

    async function loadSyllabus() {
      setLoading(true)
      setError('')
      setTopics([])
      setProgress({})
      setVer(null)
      setExpandedSections({})
      setExpandedTopics({})

      try {
        const {
          data: versions,
          error: versionError
        } = await supabase
          .from('syllabus_versions')
          .select('id, exam_year, version, source, date_verified')
          .eq('body', body)
          .eq('approval_status', 'verified')
          .order('exam_year', {
            ascending: false,
            nullsFirst: false
          })
          .limit(1)

        if (versionError) throw versionError

        const version = versions?.[0] || null

        if (!active) return

        setVer(version)

        if (!version) return

        const {
          data: topicData,
          error: topicError
        } = await supabase
          .from('syllabus_topics')
          .select(
            'id, title, parent_id, position, node_type, description, learning_objectives'
          )
          .eq('syllabus_version_id', version.id)
          .eq('subject_id', sid)
          .order('position')

        if (topicError) throw topicError

        const allTopics = topicData || []

        if (!active) return

        setTopics(allTopics)

        // Load question counts
        const {
          data: questionCounts,
          error: countError
        } = await supabase.rpc(
          'topic_question_counts',
          { p_subject: sid }
        )

        if (countError) {
          console.warn(
            'Question counts unavailable:',
            countError.message
          )
        }

        if (active) setCounts(questionCounts || {})

        // Get logged-in student
        const {
          data: { user },
          error: authError
        } = await supabase.auth.getUser()

        if (authError) throw authError

        if (!user) {
          throw new Error(
            'Please log in to view your syllabus progress.'
          )
        }

        // Get all subtopic IDs
        const subtopicIds = allTopics
          .filter(item => item.node_type === 'subtopic')
          .map(item => item.id)

        if (subtopicIds.length > 0) {
          const {
            data: progressData,
            error: progressError
          } = await supabase
            .from('student_topic_progress')
            .select(
              'id, subtopic_id, status, started_at, completed_at'
            )
            .eq('student_id', user.id)
            .in('subtopic_id', subtopicIds)

          if (progressError) throw progressError

          if (!active) return

          const progressMap = {}

          ;(progressData || []).forEach(item => {
            progressMap[item.subtopic_id] = item
          })

          setProgress(progressMap)
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load syllabus.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadSyllabus()

    return () => {
      active = false
    }
  }, [sid, body])

  // Organise syllabus
  const sections = topics.filter(
    item => item.node_type === 'section'
  )

  const getTopics = section =>
    topics.filter(
      item =>
        item.parent_id === section.id &&
        item.node_type === 'topic'
    )

  const getSubtopics = topic =>
    topics.filter(
      item =>
        item.parent_id === topic.id &&
        item.node_type === 'subtopic'
    )

  // Calculate topic progress
  const getTopicProgress = topic => {
    const subtopics = getSubtopics(topic)

    const completed = subtopics.filter(
      item => progress[item.id]?.status === 'completed'
    ).length

    const started = subtopics.filter(
      item =>
        ['in_progress', 'completed'].includes(
          progress[item.id]?.status
        )
    ).length

    const total = subtopics.length

    const percentage = total
      ? Math.round((completed / total) * 100)
      : 0

    let status = 'not_started'

    if (total > 0 && completed === total) {
      status = 'completed'
    } else if (started > 0) {
      status = 'in_progress'
    }

    return {
      completed,
      started,
      total,
      percentage,
      status
    }
  }

  // Calculate section progress
  const getSectionProgress = section => {
    const sectionTopics = getTopics(section)

    const subtopics = sectionTopics.flatMap(
      topic => getSubtopics(topic)
    )

    const completed = subtopics.filter(
      item => progress[item.id]?.status === 'completed'
    ).length

    const started = subtopics.filter(
      item =>
        ['in_progress', 'completed'].includes(
          progress[item.id]?.status
        )
    ).length

    const total = subtopics.length

    const percentage = total
      ? Math.round((completed / total) * 100)
      : 0

    let status = 'not_started'

    if (total > 0 && completed === total) {
      status = 'completed'
    } else if (started > 0) {
      status = 'in_progress'
    }

    return {
      completed,
      started,
      total,
      percentage,
      status,
      topicCount: sectionTopics.length
    }
  }

  // Overall progress
  const allSubtopics = topics.filter(
    item => item.node_type === 'subtopic'
  )

  const completedTotal = allSubtopics.filter(
    item => progress[item.id]?.status === 'completed'
  ).length

  const inProgressTotal = allSubtopics.filter(
    item => progress[item.id]?.status === 'in_progress'
  ).length

  const overallPercentage = allSubtopics.length
    ? Math.round(
        (completedTotal / allSubtopics.length) * 100
      )
    : 0

  // Save student progress
  async function updateProgress(subtopic, status) {
    const key = subtopic.id

    setSaving(previous => ({
      ...previous,
      [key]: true
    }))

    setError('')

    try {
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser()

      if (authError) throw authError
      if (!user) throw new Error('Please log in again.')

      const existing = progress[key]
      const now = new Date().toISOString()

      const values = {
        status,
        started_at:
          status === 'not_started'
            ? null
            : existing?.started_at || now,
        completed_at:
          status === 'completed' ? now : null,
        updated_at: now
      }

      let result

      if (existing?.id) {
        result = await supabase
          .from('student_topic_progress')
          .update(values)
          .eq('id', existing.id)
          .select(
            'id, subtopic_id, status, started_at, completed_at'
          )
          .single()
      } else {
        result = await supabase
          .from('student_topic_progress')
          .insert({
            student_id: user.id,
            topic_id: null,
            subtopic_id: subtopic.id,
            ...values
          })
          .select(
            'id, subtopic_id, status, started_at, completed_at'
          )
          .single()
      }

      if (result.error) throw result.error

      setProgress(previous => ({
        ...previous,
        [key]: result.data
      }))
    } catch (err) {
      setError(err.message || 'Could not save progress.')
    } finally {
      setSaving(previous => ({
        ...previous,
        [key]: false
      }))
    }
  }

  // Expand or collapse section
  function toggleSection(id) {
    setExpandedSections(previous => ({
      ...previous,
      [id]: !previous[id]
    }))
  }

  // Expand or collapse topic
  function toggleTopic(id) {
    setExpandedTopics(previous => ({
      ...previous,
      [id]: !previous[id]
    }))
  }

  return (
    <AppShell title="Syllabus">
      <div className="space-y-5">

        {/* Examination body */}
        <div className="flex flex-wrap gap-2">
          {BODIES.map(item => (
            <button
              key={item}
              onClick={() => setBody(item)}
              className={
                body === item
                  ? 'btn-primary'
                  : 'btn-ghost'
              }
            >
              {item}
            </button>
          ))}
        </div>

        {/* Subject selection */}
        <div className="card space-y-3">
          <h2 className="font-semibold text-lg">
            Select your subject
          </h2>

          <select
            className="input max-w-sm"
            value={sid}
            onChange={event => setSid(event.target.value)}
          >
            <option value="">Select subject</option>

            {subjects.map(subject => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        {/* Error message */}
        {error && (
          <div className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">
            {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <p className="text-sm text-slate-500">
            Loading syllabus...
          </p>
        )}

        {/* No approved syllabus */}
        {sid && !loading && !ver && (
          <div className="card text-sm text-slate-600">
            No approved {body} syllabus has been published
            for this subject yet.
          </div>
        )}

        {/* Published syllabus */}
        {sid && !loading && ver && (
          <>

            {/* Overall progress */}
            <div className="card space-y-3">
              <div className="flex justify-between items-center gap-3">
                <div>
                  <h2 className="font-semibold text-lg">
                    {subjects.find(item => item.id === sid)?.name}
                  </h2>

                  <p className="text-xs text-slate-500">
                    {body} · {ver.version}
                  </p>
                </div>

                <span className="text-2xl font-bold text-blue-600">
                  {overallPercentage}%
                </span>
              </div>

              <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all"
                  style={{
                    width: `${overallPercentage}%`
                  }}
                />
              </div>

              <div className="flex flex-wrap justify-between gap-2 text-sm text-slate-500">
                <span>
                  {completedTotal} of {allSubtopics.length} completed
                </span>

                <span>
                  {inProgressTotal} in progress
                </span>

                <span>
                  {allSubtopics.length - completedTotal} remaining
                </span>
              </div>
            </div>

            {/* Sections */}
            <div className="space-y-3">
              {sections.map(section => {
                const sectionProgress =
                  getSectionProgress(section)

                return (
                  <div
                    key={section.id}
                    className="card space-y-3"
                  >

                    {/* Section heading */}
                    <button
                      onClick={() => toggleSection(section.id)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                    >
                      <div className="space-y-1">
                        <h3 className="font-semibold">
                          {section.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs text-slate-500">
                            {sectionProgress.topicCount} topics ·{' '}
                            {sectionProgress.completed}/
                            {sectionProgress.total} subtopics completed ·{' '}
                            {sectionProgress.percentage}%
                          </p>

                          <StatusBadge
                            status={sectionProgress.status}
                          />
                        </div>
                      </div>

                      <span className="text-lg text-slate-500">
                        {expandedSections[section.id] ? '−' : '+'}
                      </span>
                    </button>

                    {/* Section progress */}
                    <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-green-600 h-1.5 rounded-full transition-all"
                        style={{
                          width: `${sectionProgress.percentage}%`
                        }}
                      />
                    </div>

                    {/* Topics */}
                    {expandedSections[section.id] && (
                      <div className="space-y-3 pt-2">

                        {getTopics(section).map(topic => {
                          const subtopics = getSubtopics(topic)

                          const topicProgress =
                            getTopicProgress(topic)

                          return (
                            <div
                              key={topic.id}
                              className="border rounded-lg p-3 space-y-3"
                            >

                              {/* Topic heading */}
                              <button
                                onClick={() => toggleTopic(topic.id)}
                                className="w-full flex justify-between items-center text-left gap-2"
                              >
                                <div className="space-y-1">
                                  <p className="font-medium text-sm">
                                    {topic.title}
                                  </p>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs text-slate-500">
                                      {topicProgress.completed}/
                                      {topicProgress.total} completed ·{' '}
                                      {topicProgress.percentage}%

                                      {counts[topic.id]
                                        ? ` · ${counts[topic.id]} questions`
                                        : ''}
                                    </p>

                                    <StatusBadge
                                      status={topicProgress.status}
                                    />
                                  </div>
                                </div>

                                <span className="text-slate-500">
                                  {expandedTopics[topic.id] ? '−' : '+'}
                                </span>
                              </button>

                              {/* Topic progress bar */}
                              <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className="bg-blue-600 h-1.5 rounded-full transition-all"
                                  style={{
                                    width: `${topicProgress.percentage}%`
                                  }}
                                />
                              </div>

                              {/* Topic details */}
                              {expandedTopics[topic.id] && (
                                <div className="space-y-3 pt-2">

                                  {topic.description && (
                                    <p className="text-xs text-slate-600">
                                      {topic.description}
                                    </p>
                                  )}

                                  {/* Learning objectives */}
                                  {Array.isArray(topic.learning_objectives) &&
                                    topic.learning_objectives.length > 0 && (
                                      <div className="rounded-lg bg-blue-50 p-3">
                                        <h4 className="mb-2 text-sm font-semibold text-blue-900">
                                          Learning objectives
                                        </h4>

                                        <ul className="list-disc space-y-1 pl-5 text-xs text-blue-800">
                                          {topic.learning_objectives.map(
                                            (objective, index) => (
                                              <li key={index}>
                                                {objective}
                                              </li>
                                            )
                                          )}
                                        </ul>
                                      </div>
                                    )}

                                  {/* Subtopics */}
                                  {subtopics.map(subtopic => {
                                    const current =
                                      progress[subtopic.id]?.status ||
                                      'not_started'

                                    return (
                                      <div
                                        key={subtopic.id}
                                        className="border-t pt-3 space-y-2"
                                      >

                                        <p className="text-sm font-medium">
                                          {subtopic.title}
                                        </p>

                                        {/* Progress buttons */}
                                        <div className="flex flex-wrap gap-2">

                                          <button
                                            disabled={!!saving[subtopic.id]}
                                            onClick={() =>
                                              updateProgress(
                                                subtopic,
                                                'not_started'
                                              )
                                            }
                                            className={
                                              current === 'not_started'
                                                ? 'btn-primary text-xs'
                                                : 'btn-ghost text-xs'
                                            }
                                          >
                                            Not started
                                          </button>

                                          <button
                                            disabled={!!saving[subtopic.id]}
                                            onClick={() =>
                                              updateProgress(
                                                subtopic,
                                                'in_progress'
                                              )
                                            }
                                            className={
                                              current === 'in_progress'
                                                ? 'btn-primary text-xs'
                                                : 'btn-ghost text-xs'
                                            }
                                          >
                                            In progress
                                          </button>

                                          <button
                                            disabled={!!saving[subtopic.id]}
                                            onClick={() =>
                                              updateProgress(
                                                subtopic,
                                                'completed'
                                              )
                                            }
                                            className={
                                              current === 'completed'
                                                ? 'btn-primary text-xs'
                                                : 'btn-ghost text-xs'
                                            }
                                          >
                                            Completed
                                          </button>

                                        </div>

                                        {/* Current status */}
                                        <p className="text-xs text-slate-500">
                                          Status: {current.replace('_', ' ')}

                                          {saving[subtopic.id]
                                            ? ' · Saving...'
                                            : ''}
                                        </p>

                                      </div>
                                    )
                                  })}

                                  {subtopics.length === 0 && (
                                    <p className="text-xs text-slate-500">
                                      No subtopics available.
                                    </p>
                                  )}

                                </div>
                              )}
                            </div>
                          )
                        })}

                      </div>
                    )}
                  </div>
                )
              })}
            </div>

          </>
        )}

      </div>
    </AppShell>
  )
}
