/**
 * One-time migration: copies the old data/ folder into MongoDB.
 *
 *   node --env-file=.env.local scripts/migrate-data-to-mongo.mjs --dry-run
 *   node --env-file=.env.local scripts/migrate-data-to-mongo.mjs
 *
 * - Safe to run more than once: records are matched on their id / name / email
 *   and replaced, never duplicated.
 * - Never deletes anything in data/ or in MongoDB. Keep data/ as a backup.
 * - APP_SECRET must be the SAME value that encrypted data/profiles.json,
 *   otherwise the migrated passwords cannot be decrypted.
 */
import fs from 'node:fs/promises'
import path from 'node:path'

import { MongoClient } from 'mongodb'

const DRY = process.argv.includes('--dry-run')
const DATA = path.resolve(process.env.DATA_DIR || 'data')

const uri = process.env.MONGODB_URI?.trim()
if (!uri) {
  console.error('MONGODB_URI is not set. Run with: node --env-file=.env.local scripts/migrate-data-to-mongo.mjs')
  process.exit(1)
}

const stripBom = (t) => t.replace(/^\uFEFF/, '')
const readText = (f) => fs.readFile(f, 'utf8').catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e)))

function parseCsvLine(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1 } else q = false
      } else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

const report = []
const note = (label, found, written) => report.push({ what: label, found, [DRY ? 'would write' : 'written']: written })

async function main() {
  console.log(`\n${DRY ? 'DRY RUN — nothing will be written.\n' : ''}Source: ${DATA}\n`)
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 })
  await client.connect()
  const db = client.db(process.env.MONGODB_DB?.trim() || 'envirocare_campaigns')

  try {
    // --- profiles -----------------------------------------------------------
    const profilesRaw = await readText(path.join(DATA, 'profiles.json'))
    const profiles = profilesRaw?.trim() ? JSON.parse(stripBom(profilesRaw)) : []
    for (const p of profiles) {
      if (!DRY) await db.collection('profiles').replaceOne({ id: p.id }, p, { upsert: true })
    }
    note('sender profiles', profiles.length, profiles.length)

    // --- templates ----------------------------------------------------------
    const indexRaw = await readText(path.join(DATA, 'templates', 'index.json'))
    const index = indexRaw?.trim() ? JSON.parse(stripBom(indexRaw)) : []
    let tplWritten = 0
    for (const t of index) {
      const html = await readText(path.join(DATA, 'templates', t.filename))
      if (html === null) {
        console.warn(`  skipped template "${t.name}": file ${t.filename} is missing`)
        continue
      }
      const doc = {
        ...t,
        filename: t.filename.replace(/-[0-9a-f]{8}\.html$/, '.html'),
        html: stripBom(html),
        // Fields added in the template editor step. Old files are HTML-only.
        subject: '',
        mode: 'html',
        createdAt: t.savedAt,
        updatedAt: t.savedAt,
      }
      if (!DRY) await db.collection('templates').replaceOne({ id: t.id }, doc, { upsert: true })
      tplWritten += 1
    }
    note('templates', index.length, tplWritten)

    // --- suppression --------------------------------------------------------
    const supRaw = await readText(path.join(DATA, 'suppression.csv'))
    const lines = supRaw ? stripBom(supRaw).split(/\r?\n/).slice(1).filter((l) => l.trim()) : []
    let supWritten = 0
    for (const line of lines) {
      const [email, reason, addedAt] = parseCsvLine(line)
      if (!email) continue
      const doc = { email: email.toLowerCase(), reason: reason ?? '', addedAt: addedAt ?? '' }
      if (!DRY) await db.collection('suppression').updateOne({ email: doc.email }, { $setOnInsert: doc }, { upsert: true })
      supWritten += 1
    }
    note('do-not-send addresses', lines.length, supWritten)

    // --- logs ---------------------------------------------------------------
    const logNames = (await fs.readdir(path.join(DATA, 'logs')).catch(() => [])).filter((n) => n.endsWith('.csv'))
    for (const name of logNames) {
      const csv = await fs.readFile(path.join(DATA, 'logs', name), 'utf8')
      const stat = await fs.stat(path.join(DATA, 'logs', name))
      const doc = {
        name,
        runId: name.split('_')[0],
        kind: name.endsWith('_failures.csv') ? 'failures' : 'results',
        csv,
        sizeBytes: Buffer.byteLength(csv, 'utf8'),
        modifiedAt: stat.mtime.toISOString(),
      }
      if (!DRY) await db.collection('run_logs').replaceOne({ name }, doc, { upsert: true })
    }
    note('send logs (CSV)', logNames.length, logNames.length)

    // --- attachments --------------------------------------------------------
    const atts = await fs.readdir(path.join(DATA, 'attachments')).catch(() => [])
    note('attachments (not migrated: only used by campaigns that were never saved)', atts.length, 0)
  } finally {
    await client.close()
  }

  console.table(report)
  console.log(DRY ? 'Dry run finished. Run again without --dry-run to copy the data.' : 'Migration finished. Keep data/ as a backup until you have checked the app.')
}

main().catch((err) => {
  console.error('\nMigration failed:', err.message)
  process.exit(1)
})
