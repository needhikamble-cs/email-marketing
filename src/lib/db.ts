import { GridFSBucket, MongoClient, type Collection, type Db, type Document } from 'mongodb'

/**
 * MongoDB access. Everything that used to live under data/ now lives here.
 *
 * Connection settings come from environment variables only:
 *   MONGODB_URI  required, e.g. mongodb+srv://user:pass@cluster.mongodb.net
 *   MONGODB_DB   optional, defaults to "envirocare_campaigns"
 *
 * The client is held on globalThis for the same reason the send-run map is:
 * Next.js bundles route handlers separately and reloads modules in dev, so a
 * plain module-level client would open a new connection pool per reload.
 */

interface DbGlobals {
  __envirocareMongo?: Promise<MongoClient>
  __envirocareIndexes?: Promise<void>
}
const g = globalThis as unknown as DbGlobals

export function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim())
}

function getClient(): Promise<MongoClient> {
  if (!g.__envirocareMongo) {
    const uri = process.env.MONGODB_URI?.trim()
    if (!uri) {
      return Promise.reject(
        new Error(
          'MONGODB_URI is not set. Add your MongoDB Atlas connection string to .env.local ' +
            '(see .env.example), then restart the app.',
        ),
      )
    }
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000, ignoreUndefined: true })
    // If the first connect fails, forget it so the next request can retry
    // instead of replaying the same rejected promise forever.
    g.__envirocareMongo = client.connect().catch((err) => {
      g.__envirocareMongo = undefined
      throw new Error(`Could not connect to MongoDB: ${err instanceof Error ? err.message : err}`)
    })
  }
  return g.__envirocareMongo
}

export async function getDb(): Promise<Db> {
  const client = await getClient()
  const db = client.db(process.env.MONGODB_DB?.trim() || 'envirocare_campaigns')
  if (!g.__envirocareIndexes) {
    g.__envirocareIndexes = ensureIndexes(db).catch((err) => {
      g.__envirocareIndexes = undefined
      throw err
    })
  }
  await g.__envirocareIndexes
  return db
}

/** Typed collection helper. Documents use our own string `id` field, not ObjectId. */
export async function col<T extends Document>(name: string): Promise<Collection<T>> {
  return (await getDb()).collection<T>(name)
}

/** Files kept in the Library (images and attachments). Separate from the campaign attachment bucket. */
export async function libraryBucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDb(), { bucketName: 'library' })
}

export async function attachmentBucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDb(), { bucketName: 'attachments' })
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('profiles').createIndex({ id: 1 }, { unique: true }),
    db.collection('templates').createIndex({ id: 1 }, { unique: true }),
    db.collection('suppression').createIndex({ email: 1 }, { unique: true }),
    db.collection('lists').createIndex({ id: 1 }, { unique: true }),
    db.collection('lists').createIndex({ accountId: 1, createdAt: -1 }),
    db.collection('lists').createIndex({ ownerId: 1 }),
    db.collection('list_favorites').createIndex({ userId: 1, listId: 1 }, { unique: true }),
    db.collection('list_favorites').createIndex({ listId: 1 }),
    db.collection('contacts').createIndex({ id: 1 }, { unique: true }),
    db.collection('contacts').createIndex({ listId: 1, seq: 1 }),
    db.collection('contacts').createIndex({ listId: 1, email: 1 }),
    db.collection('contacts').createIndex({ categoryIds: 1 }),
    db.collection('contacts').createIndex({ email: 1 }),
    db.collection('contacts').createIndex({ 'detachedFrom.listId': 1 }, { sparse: true }),
    db.collection('categories').createIndex({ id: 1 }, { unique: true }),
    db.collection('categories').createIndex({ nameKey: 1 }, { unique: true }),
    db.collection('meta').createIndex({ key: 1 }, { unique: true }),
    db.collection('campaigns').createIndex({ id: 1 }, { unique: true }),
    db.collection('campaign_rows').createIndex({ campaignId: 1 }, { unique: true }),
    db.collection('messages').createIndex({ token: 1 }, { unique: true }),
    db.collection('messages').createIndex({ campaignId: 1, email: 1 }),
    db.collection('messages').createIndex({ messageId: 1 }, { sparse: true }),
    db.collection('events').createIndex({ campaignId: 1, type: 1, at: 1 }),
    db.collection('events').createIndex({ token: 1, type: 1, at: 1 }),
    db.collection('messages').createIndex({ campaignId: 1, status: 1 }),
    db.collection('run_results').createIndex({ runId: 1, seq: 1 }),
    db.collection('run_logs').createIndex({ name: 1 }, { unique: true }),
    db.collection('users').createIndex({ id: 1 }, { unique: true }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('library_assets').createIndex({ id: 1 }, { unique: true }),
    db.collection('library_assets').createIndex({ kind: 1, createdAt: -1 }),
    db.collection('library_folders').createIndex({ id: 1 }, { unique: true }),
    db.collection('library_folders').createIndex({ kind: 1, nameKey: 1 }, { unique: true }),
    db.collection('template_categories').createIndex({ id: 1 }, { unique: true }),
    db.collection('template_categories').createIndex({ nameKey: 1 }, { unique: true }),
    db.collection('workflow_templates').createIndex({ id: 1 }, { unique: true }),
    db.collection('form_templates').createIndex({ id: 1 }, { unique: true }),
  ])
  await ensureEventUniqueness(db)
}

/**
 * One-off events (delivered, unsubscribe, bounce) can happen only once per message, so a
 * duplicate is dropped by the database itself. Created separately and non-fatally: if old
 * data already holds a repeat, the index cannot be built, the app still works, and
 * messages.ts guards against repeats in code too.
 */
async function ensureEventUniqueness(db: Db): Promise<void> {
  try {
    await db.collection('events').createIndex(
      { token: 1, type: 1 },
      {
        unique: true,
        name: 'one_off_events_unique',
        partialFilterExpression: { type: { $in: ['delivered', 'unsubscribe', 'bounce'] } },
      },
    )
  } catch (err) {
    console.warn('[db] could not create the one-off events unique index:', err instanceof Error ? err.message : err)
  }
}

/** Removes Mongo's internal _id before a document crosses to the browser. */
export function stripId<T extends { _id?: unknown }>(doc: T): Omit<T, '_id'> {
  const { _id: _ignored, ...rest } = doc
  return rest
}
