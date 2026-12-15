
import { useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function JambInstitutions() {
  const [institutionSearch, setInstitutionSearch] = useState('')
  const [institutions, setInstitutions] = useState([])
  const [selected, setSelected] = useState(null)

  const [programmeSearch, setProgrammeSearch] = useState('')
  const [programmes, setProgrammes] = useState([])
  const [includePending, setIncludePending] = useState(false)

  const [loadingInstitutions, setLoadingInstitutions] = useState(false)
  const [loadingProgrammes, setLoadingProgrammes] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [savedProgrammeIds, setSavedProgrammeIds] = useState([])
const [savingProgrammeId, setSavingProgrammeId] = useState(null)
const [saveMessage, setSaveMessage] = useState('')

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
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&rsquo;/gi, '’')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rdquo;/gi, '”')
    .replace(/&ldquo;/gi, '“')
    .replace(/&#(\d+);/g, (_, code) =>
      String.fromCodePoint(Number(code))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16))
    )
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

  const searchInstitutions = async (e) => {
    e?.preventDefault()
    setError('')
    setNotice('')
    setSelected(null)
    setProgrammes([])

    const term = institutionSearch.trim()

    if (term.length < 2) {
      setError('Enter at least two characters to search.')
      return
    }

    setLoadingInstitutions(true)

    try {
      const pattern = `%${term}%`

      const results = await Promise.all([
        supabase.from('institutions')
          .select('id, name, institution_type, ownership, state, abbreviation, jamb_institution_id')
          .ilike('name', pattern)
          .limit(30),

        supabase.from('institutions')
          .select('id, name, institution_type, ownership, state, abbreviation, jamb_institution_id')
          .ilike('state', pattern)
          .limit(30),

        supabase.from('institutions')
          .select('id, name, institution_type, ownership, state, abbreviation, jamb_institution_id')
          .ilike('abbreviation', pattern)
          .limit(30)
      ])

      const failed = results.find(result => result.error)
      if (failed) throw failed.error

      const unique = new Map()

      results.forEach(result => {
        (result.data || []).forEach(item => unique.set(item.id, item))
      })

      const found = [...unique.values()].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '')
      )

      setInstitutions(found)

      if (found.length === 0) {
        setNotice('No matching institution was found. Try another name or state.')
      }
    } catch (err) {
      setError(err.message || 'Unable to search institutions.')
    } finally {
      setLoadingInstitutions(false)
    }
  }

  const selectInstitution = async (institution) => {
    setSelected(institution)
    setProgrammes([])
    setProgrammeSearch('')
    setIncludePending(false)
    setError('')
    setNotice('')
    await loadProgrammes(institution, '', false)
  }

  const loadProgrammes = async (
    institution = selected,
    search = programmeSearch,
    pending = includePending
  ) => {
    if (!institution) return

    setLoadingProgrammes(true)
    setError('')
    setNotice('')

    try {
      let query = supabase
        .from('jamb_programmes')
        .select(`
          id,
          jamb_programme_id,
          title,
          department,
          programme_code,
          jamb_status,
          utme_subjects,
          olevel_requirements_html,
          direct_entry_requirements,
          remarks,
          duration,
          mode_of_study,
          accreditation,
          accreditation_years,
          caps_code
        `)
        .eq('institution_id', institution.id)

      if (!pending) {
        query = query.eq('jamb_status', 'Approved')
      }

      const term = search.trim()

      if (term.length >= 2) {
        const safeTerm = term.replace(/[%_,().]/g, ' ').trim()

        if (safeTerm) {
          query = query.or(
            `title.ilike.%${safeTerm}%,department.ilike.%${safeTerm}%`
          )
        }
      }

      const { data, error: queryError, count } = await query
        .order('title', { ascending: true, nullsFirst: false })
        .limit(100)

      if (queryError) throw queryError

      setProgrammes(data || [])

      if (!data?.length) {
        setNotice('No programmes found for this selection.')
      } else if (data.length === 100) {
        setNotice('Showing the first 100 matching programmes. Refine your search if needed.')
      } else if (count !== null && count !== undefined) {
        setNotice(`${count} programme(s) found.`)
      }
    } catch (err) {
      setError(err.message || 'Unable to load programmes.')
    } finally {
      setLoadingProgrammes(false)
    }
  }

  const searchProgrammes = async (e) => {
    e?.preventDefault()
    await loadProgrammes(selected, programmeSearch, includePending)
  }
