'use client'

import Link from 'next/link'

import { CategoryBadges } from '@/components/categories/CategoryPicker'
import { Menu, MenuItem } from '@/components/lists/Menu'
import { ZIcon, ZP } from '@/components/zc/icons'
import { Spinner } from '@/components/ui'
import type { AllContactRow, ContactSortKey } from '@/lib/allContacts'
import { formatCreated } from '@/lib/listFilters'

export interface ColumnDef {
  id: string
  label: string
  /** Server sort key. Columns without one are not sortable. */
  sort?: ContactSortKey
  /** Width in pixels (the table is fixed-layout so long values are cut with an ellipsis). */
  width: number
  /** Cannot be hidden. */
  fixed?: boolean
  /** Shown until the person changes the columns. */
  byDefault?: boolean
}

export const COLUMNS: ColumnDef[] = [
  { id: 'email', label: 'Contact Email', sort: 'email', width: 207, fixed: true, byDefault: true },
  { id: 'company', label: 'Company Name', sort: 'company', width: 151, byDefault: true },
  { id: 'firstName', label: 'First Name', sort: 'firstName', width: 151, byDefault: true },
  { id: 'lastName', label: 'Last Name', sort: 'lastName', width: 151, byDefault: true },
  { id: 'mobile', label: 'Mobile', sort: 'mobile', width: 135, byDefault: true },
  { id: 'list', label: 'List', sort: 'list', width: 170 },
  { id: 'owner', label: 'List Owner', width: 140 },
  { id: 'topics', label: 'Topics', width: 170 },
  { id: 'status', label: 'Status', width: 130 },
  { id: 'created', label: 'Added On', sort: 'created', width: 120 },
]
export const DEFAULT_COLUMNS = COLUMNS.filter((c) => c.byDefault).map((c) => c.id)

