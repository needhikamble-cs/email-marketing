import crypto from 'node:crypto'

import { decryptPassword, encrypt } from './crypto'
import { col, stripId } from './db'
import type { SenderProfile, StoredSenderProfile } from './types'

/** Sender profiles live in the `profiles` collection. Passwords stay AES-256-GCM encrypted. */

const profiles = () => col<StoredSenderProfile>('profiles')

/** Drops the encrypted password before anything crosses to the browser. */
function toPublic(profile: StoredSenderProfile): SenderProfile {
  const { passwordEnc: _passwordEnc, ...rest } = stripId(profile as StoredSenderProfile & { _id?: unknown })
  return rest
}

export async function listProfiles(): Promise<SenderProfile[]> {
  const all = await (await profiles()).find({}).toArray()
  return all.map(toPublic).sort((a, b) => a.label.localeCompare(b.label))
}

export async function getProfile(id: string): Promise<StoredSenderProfile | null> {
  const doc = await (await profiles()).findOne({ id })
  return doc ? (stripId(doc) as StoredSenderProfile) : null
}

/** Resolves a profile and decrypts its password, ready for nodemailer. */
export async function getProfileWithPassword(
  id: string,
): Promise<{ profile: StoredSenderProfile; password: string }> {
  const profile = await getProfile(id)
  if (!profile) throw new Error('Sender profile not found. It may have been deleted.')
  const password = decryptPassword(profile.passwordEnc, profile.label)
  return { profile, password }
}

export interface ProfileInput {
  id?: string
  label: string
  fromName: string
  fromEmail: string
  replyTo: string
  host: string
  port: number
  secure: boolean
  authUser: string
  /** Omit or leave blank when editing to keep the stored password unchanged. */
  password?: string
}

export async function upsertProfile(input: ProfileInput): Promise<SenderProfile> {
  const coll = await profiles()
  const now = new Date().toISOString()
  const existing = input.id ? await coll.findOne({ id: input.id }) : null

  if (!existing && !input.password) {
    throw new Error('An app password is required when creating a new sender profile.')
  }

  const record: StoredSenderProfile = {
    id: existing?.id ?? crypto.randomUUID(),
    label: input.label.trim(),
    fromName: input.fromName.trim(),
    fromEmail: input.fromEmail.trim(),
    replyTo: input.replyTo.trim(),
    host: input.host.trim(),
    port: input.port,
    secure: input.secure,
    authUser: (input.authUser || input.fromEmail).trim(),
    passwordEnc: input.password ? encrypt(input.password) : (existing?.passwordEnc ?? ''),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }

  await coll.replaceOne({ id: record.id }, record, { upsert: true })
  return toPublic(record)
}

export async function deleteProfile(id: string): Promise<boolean> {
  const result = await (await profiles()).deleteOne({ id })
  return result.deletedCount > 0
}
