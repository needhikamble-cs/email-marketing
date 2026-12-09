'use client'

import { ChipSelect, FilterSection } from '@/components/zc/ui'

export interface ContactFilters {
  ownersOn: boolean
  owners: string[]
  tagsOn: boolean
  tags: string[]
  topicsOn: boolean
  topics: string[]
  activityOn: boolean
  activity: string[]
  listOn: boolean
  listId: string
}

export const NO_CONTACT_FILTERS: ContactFilters = {
  ownersOn: false,
  owners: [],
  tagsOn: false,
  tags: [],
  topicsOn: false,
  topics: [],
  activityOn: false,
  activity: [],
  listOn: false,
  listId: '',
}

/** How many filters are doing something right now. */
export const activeFilterCount = (f: ContactFilters) =>
  (f.owners.length ? 1 : 0) + (f.tags.length ? 1 : 0) + (f.topics.length ? 1 : 0) + (f.activity.length ? 1 : 0) + (f.listId ? 1 : 0)

/** Topic filter value for "contacts with no topic" (the same value the server uses). */
export const NO_TOPIC = 'none'

export const ACTIVITY_OPTIONS = [
  { id: 'opened', label: 'Opened an email' },
  { id: 'clicked', label: 'Clicked a link' },
  { id: 'bounced', label: 'Bounced' },
]

export function ContactFilterPanel({
  filters,
  onChange,
  onClear,
  owners,
  tags,
  topics,
  lists,
  meId,
}: {
  filters: ContactFilters
  onChange: (patch: Partial<ContactFilters>) => void
  onClear: () => void
  owners: { id: string; name: string }[]
  tags: string[]
  topics: { id: string; name: string }[]
  lists: { id: string; name: string }[]
  meId: string
}) {
  const ownerOptions = [
    ...(meId ? [{ id: meId, label: 'Me' }] : []),
    ...owners.filter((o) => o.id !== meId).map((o) => ({ id: o.id, label: o.name })),
  ]
  const active = activeFilterCount(filters)
  return (
    <div>
      <div className="mb-[9px] flex h-5 items-center justify-between">
        <h2 className="text-[16px] tracking-[0.01em] text-zc-muted uppercase">Filter by</h2>
        {active > 0 && (
          <button type="button" onClick={onClear} className="text-[13px] text-zc-link hover:underline">
            Clear filters
          </button>
        )}
      </div>

      <FilterSection label="Contact Owner" checked={filters.ownersOn} onChange={(on) => onChange(on ? { ownersOn: true } : { ownersOn: false, owners: [] })}>
        <ChipSelect ariaLabel="Choose contact owners" options={ownerOptions} value={filters.owners} onChange={(owners) => onChange({ owners })} />
        <p className="mt-1.5 text-[12px] text-zc-muted">The owner of the list a contact is in.</p>
      </FilterSection>

      <FilterSection label="Tags" checked={filters.tagsOn} onChange={(on) => onChange(on ? { tagsOn: true } : { tagsOn: false, tags: [] })}>
        <ChipSelect
          ariaLabel="Choose tags"
          options={tags.map((t) => ({ id: t, label: t }))}
          value={filters.tags}
          onChange={(tags) => onChange({ tags })}
          emptyText="No list has a tag yet. Add tags when you create or edit a list."
        />
        <p className="mt-1.5 text-[12px] text-zc-muted">Tags set on the list a contact is in.</p>
      </FilterSection>

      <FilterSection label="Associated Topics" checked={filters.topicsOn} onChange={(on) => onChange(on ? { topicsOn: true } : { topicsOn: false, topics: [] })}>
        <ChipSelect
          ariaLabel="Choose topics"
          options={[...topics.map((t) => ({ id: t.id, label: t.name })), { id: NO_TOPIC, label: 'No topic' }]}
          value={filters.topics}
          onChange={(topics) => onChange({ topics })}
        />
      </FilterSection>

      <FilterSection label="Activity" checked={filters.activityOn} onChange={(on) => onChange(on ? { activityOn: true } : { activityOn: false, activity: [] })}>
        <ChipSelect ariaLabel="Choose activity" options={ACTIVITY_OPTIONS} value={filters.activity} onChange={(activity) => onChange({ activity })} />
        <p className="mt-1.5 text-[12px] text-zc-muted">From your sent campaigns, matched by email address.</p>
      </FilterSection>

      <FilterSection label="List" checked={filters.listOn} onChange={(on) => onChange(on ? { listOn: true } : { listOn: false, listId: '' })}>
        <select
          aria-label="Choose a list"
          className="w-full rounded-[3px] border border-zc-line bg-white px-3 py-2 text-[14px] text-zc-text"
          value={filters.listId}
          onChange={(e) => onChange({ listId: e.target.value })}
        >
          <option value="">Every list</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </FilterSection>
    </div>
  )
}
