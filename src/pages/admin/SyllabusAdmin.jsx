
import { useEffect, useState, useCallback } from 'react'
import * as XLSX from 'xlsx'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const BODIES = ['WAEC', 'NECO', 'JAMB']
const CATS = ['general', 'science', 'commercial', 'arts', 'technical', 'vocational']
const FORMATS = ['objective', 'theory', 'essay', 'practical', 'structured']

const normalise = (value) =>
  String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

const splitObjectives = (value) =>
  String(value ?? '')
    .split(/\s*[;|]\s*/)
    .map(x => x.trim())
    .filter(Boolean)

const readRows = (workbook) => {
  if (!workbook?.SheetNames?.length) return []

  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) return []

  return XLSX.utils.sheet_to_json(sheet, { defval: '' })
}

// Parse pasted CSV directly instead of routing plain text through XLSX.read.
// This handles quoted commas, escaped quotes, Windows line endings and BOMs.
const parsePastedCsv = (text) => {
  const input = String(text ?? '').replace(/^\uFEFF/, '').trim()
  if (!input) return []

  const records = []
  let record = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]
    const next = input[i + 1]

    if (char === '"') {
      if (inQuotes && next === '"') {
        field += '"'
        i += 1
      } else if (!inQuotes && field.trim() === '') {
        inQuotes = true
      } else if (inQuotes) {
        inQuotes = false
      } else {
        field += char
      }
      continue
    }

    if (char === ',' && !inQuotes) {
      record.push(field.trim())
      field = ''
      continue
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') i += 1
      record.push(field.trim())
      if (record.some(value => value !== '')) records.push(record)
      record = []
      field = ''
      continue
    }

    field += char
  }

  record.push(field.trim())
  if (record.some(value => value !== '')) records.push(record)
  if (records.length < 2) return []

  const headers = records.shift().map((header, index) => {
    const clean = String(header ?? '').replace(/^\uFEFF/, '').trim()
    return clean.toLowerCase().replace(/[\s-]+/g, '_') || `column_${index + 1}`
  })

  return records.map(values => {
    // If an objective contains unquoted commas, retain them in the final column.
    const aligned = values.length > headers.length
      ? [
          ...values.slice(0, headers.length - 1),
          values.slice(headers.length - 1).join(', ')
        ]
      : values

    const row = {}
    headers.forEach((header, index) => {
      row[header] = aligned[index] ?? ''
    })
    return row
  })
}