/** Masks the middle of an address, e.g. "ra***@example.com", for the on-screen table. */
function mask(email: string) {
  const at = email.indexOf('@')
  if (at < 1) return email
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`
}

const SORT_WORDS: Partial<Record<ContactSortKey, [string, string]>> = {
  created: ['Oldest first', 'Newest first'],
}

function Dash() {
  return <span>--</span>
}

export function ContactsTable({
  rows,
  columns,
  sort,
  dir,
  onSort,
  selected,
  onSelect,
  reveal,
  loading,
  topics,
  emptyText,
}: {
  rows: AllContactRow[]
  columns: string[]
  sort: ContactSortKey
  dir: 'asc' | 'desc'
  onSort: (key: ContactSortKey, dir: 'asc' | 'desc') => void
  selected: Set<string>
  onSelect: (next: Set<string>) => void
  reveal: boolean
  loading: boolean
  topics: { id: string; name: string }[]
  emptyText: string
}) {
  const cols = COLUMNS.filter((c) => c.fixed || columns.includes(c.id))
  const allPicked = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const somePicked = rows.some((r) => selected.has(r.id))
  const minWidth = 42 + cols.reduce((n, c) => n + c.width, 0)

  return (
    <div className="zc-scroll overflow-x-auto">
      <table className="w-full table-fixed border-collapse text-[14px] text-zc-text" style={{ minWidth }}>
        <colgroup>
          <col style={{ width: 42 }} />
          {cols.map((c) => (
            <col key={c.id} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="h-[40px] border-b border-[#f4f4f4] text-left">
            <th className="pl-[15px] font-normal">
              <input
                type="checkbox"
                className="zc-check"
                aria-label="Select all contacts on this page"
                checked={allPicked}
                ref={(el) => {
                  if (el) el.indeterminate = somePicked && !allPicked
                }}
                onChange={(e) => onSelect(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
              />
            </th>
            {cols.map((c) => {
              const active = c.sort && sort === c.sort
              const words = (c.sort && SORT_WORDS[c.sort]) ?? ['Sort A → Z', 'Sort Z → A']
              return (
                <th key={c.id} className="pr-2 font-normal" aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <span className="flex items-center gap-2">
                    <span className="truncate">{c.label}</span>
                    {c.sort && (
                      <Menu
                        fixed
                        ariaLabel={`Sort by ${c.label}`}
                        menuClassName="min-w-40"
                        className={`flex h-5 w-5 items-center justify-center rounded-[3px] hover:bg-zc-hover ${active ? 'text-zc-orange' : 'text-[#767676]'}`}
                        label={<ZIcon d={ZP.filterLines} size={15} strokeWidth={1.8} />}
                      >
                        {(close) => (
                          <>
                            <MenuItem
                              onClick={() => {
                                onSort(c.sort!, 'asc')
                                close()
                              }}
                            >
                              {active && dir === 'asc' ? '✓ ' : ''}
                              {words[0]}
                            </MenuItem>
                            <MenuItem
                              onClick={() => {
                                onSort(c.sort!, 'desc')
                                close()
                              }}
                            >
                              {active && dir === 'desc' ? '✓ ' : ''}
                              {words[1]}
                            </MenuItem>
                          </>
                        )}
                      </Menu>
                    )}
                  </span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {loading && rows.length === 0 && (
            <tr>
              <td colSpan={cols.length + 1} className="px-4 py-10 text-center text-zc-muted">
                <span className="inline-flex items-center gap-2">
                  <Spinner /> Loading contacts…
                </span>
              </td>
            </tr>
          )}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={cols.length + 1} className="px-4 py-10 text-center text-zc-muted">
                {emptyText}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.id} className={`h-[49px] hover:bg-[#fafafa] ${selected.has(r.id) ? 'bg-[#f3f9fe]' : ''}`}>
              <td className="pl-[15px]">
                <input
                  type="checkbox"
                  className="zc-check"
                  aria-label={`Select ${mask(r.email)}`}
                  checked={selected.has(r.id)}
                  onChange={(e) => {
                    const next = new Set(selected)
                    if (e.target.checked) next.add(r.id)
                    else next.delete(r.id)
                    onSelect(next)
                  }}
                />
              </td>
              {cols.map((c) => (
                <td key={c.id} className="truncate pr-3" title={cellTitle(c.id, r, reveal)}>
                  {cell(c.id, r, reveal, topics)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function cellTitle(id: string, r: AllContactRow, reveal: boolean): string | undefined {
  switch (id) {
    case 'email':
      return reveal ? r.email : undefined
    case 'company':
      return r.company || undefined
    case 'firstName':
      return r.firstName || undefined
    case 'lastName':
      return r.lastName || undefined
    case 'list':
      return r.detached ? undefined : r.listName
    default:
      return undefined
  }
}

function cell(id: string, r: AllContactRow, reveal: boolean, topics: { id: string; name: string }[]) {
  switch (id) {
    case 'email': {
      const text = reveal ? r.email : mask(r.email)
      return r.listId ? (
        <Link href={`/contacts/${r.listId}?q=${encodeURIComponent(r.email)}`} className="text-zc-link hover:underline" title="Open this contact in its list">
          {text}
        </Link>
      ) : (
        <span className="text-zc-link">{text}</span>
      )
    }
    case 'company':
      return r.company || <Dash />
    case 'firstName':
      return r.firstName || <Dash />
    case 'lastName':
      return r.lastName || <Dash />
    case 'mobile':
      return r.mobile || <Dash />
    case 'list':
      return r.detached ? (
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800" title={`Was in "${r.listName}", which was deleted`}>
          Not in any list
        </span>
      ) : (
        <>
          <Link href={`/contacts/${r.listId}`} className="text-zc-link hover:underline">
            {r.listName}
          </Link>
          {r.listCount > 1 && <span className="ml-1 text-xs text-zc-muted">+{r.listCount - 1} more</span>}
        </>
      )
    case 'owner':
      return r.ownerName || <Dash />
    case 'topics':
      return <CategoryBadges ids={r.categoryIds} categories={topics} />
    case 'status':
      return (
        <span className="text-xs">
          {r.unsubscribed && <span className="mr-1 rounded bg-red-100 px-2 py-0.5 font-bold text-red-800">Unsubscribed</span>}
          {r.suppressed && <span className="mr-1 rounded bg-red-100 px-2 py-0.5 font-bold text-red-800">Do-not-send</span>}
          {!r.valid && <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-800">Invalid</span>}
          {r.valid && !r.unsubscribed && !r.suppressed && <span className="text-zc-muted">Active</span>}
        </span>
      )
    case 'created':
      return formatCreated(r.createdAt).date
    default:
      return null
  }
}