const savePreferredProgramme = async (programme) => {
  setSaveMessage('')
  setSavingProgrammeId(programme.id)

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser()

    if (userError) throw userError

    const user = userData?.user

    if (!user) {
      throw new Error('Please log in to save your preferred course.')
    }

    const { error: insertError } = await supabase
      .from('student_jamb_preferences')
      .insert({
        student_id: user.id,
        institution_id: selected.id,
        programme_id: programme.id
      })

    if (insertError) {
      if (insertError.code === '23505') {
        setSavedProgrammeIds(prev => [...new Set([...prev, programme.id])])
        setSaveMessage('This programme is already saved in your preferences.')
        return
      }

      throw insertError
    }

    setSavedProgrammeIds(prev => [...new Set([...prev, programme.id])])
    setSaveMessage(`${programme.title} saved to your preferred courses.`)
  } catch (err) {
    setSaveMessage(err.message || 'Unable to save this programme.')
  } finally {
    setSavingProgrammeId(null)
  }
}
  return (
    <AppShell title="JAMB Institution & Course Finder">
      <div className="space-y-5">

        <div className="card space-y-3">
          <div>
            <h2 className="font-semibold text-navy">Find an institution</h2>
            <p className="text-sm text-slate-500">
              Search by institution name, state or abbreviation.
            </p>
          </div>

          <form onSubmit={searchInstitutions} className="flex flex-col gap-2 sm:flex-row">
            <input
              className="input flex-1"
              placeholder="e.g. FUTA, Lagos, University of Ibadan"
              value={institutionSearch}
              onChange={e => setInstitutionSearch(e.target.value)}
            />
            <button className="btn-primary" disabled={loadingInstitutions}>
              {loadingInstitutions ? 'Searching...' : 'Search'}
            </button>
          </form>
        </div>

        {institutions.length > 0 && !selected && (
          <div className="card space-y-3">
            <h2 className="font-semibold text-navy">
              Search results ({institutions.length})
            </h2>

            <div className="divide-y divide-slate-100">
              {institutions.map(institution => (
                <button
                  type="button"
                  key={institution.id}
                  onClick={() => selectInstitution(institution)}
                  className="w-full py-3 text-left hover:bg-slate-50"
                >
                  <div className="font-semibold text-navy">
                    {institution.name}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {[institution.institution_type, institution.ownership, institution.state]
                      .filter(Boolean).join(' · ')}
                  </div>
                  {institution.abbreviation && (
                    <div className="mt-1 text-xs text-royal">
                      {institution.abbreviation}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {selected && (
          <>
            <div className="card space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSelected(null)
                  setProgrammes([])
                  setNotice('')
                  setError('')
                }}
                className="text-sm text-royal hover:underline"
              >
                ← Back to institution search
              </button>

              <h2 className="text-lg font-bold text-navy">
                {selected.name}
              </h2>

              <p className="text-sm text-slate-500">
                {[selected.institution_type, selected.ownership, selected.state]
                  .filter(Boolean).join(' · ')}
              </p>

              <p className="text-xs text-slate-400">
                JAMB Institution ID: {selected.jamb_institution_id ?? 'Not available'}
              </p>
            </div>

            <div className="card space-y-4">
              <div>
                <h2 className="font-semibold text-navy">Available programmes</h2>
                <p className="text-sm text-slate-500">
                  Search for a course offered by this institution.
                </p>
              </div>

              <form onSubmit={searchProgrammes} className="flex flex-col gap-2 sm:flex-row">
                <input
                  className="input flex-1"
                  placeholder="e.g. Computer Science, Accounting"
                  value={programmeSearch}
                  onChange={e => setProgrammeSearch(e.target.value)}
                />
                <button className="btn-primary" disabled={loadingProgrammes}>
                  {loadingProgrammes ? 'Searching...' : 'Find course'}
                </button>
              </form>

              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={includePending}
                  onChange={async e => {
                    const value = e.target.checked
                    setIncludePending(value)
                    await loadProgrammes(selected, programmeSearch, value)
                  }}
                />
                Include pending JAMB programmes
              </label>

              {loadingProgrammes && (
                <p className="text-sm text-slate-500">Loading programmes...</p>
              )}

              {!loadingProgrammes && programmes.length > 0 && (
                <div className="space-y-3">
                  {programmes.map(programme => (
                    <details
                      key={programme.id}
                      className="rounded-lg border border-slate-200 p-3"
                    >
                      <summary className="cursor-pointer list-none">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-navy">
                            {programme.title?.trim() ||
                              `Programme title unavailable (JAMB ID: ${programme.jamb_programme_id})`}
                          </div>

                          <span className={`rounded-full px-2 py-1 text-xs ${
                            programme.jamb_status === 'Approved'
                              ? 'bg-green-100 text-green-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}>
                            {programme.jamb_status}
                          </span>
                        </div>

                        {programme.department && (
                          <p className="mt-1 text-xs text-slate-500">
                            {programme.department}
                          </p>
                        )}
                      </summary>

                      <div className="mt-4 space-y-4 border-t border-slate-100 pt-3">
                            <div className="flex flex-wrap items-center gap-2">
  <button
    type="button"
    onClick={() => savePreferredProgramme(programme)}
    disabled={
      savingProgrammeId === programme.id ||
      savedProgrammeIds.includes(programme.id)
    }
    className="btn-primary disabled:opacity-60"
  >
    {savingProgrammeId === programme.id
      ? 'Saving...'
      : savedProgrammeIds.includes(programme.id)
        ? '✓ Saved to My Preferred Courses'
        : '☆ Save to My Preferred Courses'}
  </button>
</div>
                        <div>
                          <h3 className="text-sm font-semibold text-navy">
                            UTME subject combination
                          </h3>
                         <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">
  {cleanText(programme.utme_subjects) || 'Not provided in the JAMB record.'}
</p>
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-navy">
                            O'Level requirements
                          </h3>
                          <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">
                            {cleanText(programme.olevel_requirements_html) ||
                              'Not provided in the JAMB record.'}
                          </p>
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-navy">
                            Direct Entry requirements
                          </h3>
                          <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                            {cleanText(programme.direct_entry_requirements) ||
                              'Not provided in the JAMB record.'}
                          </p>
                        </div>

                        {programme.remarks && (
                          <div>
                            <h3 className="text-sm font-semibold text-navy">
                              Additional remarks
                            </h3>
                            <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                              {cleanText(programme.remarks)}
                            </p>
                          </div>
                        )}

                        <div className="grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                          {programme.programme_code && (
                            <p>Programme code: {programme.programme_code}</p>
                          )}
                          {programme.duration && (
                            <p>Duration: {programme.duration}</p>
                          )}
                          {programme.mode_of_study && (
                            <p>Mode: {programme.mode_of_study}</p>
                          )}
                          {programme.accreditation && (
                            <p>Accreditation: {programme.accreditation}</p>
                          )}
                          {programme.accreditation_years && (
                            <p>Accreditation years: {programme.accreditation_years}</p>
                          )}
                          {programme.caps_code && (
                            <p>CAPS code: {programme.caps_code}</p>
                          )}
                        </div>

                        <p className="text-xs text-slate-400">
                          JAMB Programme ID: {programme.jamb_programme_id}
                        </p>
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
{saveMessage && (
  <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
    {saveMessage}
  </div>
)}
        {error && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {notice && (
          <p className="text-sm text-slate-500">{notice}</p>
        )}

        <p className="text-xs leading-5 text-slate-400">
          Admission information is displayed from the JAMB IBASS records
          imported into SOFT EXAMS. Some records may have incomplete
          requirements. Students should confirm current admission conditions
          with JAMB and the institution before making application decisions.
        </p>

      </div>
    </AppShell>
  )
}