export default function SyllabusAdmin() {
  const [body, setBody] = useState('WAEC')
  const [subjects, setSubjects] = useState([])
  const [versions, setVersions] = useState([])
  const [vid, setVid] = useState('')
  const [sid, setSid] = useState('')
  const [topics, setTopics] = useState([])

  const [ns, setNs] = useState({
    name: '',
    category: 'general',
    formats: ['objective', 'theory']
  })

  const [nv, setNv] = useState({
    year: '',
    version: '',
    source: '',
    date: ''
  })

  const [nt, setNt] = useState({ title: '', parent: '' })
  const [editingNode, setEditingNode] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editObjectives, setEditObjectives] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [csv, setCsv] = useState('')

  const [preview, setPreview] = useState(null)
  const [msg, setMsg] = useState(null)
  const [lastImport, setLastImport] = useState(null)

  const [reviewConfirmed, setReviewConfirmed] = useState(false)
  const [importing, setImporting] = useState(false)

  // Metadata for an already-created syllabus version.
  const [versionSource, setVersionSource] = useState('')
  const [versionDate, setVersionDate] = useState('')
  const [savingVersionMetadata, setSavingVersionMetadata] = useState(false)

  const ok = (m) => setMsg({ t: 'ok', m })
  const bad = (m) => setMsg({ t: 'err', m })

  // --------------------------------------------------
  // DATA LOADING
  // --------------------------------------------------

  const loadSubjects = useCallback(async () => {
    const { data, error } = await supabase
      .from('subjects')
      .select('id, name, category, formats, active')
      .eq('body', body)
      .order('name')

    if (error) {
      bad(`Could not load subjects: ${error.message}`)
      return
    }

    setSubjects(data || [])
  }, [body])

  const loadVersions = useCallback(async () => {
    const { data, error } = await supabase
      .from('syllabus_versions')
      .select('id, exam_year, version, source, date_verified, approval_status')
      .eq('body', body)
      .order('created_at', { ascending: false })

    if (error) {
      bad(`Could not load syllabus versions: ${error.message}`)
      setVersions([])
      return
    }

    setVersions(data || [])
  }, [body])

  const loadTopics = useCallback(async () => {
    if (!vid || !sid) {
      setTopics([])
      return
    }

    const { data, error } = await supabase
      .from('syllabus_topics')
      .select('id, title, parent_id, position, node_type, description, learning_objectives')
      .eq('syllabus_version_id', vid)
      .eq('subject_id', sid)
      .order('position')

    if (error) {
      bad(`Could not load topics: ${error.message}`)
      setTopics([])
      return
    }

    setTopics(data || [])
  }, [vid, sid])

  useEffect(() => {
    setVid('')
    setSid('')
    setTopics([])
    setPreview(null)
    setLastImport(null)
    setCsv('')

    loadSubjects()
    loadVersions()
  }, [body, loadSubjects, loadVersions])

  useEffect(() => {
    loadTopics()
  }, [loadTopics])

  useEffect(() => {
    setReviewConfirmed(false)
  }, [vid])

  const version = versions.find(v => v.id === vid)
  const locked = version?.approval_status === 'verified'

  useEffect(() => {
    setVersionSource(version?.source || '')
    setVersionDate(
      version?.date_verified
        ? String(version.date_verified).slice(0, 10)
        : ''
    )
  }, [version?.id, version?.source, version?.date_verified])

  // --------------------------------------------------
  // SUBJECT MANAGEMENT
  // --------------------------------------------------

  const addSubject = async () => {
    const name = ns.name.trim()

    if (!name) return bad('Enter a subject name.')

    const duplicate = subjects.some(
      s => normalise(s.name) === normalise(name)
    )

    if (duplicate) return bad('This subject already exists.')

    const { error } = await supabase.from('subjects').insert({
      body,
      name,
      category: ns.category,
      formats: ns.formats,
      active: true
    })

    if (error) return bad(`Could not add subject: ${error.message}`)

    setNs({
      name: '',
      category: ns.category,
      formats: ns.formats
    })

    ok('Subject added successfully.')
    await loadSubjects()
  }

  const toggleSubject = async (subject) => {
    const { error } = await supabase
      .from('subjects')
      .update({ active: !subject.active })
      .eq('id', subject.id)

    if (error) {
      return bad(`Could not update subject: ${error.message}`)
    }

    ok(`Subject ${subject.active ? 'hidden' : 'activated'}.`)
    await loadSubjects()
  }

  // --------------------------------------------------
  // SYLLABUS VERSION MANAGEMENT
  // --------------------------------------------------

  const addVersion = async () => {
    if (!nv.version.trim()) {
      return bad('Enter a syllabus version label.')
    }

    const year = nv.year.trim() ? Number(nv.year) : null

    if (
      year !== null &&
      (!Number.isInteger(year) || year < 1900 || year > 2200)
    ) {
      return bad('Enter a valid examination year.')
    }

    const { data, error } = await supabase
      .from('syllabus_versions')
      .insert({
        body,
        exam_year: year,
        version: nv.version.trim(),
        source: nv.source.trim() || null,
        date_verified: nv.date || null
      })
      .select('id')
      .single()

    if (error) {
      return bad(`Could not create version: ${error.message}`)
    }

    setNv({
      year: '',
      version: '',
      source: '',
      date: ''
    })

    await loadVersions()
    setVid(data.id)

    ok('Syllabus version created.')
  }

  const saveVersionMetadata = async () => {
    if (!vid) return bad('Select a syllabus version first.')

    if (!versionSource.trim()) {
      return bad('Enter the official syllabus source.')
    }

    if (!versionDate) {
      return bad('Select the date you completed the syllabus verification.')
    }

    setSavingVersionMetadata(true)

    const { error } = await supabase
      .from('syllabus_versions')
      .update({
        source: versionSource.trim(),
        date_verified: versionDate
      })
      .eq('id', vid)

    setSavingVersionMetadata(false)

    if (error) {
      return bad(`Could not save source and verification date: ${error.message}`)
    }

    await loadVersions()
    ok('Source and verification date saved successfully.')
  }

  const setStatus = async (status) => {
    if (!vid) return

    if (status === 'verified' && (!version?.source || !version?.date_verified)) {
      return bad('Save the official source and verification date before approval.')
    }

    if (status === 'verified' && !reviewConfirmed) {
      return bad('Complete the syllabus review checklist first.')
    }

    if (status === 'verified') {
      const confirmed = window.confirm(
        'Are you sure you want to approve and publish this syllabus to students?'
      )

      if (!confirmed) return
    }

    const { error } = await supabase.rpc('set_syllabus_status', {
      p_version: vid,
      p_status: status
    })

    if (error) {
      return bad(error.message)
    }

    ok(
      status === 'verified'
        ? 'Approved and published to students.'
        : 'Moved back to pending.'
    )

    await loadVersions()
  }

  // --------------------------------------------------
  // MANUAL TOPIC MANAGEMENT
  // --------------------------------------------------

  const addTopic = async () => {
    if (!vid || !sid || !nt.title.trim()) {
      return bad('Select a subject and enter a topic title.')
    }

    if (locked) {
      return bad('Unpublish this syllabus before editing.')
    }

    const { error } = await supabase.from('syllabus_topics').insert({
      syllabus_version_id: vid,
      subject_id: sid,
      title: nt.title.trim(),
      parent_id: nt.parent || null,
      position: topics.length,
      node_type: 'topic'
    })

    if (error) {
      return bad(`Could not add topic: ${error.message}`)
    }

    setNt({ title: '', parent: '' })
    ok('Topic added successfully.')
    await loadTopics()
  }

  const startEditNode = (topic) => {
    setEditingNode(topic.id)
    setEditTitle(topic.title || '')
    setEditDescription(topic.description || '')
    setEditObjectives(
      Array.isArray(topic.learning_objectives)
        ? topic.learning_objectives.join('\n')
        : ''
    )
    setMsg(null)
  }

  const cancelEditNode = () => {
    setEditingNode(null)
    setEditTitle('')
    setEditDescription('')
    setEditObjectives('')
  }

  const saveEditNode = async () => {
    if (!editingNode) return
    if (locked) return bad('Unpublish this syllabus before editing.')

    const title = editTitle.trim()
    if (!title) return bad('The syllabus node title cannot be empty.')

    const learning_objectives = editObjectives
      .split(/\r?\n/)
      .map(item => item.trim())
      .filter(Boolean)

    setSavingEdit(true)

    const { error } = await supabase
      .from('syllabus_topics')
      .update({
        title,
        description: editDescription.trim() || null,
        learning_objectives
      })
      .eq('id', editingNode)
      .eq('syllabus_version_id', vid)
      .eq('subject_id', sid)

    setSavingEdit(false)

    if (error) {
      return bad(`Could not save changes: ${error.message}`)
    }

    cancelEditNode()
    ok('Syllabus node updated successfully.')
    await loadTopics()
  }

  const delTopic = async (topic) => {
    if (locked) {
      return bad('Unpublish this syllabus before editing.')
    }

    if (!window.confirm(
      `Delete "${topic.title}" and all its subtopics and descendants?`
    )) return

    const idsToDelete = new Set([topic.id])

    let changed = true

    while (changed) {
      changed = false

      topics.forEach(item => {
        if (
          item.parent_id &&
          idsToDelete.has(item.parent_id) &&
          !idsToDelete.has(item.id)
        ) {
          idsToDelete.add(item.id)
          changed = true
        }
      })
    }

    const { error } = await supabase
      .from('syllabus_topics')
      .delete()
      .in('id', [...idsToDelete])

    if (error) {
      return bad(`Could not delete topic: ${error.message}`)
    }

    ok('Topic and its descendants deleted.')
    await loadTopics()
  }

  // --------------------------------------------------
  // IMPORT ROW VALIDATION
  // --------------------------------------------------

  const prepareImportRows = (rawRows) => {
    const errors = []
    const good = []
    const newSubjects = new Map()

    rawRows.forEach((row, index) => {
      const r = {}

      Object.entries(row).forEach(([key, value]) => {
        const normalisedKey = normalise(key).replace(/[\s-]+/g, '_')
        r[normalisedKey] = value
      })

      const rowBody = String(r.body || body).trim().toUpperCase()
      const subject = String(r.subject || '').trim()
      const section = String(r.section || '').trim()
      const topic = String(r.topic || '').trim()
      const subtopic = String(r.subtopic || '').trim()
      const legacyParent = String(r.parent || '').trim()

      const objectiveValue =
        r.learning_objective ||
        r.learning_objectives ||
        r.objective ||
        ''

      const objectives = splitObjectives(objectiveValue)
      const rowNumber = index + 2

      if (!BODIES.includes(rowBody)) {
        errors.push(
          `Row ${rowNumber}: "${rowBody}" is not a supported examination body.`
        )
        return
      }

      if (rowBody !== body) {
        errors.push(
          `Row ${rowNumber}: examination body "${rowBody}" does not match the selected ${body} tab.`
        )
        return
      }

      if (!subject) {
        errors.push(`Row ${rowNumber}: missing subject.`)
        return
      }

      if (!section && !topic && !subtopic) {
        errors.push(
          `Row ${rowNumber}: provide at least a section, topic or subtopic.`
        )
        return
      }

      if (subtopic && !topic) {
        errors.push(
          `Row ${rowNumber}: a subtopic must have a topic.`
        )
        return
      }

      if (legacyParent && section) {
        errors.push(
          `Row ${rowNumber}: use either the section column or the legacy parent column, not both.`
        )
        return
      }

      const existingSubject = subjects.find(
        s => normalise(s.name) === normalise(subject)
      )

      if (!existingSubject) {
        newSubjects.set(normalise(subject), subject)
      }

      good.push({
        subject,
        section,
        topic,
        subtopic,
        legacyParent,
        objectives
      })
    })

    return {
      good,
      errors,
      newSubjects: [...newSubjects.values()]
    }
  }

  // --------------------------------------------------
  // IMPORT PREVIEW ANALYSIS
  // --------------------------------------------------

  const analyseImport = async (result) => {
    const { data: existingTopics, error } = await supabase
      .from('syllabus_topics')
      .select('id, title, subject_id, parent_id, node_type, learning_objectives')
      .eq('syllabus_version_id', vid)

    if (error) throw error

    const subjectIds = new Map(
      subjects.map(s => [normalise(s.name), s.id])
    )

    const nodeMap = new Map()

    ;(existingTopics || []).forEach(node => {
      const key = [
        node.subject_id,
        node.parent_id || 'root',
        node.node_type || 'topic',
        normalise(node.title)
      ].join('|')

      nodeMap.set(key, {
        id: node.id,
        objectives: Array.isArray(node.learning_objectives)
          ? node.learning_objectives.map(normalise)
          : [],
        isExisting: true
      })
    })

    const existingKeys = new Set(nodeMap.keys())

    const stats = {
      newSections: 0,
      newTopics: 0,
      newSubtopics: 0,
      existingNodes: 0,
      objectivesToAdd: 0,
      duplicateObjectives: 0
    }

    const seenExisting = new Set()
    const seenObjectives = new Set()

    const inspectNode = (
      subjectId,
      title,
      type,
      parentId,
      objectives = []
    ) => {
      if (!title) return null

      const key = [
        subjectId,
        parentId || 'root',
        type,
        normalise(title)
      ].join('|')

      let node = nodeMap.get(key)

      if (node) {
        if (
          existingKeys.has(key) &&
          !seenExisting.has(key)
        ) {
          seenExisting.add(key)
          stats.existingNodes++
        }
      } else {
        node = {
          id: `preview:${key}`,
          objectives: [],
          isExisting: false
        }

        nodeMap.set(key, node)

        if (type === 'section') stats.newSections++
        if (type === 'topic') stats.newTopics++
        if (type === 'subtopic') stats.newSubtopics++
      }

      objectives.forEach(objective => {
        const cleanObjective = normalise(objective)

        if (!cleanObjective) return

        const objectiveKey = `${key}|${cleanObjective}`

        if (
          node.objectives.includes(cleanObjective) ||
          seenObjectives.has(objectiveKey)
        ) {
          stats.duplicateObjectives++
        } else {
          node.objectives.push(cleanObjective)
          seenObjectives.add(objectiveKey)
          stats.objectivesToAdd++
        }
      })

      return node
    }

    for (const row of result.good) {
      const subjectKey = normalise(row.subject)
      const subjectId = subjectIds.get(subjectKey) || `new:${subjectKey}`

      let parentId = null

      if (row.section || row.legacyParent) {
        const sectionTitle = row.section || row.legacyParent

        const section = inspectNode(
          subjectId,
          sectionTitle,
          'section',
          null
        )

        parentId = section?.id || null
      }

      if (row.topic) {
        const topic = inspectNode(
          subjectId,
          row.topic,
          'topic',
          parentId,
          row.subtopic ? [] : row.objectives
        )

        parentId = topic?.id || parentId
      }

      if (row.subtopic) {
        inspectNode(
          subjectId,
          row.subtopic,
          'subtopic',
          parentId,
          row.objectives
        )
      }
    }

    return {
      ...result,
      stats
    }
  }

  const previewRows = async (rawRows) => {
    if (!vid) {
      return bad('Create or select a syllabus version before importing.')
    }

    if (locked) {
      return bad('This syllabus is published. Unpublish it before editing.')
    }

    if (!rawRows.length) {
      return bad('The selected file contains no data rows.')
    }

    try {
      const result = prepareImportRows(rawRows)
      const analysed = await analyseImport(result)

      setPreview(analysed)
      setLastImport(null)

      ok(
        `Preview ready: ${analysed.good.length} valid rows, ` +
        `${analysed.errors.length} problems.`
      )
    } catch (error) {
      bad(`Could not analyse the import: ${error.message}`)
    }
  }

  // --------------------------------------------------
  // CSV AND EXCEL FILE HANDLING
  // --------------------------------------------------

  const runPreview = async () => {
    try {
      const rows = parsePastedCsv(csv)
      if (!rows.length) {
        return bad(
          'Could not find CSV data rows. Check that the first line contains the six column headings.'
        )
      }
      await previewRows(rows)
    } catch (error) {
      bad(`Could not read the pasted CSV data: ${error.message}`)
    }
  }

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })

      await previewRows(readRows(workbook))
    } catch {
      bad(
        'Could not read this file. Please use a valid Excel or CSV file.'
      )
    }

    event.target.value = ''
  }

  const downloadTemplate = () => {
    const rows = [
      {
        body,
        subject: 'Mathematics',
        section: 'Algebra',
        topic: 'Polynomials',
        subtopic: 'Factorisation',
        learning_objective: 'Factorise algebraic expressions'
      },
      {
        body,
        subject: 'Mathematics',
        section: 'Algebra',
        topic: 'Polynomials',
        subtopic: 'Remainder theorem',
        learning_objective: 'Apply the remainder theorem'
      },
      {
        body,
        subject: 'Biology',
        section: 'Ecology',
        topic: 'Ecosystem',
        subtopic: 'Food chains',
        learning_objective: 'Explain food chains'
      }
    ]

    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'Syllabus'
    )

    XLSX.writeFile(
      workbook,
      `${body}_syllabus_import_template.xlsx`
    )
  }

  // --------------------------------------------------
  // IMPORT EXECUTION
  // --------------------------------------------------

  const confirmImport = async () => {
    if (!preview?.good?.length || !vid) return
    if (locked) return bad('Unpublish this syllabus before importing.')

    if (!window.confirm(
      `Import ${preview.good.length} valid rows into this ${body} syllabus version? New subjects will also be created.`
    )) return

    setImporting(true)

    let addedNodes = 0
    let createdSubjects = 0
    let updatedObjectives = 0
    let skippedRows = 0

    const importErrors = []

    try {
      const subjectMap = new Map(
        subjects.map(s => [normalise(s.name), s.id])
      )

      // Create missing subjects first.
      for (const name of preview.newSubjects) {
        const subjectKey = normalise(name)

        if (subjectMap.has(subjectKey)) continue

        const { data, error } = await supabase
          .from('subjects')
          .insert({
            body,
            name: name.trim(),
            category: 'general',
            formats: ['objective', 'theory'],
            active: true
          })
          .select('id')
          .single()

        if (error) {
          const { data: foundSubject } = await supabase
            .from('subjects')
            .select('id, name')
            .eq('body', body)
            .ilike('name', name.trim())
            .maybeSingle()

          if (foundSubject) {
            subjectMap.set(subjectKey, foundSubject.id)
          } else {
            importErrors.push(
              `Could not create subject "${name}": ${error.message}`
            )
          }

          continue
        }

        subjectMap.set(subjectKey, data.id)
        createdSubjects++
      }

      // Load all existing nodes for this version.
      const { data: existingTopics, error: topicLoadError } = await supabase
        .from('syllabus_topics')
        .select('id, title, subject_id, parent_id, node_type, learning_objectives')
        .eq('syllabus_version_id', vid)

      if (topicLoadError) throw topicLoadError

      const nodeMap = new Map()

      ;(existingTopics || []).forEach(t => {
        const key = [
          t.subject_id,
          t.parent_id || 'root',
          t.node_type || 'topic',
          normalise(t.title)
        ].join('|')

        nodeMap.set(key, t)
      })

      const getOrCreateNode = async (
        subjectId,
        title,
        type,
        parentId,
        objectives = []
      ) => {
        if (!title) return null

        const key = [
          subjectId,
          parentId || 'root',
          type,
          normalise(title)
        ].join('|')

        let node = nodeMap.get(key)

        if (!node) {
          const { data, error } = await supabase
            .from('syllabus_topics')
            .insert({
              syllabus_version_id: vid,
              subject_id: subjectId,
              title,
              parent_id: parentId || null,
              node_type: type,
              position: nodeMap.size,
              learning_objectives: objectives
            })
            .select('id, title, subject_id, parent_id, node_type, learning_objectives')
            .single()

          if (error) {
            throw new Error(
              `Could not add "${title}": ${error.message}`
            )
          }

          node = data
          nodeMap.set(key, node)
          addedNodes++
        } else if (objectives.length > 0) {
          const current = Array.isArray(node.learning_objectives)
            ? node.learning_objectives
            : []

          const updated = [...current]
          let changed = false

          objectives.forEach(objective => {
            const exists = updated.some(
              item => normalise(item) === normalise(objective)
            )

            if (!exists) {
              updated.push(objective)
              changed = true
            }
          })

          if (changed) {
            const { error } = await supabase
              .from('syllabus_topics')
              .update({
                learning_objectives: updated
              })
              .eq('id', node.id)

            if (error) throw error

            node.learning_objectives = updated
            nodeMap.set(key, node)
            updatedObjectives++
          }
        }

        return node
      }

      // Build the hierarchy: section > topic > subtopic.
      for (const row of preview.good) {
        const subjectId = subjectMap.get(normalise(row.subject))

        if (!subjectId) {
          skippedRows++

          importErrors.push(
            `Subject "${row.subject}" was not created. Its row was skipped.`
          )

          continue
        }

        try {
          let parentId = null

          if (row.section || row.legacyParent) {
            const sectionTitle = row.section || row.legacyParent

            const section = await getOrCreateNode(
              subjectId,
              sectionTitle,
              'section',
              null,
              []
            )

            parentId = section?.id || null
          }

          if (row.topic) {
            const topic = await getOrCreateNode(
              subjectId,
              row.topic,
              'topic',
              parentId,
              row.subtopic ? [] : row.objectives
            )

            parentId = topic?.id || parentId
          }

          if (row.subtopic) {
            await getOrCreateNode(
              subjectId,
              row.subtopic,
              'subtopic',
              parentId,
              row.objectives
            )
          }
        } catch (error) {
          skippedRows++

          importErrors.push(
            `${row.subject}: ${error.message}`
          )
        }
      }

      // Save the import audit record.
      const { error: auditError } = await supabase
        .from('audit_logs')
        .insert({
          action: 'syllabus_import',
          entity: 'syllabus_version',
          entity_id: vid,
          detail: {
            body,
            added_nodes: addedNodes,
            created_subjects: createdSubjects,
            updated_objectives: updatedObjectives,
            skipped_rows: skippedRows
          }
        })

      if (auditError) {
        importErrors.push(
          `Import completed, but the audit log could not be saved: ${auditError.message}`
        )
      }

      // Keep a visible import report.
      setLastImport({
        addedNodes,
        createdSubjects,
        updatedObjectives,
        skippedRows,
        errors: [...importErrors]
      })

      setPreview(null)
      setCsv('')

      await loadSubjects()
      await loadTopics()

      ok(
        `Import finished. ${addedNodes} new syllabus nodes, ` +
        `${createdSubjects} new subjects, ` +
        `${updatedObjectives} objectives updated, ` +
        `${skippedRows} rows skipped.`
      )
    } catch (error) {
      bad(`Import stopped: ${error.message}`)
    } finally {
      setImporting(false)
    }
  }

  // --------------------------------------------------
  // TOPIC TREE DISPLAY
  // --------------------------------------------------

  const renderNode = (topic, level = 0) => {
    const children = topics.filter(
      t => t.parent_id === topic.id
    )

    return (
      <li key={topic.id} className="my-2">
        <div
          className="rounded-lg border p-3"
          style={{ marginLeft: `${level * 18}px` }}
        >
          {editingNode === topic.id ? (
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Editing {topic.node_type || 'topic'}
              </div>

              <label className="block text-xs font-medium">
                Title
                <input
                  className="input mt-1 w-full"
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  maxLength={250}
                />
              </label>

              <label className="block text-xs font-medium">
                Description (optional)
                <textarea
                  className="input mt-1 w-full"
                  rows={2}
                  value={editDescription}
                  onChange={e => setEditDescription(e.target.value)}
                />
              </label>

              <label className="block text-xs font-medium">
                Learning objectives (one objective per line)
                <textarea
                  className="input mt-1 w-full"
                  rows={4}
                  value={editObjectives}
                  onChange={e => setEditObjectives(e.target.value)}
                  placeholder="Enter one learning objective per line"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-primary"
                  disabled={savingEdit || !editTitle.trim()}
                  onClick={saveEditNode}
                >
                  {savingEdit ? 'Saving...' : 'Save changes'}
                </button>
                <button
                  className="btn-ghost"
                  disabled={savingEdit}
                  onClick={cancelEditNode}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="mr-2 rounded bg-slate-100 px-2 py-1 text-xs font-semibold uppercase">
                  {topic.node_type || 'topic'}
                </span>

                <span className="font-medium">{topic.title}</span>

                {topic.description && (
                  <p className="mt-1 text-xs text-slate-600">
                    {topic.description}
                  </p>
                )}

                {Array.isArray(topic.learning_objectives) &&
                  topic.learning_objectives.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-xs text-slate-600">
                      {topic.learning_objectives.map((objective, i) => (
                        <li key={i}>{objective}</li>
                      ))}
                    </ul>
                  )}
              </div>

              {!locked && (
                <div className="flex shrink-0 gap-3">
                  <button
                    className="text-xs font-medium text-blue-700 hover:underline"
                    onClick={() => startEditNode(topic)}
                  >
                    Edit
                  </button>
                  <button
                    className="text-xs text-red-600 hover:underline"
                    onClick={() => delTopic(topic)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {children.length > 0 && (
          <ul className="mt-1">
            {children.map(child => renderNode(child, level + 1))}
          </ul>
        )}
      </li>
    )
  }

  // --------------------------------------------------
  // PAGE DISPLAY
  // --------------------------------------------------

  return (
    <AppShell title="Syllabus and subjects">

      {/* EXAMINATION BODY TABS */}

      <div className="mb-4 flex gap-2">
        {BODIES.map(b => (
          <button
            key={b}
            onClick={() => setBody(b)}
            className={body === b ? 'btn-primary' : 'btn-ghost'}
          >
            {b}
          </button>
        ))}
      </div>

      {/* NOTIFICATIONS */}

      {msg && (
        <p
          className={`mb-3 text-sm ${
            msg.t === 'ok' ? 'text-green-700' : 'text-red-600'
          }`}
        >
          {msg.m}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">

        {/* SUBJECT MANAGEMENT */}

        <section className="card space-y-3">
          <h2 className="font-semibold text-navy">
            {body} subjects
          </h2>

          <div className="max-h-52 overflow-auto text-sm">
            {subjects.map(s => (
              <div
                key={s.id}
                className="flex items-center justify-between border-b py-1.5"
              >
                <span className={s.active ? '' : 'text-slate-400 line-through'}>
                  {s.name}
                  <span className="text-xs text-slate-500">
                    {' '}{s.category}
                  </span>
                </span>

                <button
                  className="text-xs text-royal hover:underline"
                  onClick={() => toggleSubject(s)}
                >
                  {s.active ? 'Hide' : 'Show'}
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              className="input"
              placeholder="New subject"
              value={ns.name}
              onChange={e => setNs({
                ...ns,
                name: e.target.value
              })}
            />

            <select
              className="input w-36"
              value={ns.category}
              onChange={e => setNs({
                ...ns,
                category: e.target.value
              })}
            >
              {CATS.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            {FORMATS.map(f => (
              <label
                key={f}
                className="flex items-center gap-1"
              >
                <input
                  type="checkbox"
                  checked={ns.formats.includes(f)}
                  onChange={e => setNs({
                    ...ns,
                    formats: e.target.checked
                      ? [...ns.formats, f]
                      : ns.formats.filter(x => x !== f)
                  })}
                />
                {f}
              </label>
            ))}
          </div>

          <button
            className="btn-ghost"
            disabled={!ns.name.trim() || ns.formats.length === 0}
            onClick={addSubject}
          >
            Add subject
          </button>
        </section>

        {/* SYLLABUS VERSION MANAGEMENT */}

        <section className="card space-y-3">
          <h2 className="font-semibold text-navy">
            Syllabus versions
          </h2>

          <div className="grid grid-cols-2 gap-2">
            <input
              className="input"
              placeholder="Exam year"
              value={nv.year}
              onChange={e => setNv({
                ...nv,
                year: e.target.value
              })}
            />

            <input
              className="input"
              placeholder="Version label"
              value={nv.version}
              onChange={e => setNv({
                ...nv,
                version: e.target.value
              })}
            />

            <input
              className="input col-span-2"
              placeholder="Official source (document name or URL)"
              value={nv.source}
              onChange={e => setNv({
                ...nv,
                source: e.target.value
              })}
            />

            <input
              className="input"
              type="date"
              value={nv.date}
              onChange={e => setNv({
                ...nv,
                date: e.target.value
              })}
            />

            <button
              className="btn-ghost"
              disabled={!nv.version.trim()}
              onClick={addVersion}
            >
              Create version
            </button>
          </div>

          <select
            className="input"
            value={vid}
            onChange={e => {
              setVid(e.target.value)
              setSid('')
              setPreview(null)
              setLastImport(null)
              setCsv('')
            }}
          >
            <option value="">Select a version</option>

            {versions.map(v => (
              <option key={v.id} value={v.id}>
                {v.exam_year || '—'} · {v.version} · {v.approval_status}
              </option>
            ))}
          </select>

          {version && (
            <div className="space-y-2 text-sm">
              <div className="text-xs text-slate-600">
                Saved source: {version.source || 'not set'}
                {' · '}
                Saved verification date: {version.date_verified || 'not set'}
              </div>

              {!locked && (
                <div className="rounded-lg border p-3 space-y-2">
                  <h3 className="font-semibold text-sm">
                    Source and verification details
                  </h3>

                  <label className="block text-xs font-medium">
                    Official source (document name or URL)
                    <input
                      className="input mt-1 w-full"
                      value={versionSource}
                      onChange={e => setVersionSource(e.target.value)}
                      placeholder="Enter the official WAEC syllabus document name or URL"
                    />
                  </label>

                  <label className="block text-xs font-medium">
                    Verification date
                    <input
                      className="input mt-1"
                      type="date"
                      value={versionDate}
                      onChange={e => setVersionDate(e.target.value)}
                    />
                  </label>

                  <button
                    className="btn-ghost"
                    disabled={
                      savingVersionMetadata ||
                      !versionSource.trim() ||
                      !versionDate
                    }
                    onClick={saveVersionMetadata}
                  >
                    {savingVersionMetadata ? 'Saving...' : 'Save source and verification date'}
                  </button>
                </div>
              )}

              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                <h3 className="text-sm font-semibold">
                  Syllabus review checklist
                </h3>

                <p className="my-2 text-xs text-slate-700">
                  Review the complete syllabus against the official
                  examination body's source before publishing.
                </p>

                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={reviewConfirmed}
                    onChange={e => setReviewConfirmed(e.target.checked)}
                    disabled={locked}
                  />

                  <span>
                    I have checked the syllabus content against the
                    official source and confirmed that it is accurate.
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-primary"
                  disabled={locked || !reviewConfirmed}
                  onClick={() => setStatus('verified')}
                >
                  Approve and publish
                </button>

                <button
                  className="btn-ghost"
                  disabled={!locked}
                  onClick={() => setStatus('pending')}
                >
                  Unpublish to edit
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* TOPIC MANAGEMENT AND IMPORT CENTRE */}

      {version && (
        <section className="card mt-4 space-y-3">
          <h2 className="font-semibold text-navy">
            Topics

            {locked && (
              <span className="text-xs font-normal text-amber-700">
                {' '}(published: unpublish to edit)
              </span>
            )}
          </h2>

          <select
            className="input max-w-sm"
            value={sid}
            onChange={e => {
              setSid(e.target.value)
              setPreview(null)
              setLastImport(null)
              setCsv('')
            }}
          >
            <option value="">Select subject</option>

            {subjects.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {sid && (
            <>
              {/* TOPIC COUNTS */}

              <div className="rounded-lg bg-slate-50 p-3">
                <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                  {[
                    ['section', 'Sections'],
                    ['topic', 'Topics'],
                    ['subtopic', 'Subtopics']
                  ].map(([type, label]) => (
                    <div key={type} className="rounded bg-white p-2">
                      <p className="text-xl font-bold">
                        {topics.filter(
                          t => t.node_type === type
                        ).length}
                      </p>

                      <p className="text-xs text-slate-500">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>

                {topics.length === 0 ? (
                  <p className="text-sm text-slate-600">
                    No topics yet.
                  </p>
                ) : (
                  <ul>
                    {topics
                      .filter(t => !t.parent_id)
                      .map(topic => renderNode(topic))}
                  </ul>
                )}
              </div>

              {!locked && (
                <>
                  {/* MANUAL TOPIC ENTRY */}

                  <div className="flex flex-wrap gap-2">
                    <input
                      className="input w-64"
                      placeholder="Topic title"
                      value={nt.title}
                      onChange={e => setNt({
                        ...nt,
                        title: e.target.value
                      })}
                    />

                    <select
                      className="input w-56"
                      value={nt.parent}
                      onChange={e => setNt({
                        ...nt,
                        parent: e.target.value
                      })}
                    >
                      <option value="">Top-level topic</option>

                      {topics.map(t => (
                        <option key={t.id} value={t.id}>
                          Under: {t.title}
                        </option>
                      ))}
                    </select>

                    <button
                      className="btn-ghost"
                      disabled={!nt.title.trim()}
                      onClick={addTopic}
                    >
                      Add topic
                    </button>
                  </div>

                  {/* IMPORT CENTRE */}

                  <div className="border-t pt-3 space-y-3">
                    <div>
                      <h3 className="font-semibold">
                        Syllabus Import Centre
                      </h3>

                      <p className="text-xs text-slate-600">
                        Import multiple subjects into this examination-body
                        syllabus version. New subjects will be created
                        automatically and remain unpublished until review.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        className="btn-ghost"
                        onClick={downloadTemplate}
                      >
                        Download Excel template
                      </button>

                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        className="text-xs"
                        onChange={handleFile}
                      />
                    </div>

                    <p className="text-xs text-slate-500">
                      Supported columns: body, subject, section, topic,
                      subtopic, learning_objective.
                      The body column must match the selected examination
                      tab. Separate multiple learning objectives with
                      semicolons or vertical bars.
                    </p>

                    <textarea
                      className="input h-28 font-mono text-xs"
                      placeholder="body,subject,section,topic,subtopic,learning_objective"
                      value={csv}
                      onChange={e => {
                        setCsv(e.target.value)
                        setPreview(null)
                        setLastImport(null)
                      }}
                    />

                    <button
                      className="btn-ghost"
                      disabled={!csv.trim() || importing}
                      onClick={runPreview}
                    >
                      Preview pasted CSV
                    </button>

                    {/* LAST IMPORT REPORT */}

                    {lastImport && (
                      <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-xs space-y-2">
                        <h4 className="font-semibold text-sm text-green-800">
                          Last import report
                        </h4>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {[
                            ['New nodes', lastImport.addedNodes],
                            ['New subjects', lastImport.createdSubjects],
                            ['Objectives updated', lastImport.updatedObjectives],
                            ['Rows skipped', lastImport.skippedRows],
                            ['Import errors', lastImport.errors.length]
                          ].map(([label, count]) => (
                            <div
                              key={label}
                              className="rounded bg-white p-2"
                            >
                              <p className="text-lg font-bold">
                                {count}
                              </p>

                              <p className="text-slate-500">
                                {label}
                              </p>
                            </div>
                          ))}
                        </div>

                        {lastImport.errors.map((error, index) => (
                          <p key={index} className="text-red-600">
                            {error}
                          </p>
                        ))}
                      </div>
                    )}

                    {/* IMPORT PREVIEW */}

                    {preview && (
                      <div className="rounded-lg border bg-slate-50 p-3 text-xs space-y-3">
                        <div>
                          <h4 className="font-semibold text-sm">
                            Import preview
                          </h4>

                          <p>
                            <strong>{preview.good.length}</strong> valid rows
                            {' · '}
                            <strong>{preview.errors.length}</strong> problems
                          </p>
                        </div>

                        {preview.stats && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {[
                              ['New sections', preview.stats.newSections],
                              ['New topics', preview.stats.newTopics],
                              ['New subtopics', preview.stats.newSubtopics],
                              ['Existing nodes', preview.stats.existingNodes],
                              ['Objectives to add', preview.stats.objectivesToAdd],
                              ['Existing objectives', preview.stats.duplicateObjectives]
                            ].map(([label, count]) => (
                              <div
                                key={label}
                                className="rounded border bg-white p-2"
                              >
                                <p className="text-lg font-bold">
                                  {count}
                                </p>

                                <p className="text-slate-500">
                                  {label}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        {preview.newSubjects.length > 0 && (
                          <div>
                            <p className="font-semibold text-amber-800">
                              New subjects to be created:
                            </p>

                            <p>
                              {preview.newSubjects.join(', ')}
                            </p>
                          </div>
                        )}

                        {preview.errors.map((error, i) => (
                          <p key={i} className="text-red-600">
                            {error}
                          </p>
                        ))}

                        <button
                          className="btn-primary"
                          disabled={!preview.good.length || importing}
                          onClick={confirmImport}
                        >
                          {importing
                            ? 'Importing...'
                            : `Import ${preview.good.length} rows`}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </AppShell>
  )
}
