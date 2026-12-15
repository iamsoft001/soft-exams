
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function JambPreferences() {
  const [preferences, setPreferences] = useState([])
  const [loading, setLoading] = useState(true)
  const [removingId, setRemovingId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const cleanText = (value) => {
    if (!value) return ''

    return String(value)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>|<\/div>|<\/li>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/â€˜/g, '‘')
      .replace(/â€™/g, '’')
      .replace(/â€œ/g, '“')
      .replace(/â€�/g, '”')
      .replace(/â€“/g, '–')
      .replace(/â€”/g, '—')
      .replace(/Â/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  const loadPreferences = async () => {
    setLoading(true)
    setError('')

    try {
      const { data, error: queryError } = await supabase
        .from('student_jamb_preferences')
        .select(`
          id,
          created_at,
          institution:institutions (
            name,
            state,
            institution_type,
            ownership
          ),
          programme:jamb_programmes (
            id,
            title,
            department,
            jamb_status,
            utme_subjects,
            olevel_requirements_html,
            direct_entry_requirements,
            programme_code,
            caps_code,
            jamb_programme_id
          )
        `)
        .order('created_at', { ascending: false })

      if (queryError) throw queryError

      setPreferences(data || [])
    } catch (err) {
      setError(err.message || 'Unable to load your preferred courses.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPreferences()
  }, [])

  const removePreference = async (preferenceId) => {
    setError('')
    setNotice('')
    setRemovingId(preferenceId)

    try {
      const { error: deleteError } = await supabase
        .from('student_jamb_preferences')
        .delete()
        .eq('id', preferenceId)

      if (deleteError) throw deleteError

      setPreferences(current =>
        current.filter(item => item.id !== preferenceId)
      )

      setNotice('Preferred course removed successfully.')
    } catch (err) {
      setError(err.message || 'Unable to remove this preferred course.')
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <AppShell title="My Preferred JAMB Courses">
      <div className="space-y-5">

        <div className="card space-y-3">
          <h2 className="text-lg font-bold text-navy">
            My Preferred Courses
          </h2>

          <p className="text-sm leading-6 text-slate-600">
            View the institutions and programmes you have saved.
            You can review their admission requirements or remove
            a course from your preferences.
          </p>

          <Link
            to="/dashboard/jamb-institutions"
            className="btn-primary inline-flex items-center justify-center"
          >
            Find more institutions and courses
          </Link>
        </div>

        {loading && (
          <div className="card text-sm text-slate-500">
            Loading your preferred courses...
          </div>
        )}

        {!loading && preferences.length === 0 && !error && (
          <div className="card space-y-3 text-center">
            <h3 className="font-semibold text-navy">
              No preferred courses saved yet
            </h3>

            <p className="text-sm text-slate-500">
              Visit the JAMB Institution Finder, choose an institution
              and programme, then save it here.
            </p>

            <Link
              to="/dashboard/jamb-institutions"
              className="btn-primary inline-flex items-center justify-center"
            >
              Browse JAMB programmes
            </Link>
          </div>
        )}

        {!loading && preferences.length > 0 && (
          <div className="space-y-4">
            <h3 className="font-semibold text-navy">
              Saved courses ({preferences.length})
            </h3>

            {preferences.map(item => {
              const institution = item.institution
              const programme = item.programme

              return (
                <div key={item.id} className="card space-y-4">

                  <div className="space-y-1">
                    <h3 className="font-bold text-navy">
                      {programme?.title || 'Programme title unavailable'}
                    </h3>

                    <p className="text-sm font-medium text-royal">
                      {institution?.name || 'Institution unavailable'}
                    </p>

                    <p className="text-xs text-slate-500">
                      {[
                        institution?.institution_type,
                        institution?.ownership,
                        institution?.state
                      ].filter(Boolean).join(' · ')}
                    </p>

                    {programme?.department && (
                      <p className="text-xs text-slate-500">
                        Department: {programme.department}
                      </p>
                    )}

                    {programme?.jamb_status && (
                      <span className={`inline-block rounded-full px-2 py-1 text-xs ${
                        programme.jamb_status === 'Approved'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}>
                        {programme.jamb_status}
                      </span>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-3">

                    <div>
                      <h4 className="text-sm font-semibold text-navy">
                        UTME subject combination
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        {cleanText(programme?.utme_subjects) ||
                          'Not provided in the JAMB record.'}
                      </p>
                    </div>

                    <div>
                      <h4 className="text-sm font-semibold text-navy">
                        O'Level requirements
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        {cleanText(programme?.olevel_requirements_html) ||
                          'Not provided in the JAMB record.'}
                      </p>
                    </div>

                    <div>
                      <h4 className="text-sm font-semibold text-navy">
                        Direct Entry requirements
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        {cleanText(programme?.direct_entry_requirements) ||
                          'Not provided in the JAMB record.'}
                      </p>
                    </div>

                    <div className="grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                      {programme?.programme_code && (
                        <p>Programme code: {programme.programme_code}</p>
                      )}
                      {programme?.caps_code && (
                        <p>CAPS code: {programme.caps_code}</p>
                      )}
                      {programme?.jamb_programme_id && (
                        <p>JAMB Programme ID: {programme.jamb_programme_id}</p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => removePreference(item.id)}
                    disabled={removingId === item.id}
                    className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                  >
                    {removingId === item.id
                      ? 'Removing...'
                      : 'Remove from my preferred courses'}
                  </button>

                </div>
              )
            })}
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
            {notice}
          </div>
        )}

        <p className="text-xs leading-5 text-slate-400">
          Admission requirements are sourced from JAMB IBASS records.
          Always confirm current requirements with JAMB and your chosen
          institution.
        </p>

      </div>
    </AppShell>
  )
}
