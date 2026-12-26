import { createHash, randomUUID } from 'node:crypto'
import pkg from './package.json' with { type: 'json' }

// Release policy: only bump a content version when historical results need a
// new model call. UI, accounting and local indicator migrations are free.
export const release = Object.freeze({
  pluginVersion: pkg.version,
  briefingVersion: 1,
  lessonsVersion: 1,
})

export function initializeRevisions(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS briefing_parts(
    session TEXT, id TEXT, part TEXT, version INTEGER, pluginVersion TEXT,
    provider TEXT, model TEXT, saved INTEGER, tokens INTEGER, lessons TEXT,
    PRIMARY KEY(session,id,part));
    CREATE TABLE IF NOT EXISTS briefing_updates(
    session TEXT, id TEXT, target TEXT, attempt TEXT, pluginVersion TEXT,
    provider TEXT, model TEXT, saved INTEGER, result TEXT, error TEXT,
    PRIMARY KEY(session,id,target))`)
}

export function atomic(db, write) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = write()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// A completed lesson pass is represented by a row, including when lessons=[].
// A missing row is not equivalent to an empty result.
export function savePart(db, session, id, part, version, source, lessons = null, migrate = false) {
  const insert = migrate ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE'
  db.prepare(`${insert} INTO briefing_parts VALUES(?,?,?,?,?,?,?,?,?,?)`).run(
    session, id, part, version, source.pluginVersion, source.provider, source.model,
    source.saved, source.tokens, lessons && JSON.stringify(lessons),
  )
}

export function lastUsage(db, session, id) {
  return db.prepare('SELECT tokens FROM briefing_calls WHERE session=? AND id=? ORDER BY rowid DESC LIMIT 1')
    .get(session, id)
}

function migrateHistory(db, session, rows, jobs, parts) {
  for (const row of rows) {
    if (!row.report || parts.has(row.id)) continue
    const usage = lastUsage(db, session, row.id)
    const report = JSON.parse(row.report)
    // 0.4.1 introduced both metering and lessons. A call row exists even
    // when the provider did not return counters or the model found no lesson.
    const processed = !!usage || Array.isArray(report.lessons)
    const source = { ...row, pluginVersion: processed ? '0.4.1' : null, tokens: usage?.tokens ?? null }
    const job = jobs.find((x) => x.id === row.id)
    const lessons = processed && !job.seed ? (report.lessons ?? []) : null
    if (lessons?.length) {
      const signals = job.collect?.()
      for (const lesson of lessons) {
        const matches = Object.values(signals?.indicators ?? {}).filter((x) => x.metric === lesson.metric)
        lesson.indicator = matches.length === 1 && signals.metrics[lesson.metric] === lesson.value
          ? matches[0].text : null
      }
    }
    atomic(db, () => {
      savePart(db, session, row.id, 'briefing', 1, source, null, true)
      if (lessons) savePart(db, session, row.id, 'lessons', 1, source, lessons, true)
    })
  }
}

function loadParts(db, session, part) {
  return new Map(db.prepare('SELECT * FROM briefing_parts WHERE session=? AND part=?')
    .all(session, part).map((row) => [row.id, row]))
}

function metadata(brief, lesson) {
  const details = (x) => x && ({
    pluginVersion: x.pluginVersion, provider: x.provider, model: x.model,
    generatedAt: x.saved, tokens: x.tokens, status: 'complete',
  })
  return {
    ...details(brief), briefingVersion: brief?.version ?? 0, lessonsVersion: lesson?.version ?? 0,
    lessons: details(lesson) ?? { status: 'missing' },
  }
}

export function planUpdate(db, session, jobs, rows, versions, configured, selection, initialize) {
  let briefs = loadParts(db, session, 'briefing')
  if (rows.some((row) => row.report && !briefs.has(row.id))) {
    migrateHistory(db, session, rows, jobs, briefs)
    briefs = loadParts(db, session, 'briefing')
  }
  const lessons = loadParts(db, session, 'lessons')
  const frames = new Map(rows.map((row) => [row.id, row]))
  const lessonFrames = []
  const tasks = []
  const models = new Set()
  const checkpoints = db.prepare('SELECT * FROM briefing_updates WHERE session=? AND id=? AND target=?')
  const complete = initialize || rows.length > 0 && rows.every((x) => x.report && !x.pending && !x.error)
  let parent
  for (const item of jobs) {
    const { id, turn } = item
    const row = frames.get(id)
    const brief = briefs.get(id)
    const lesson = lessons.get(id)
    const meta = metadata(brief, lesson)
    if (row) row.metadata = meta
    if (lesson) lessonFrames.push({ id, turn, metadata: meta, lessons: JSON.parse(lesson.lessons) })
    if (!complete) continue
    const needsBrief = !!row && meta.briefingVersion < versions.briefingVersion
    const needsLessons = meta.lessonsVersion < versions.lessonsVersion
    // A collapsed legacy seed covers several turns. Never attribute a lesson
    // inferred from the whole seed to the last turn.
    const modes = item.seed && needsBrief && needsLessons
      ? [[true, false], [false, true]] : [[needsBrief, needsLessons]]
    for (const [main, extract] of modes) {
      if (!main && !extract) continue
      const [provider, model] = selection(configured, item)
      const target = [main ? versions.briefingVersion : 0, extract ? versions.lessonsVersion : 0].join('/')
      const checkpoint = checkpoints.get(session, id, target)
      if (!checkpoint?.result) models.add(provider && model ? provider + ' / ' + model : '—')
      tasks.push({ item, parent, main, extract, target, checkpoint, provider, model })
    }
    if (row) parent = id
  }
  const remaining = tasks.filter((x) => !x.checkpoint?.result)
  const interrupted = remaining.find((x) => x.checkpoint?.error)
  const last = interrupted?.checkpoint
  const updating = last?.error === 'REVIEW_UNKNOWN' && Date.now() - last.saved < 125000
  const unavailable = models.has('—')
  // Confirmation covers exactly the displayed session, routes, versions and
  // remaining work. A stale UI cannot authorize more requests after an edit.
  const key = !tasks.length || updating || configured === 'off' || unavailable ? null :
    createHash('sha256').update(JSON.stringify([session, configured, jobs.at(-1)?.id,
      tasks.map((x) => [x.item.id, x.target, x.provider, x.model, x.checkpoint?.attempt, !!x.checkpoint?.result]),
    ])).digest('hex')
  const usage = db.prepare(`SELECT SUM(tokens) AS tokens, COUNT(*) AS calls, COUNT(tokens) AS reported
    FROM briefing_calls WHERE session=? AND id LIKE 'update:%'`).get(session)
  const plan = {
    ...versions, complete, initialize, key, total: tasks.length, remaining: remaining.length,
    briefing: tasks.filter((x) => x.main).length, lessons: tasks.filter((x) => x.extract).length,
    models: [...models], usage, updating, error: unavailable && configured !== 'off' ? 'MODEL_UNAVAILABLE' : last?.error,
    failedTurn: interrupted?.item.turn,
  }
  return { tasks, lessonFrames, plan }
}

// A durable claim prevents two hosts from dispatching the same confirmed call.
export function claimUpdate(db, session, task, versions) {
  return atomic(db, () => claim(db, session, task, versions))
}

function claim(db, session, task, versions) {
  const attempt = 'update:' + randomUUID()
  const { item, provider, model, target, checkpoint } = task
  // The queued job can outlive a competing host's entire update.
  const part = db.prepare('SELECT version FROM briefing_parts WHERE session=? AND id=? AND part=?')
  if (task.main && part.get(session, item.id, 'briefing')?.version >= versions.briefingVersion) return null
  if (task.extract && part.get(session, item.id, 'lessons')?.version >= versions.lessonsVersion) return null
  const claim = db.prepare(`INSERT INTO briefing_updates VALUES(?,?,?,?,?,?,?,?,NULL,'REVIEW_UNKNOWN')
    ON CONFLICT(session,id,target) DO UPDATE SET attempt=excluded.attempt, pluginVersion=excluded.pluginVersion,
    provider=excluded.provider, model=excluded.model, saved=excluded.saved, error=excluded.error
    WHERE result IS NULL AND attempt=?`).run(
    session, item.id, target, attempt, versions.pluginVersion, provider, model, Date.now(),
    checkpoint?.attempt ?? null,
  )
  return claim.changes ? attempt : null
}

export function checkpointUpdate(db, session, attempt, result, error) {
  const saved = Date.now()
  const changed = db.prepare('UPDATE briefing_updates SET saved=?,result=?,error=? WHERE session=? AND attempt=?')
    .run(saved, result && JSON.stringify(result), error, session, attempt)
  return changed.changes > 0
}

// Publish all parts in one transaction. Until then every reader sees the last
// usable generation, even after a crash halfway through a long backfill.
export function publishUpdate(db, session, tasks, versions) {
  atomic(db, () => {
    for (const { item, main, extract, target } of tasks) {
      const staged = db.prepare('SELECT * FROM briefing_updates WHERE session=? AND id=? AND target=?')
        .get(session, item.id, target)
      if (!staged?.result) throw new Error('Missing checkpoint')
      const result = JSON.parse(staged.result)
      const source = { ...staged, tokens: lastUsage(db, session, staged.attempt)?.tokens ?? null }
      if (main) {
        db.prepare('INSERT OR REPLACE INTO briefings VALUES(?,?,?,?,?,NULL,?)')
          .run(session, item.id, source.provider, source.model, JSON.stringify(result.report), source.saved)
        savePart(db, session, item.id, 'briefing', versions.briefingVersion, source)
      }
      if (extract) savePart(db, session, item.id, 'lessons', versions.lessonsVersion, source, result.lessons)
      db.prepare('DELETE FROM briefing_updates WHERE session=? AND id=? AND target=?')
        .run(session, item.id, target)
    }
  })
}
