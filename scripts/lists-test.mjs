/**
 * Offline checks for the Manage Lists rules (no server, no database):
 * created-date ranges, date display, search, sorting, tags, column matching, permissions.
 *
 *   npm run test:lists
 */
import {
  DEFAULT_EMAIL_COLUMN,
  DEFAULT_HEADERS,
  SORT_KEYS,
  SORT_LABEL,
  canEditList,
  createdRange,
  formatCreated,
  guessContactColumns,
  inRange,
  istDayStart,
  matchColumns,
  matchesSearch,
  newColumns,
  normaliseTags,
  parsePreset,
  parseSort,
  sortRows,
} from '../src/lib/listFilters.ts'

let passed = 0
let failed = 0
function check(label, condition, detail = '') {
  if (condition) {
    passed += 1
    console.log(`  PASS  ${label}`)
  } else {
    failed += 1
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`)
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// 09-Dec-2026 10:30 AM IST = 05:00 UTC
const NOW = new Date('2026-12-09T05:00:00.000Z')

console.log('\nCreated-date ranges (IST)')
{
  const today = createdRange('today', undefined, undefined, NOW)
  check('today starts at 00:00 IST', today.from === '2026-12-08T18:30:00.000Z', today.from)
  check('today ends now', today.to === NOW.toISOString())
  check('a list made this morning is in "today"', inRange('2026-12-09T03:00:00.000Z', today))
  check('a list made at 23:59 yesterday (IST) is not', !inRange('2026-12-08T18:29:00.000Z', today))

  const d7 = createdRange('7d', undefined, undefined, NOW)
  check('last 7 days = today + 6 days before', d7.from === '2026-12-02T18:30:00.000Z', d7.from)
  check('a list made 6 days ago is in last 7 days', inRange('2026-12-03T10:00:00.000Z', d7))
  check('a list made 7 days ago is not', !inRange('2026-12-02T10:00:00.000Z', d7))
  check('last 30 days starts 29 days before today', createdRange('30d', undefined, undefined, NOW).from === '2026-11-09T18:30:00.000Z')
  check('last 90 days starts 89 days before today', createdRange('90d', undefined, undefined, NOW).from === '2026-09-10T18:30:00.000Z')
  check('no preset = no range', eq(createdRange('', undefined, undefined, NOW), {}))

  const c = createdRange('custom', '2026-12-01', '2026-12-05', NOW)
  check('custom start is 00:00 IST of the start day', c.from === '2026-11-30T18:30:00.000Z', c.from)
  check('custom end is the end of the end day (inclusive)', c.to === '2026-12-05T18:29:59.999Z', c.to)
  check('a list made on the end day at 11 pm IST is included', inRange('2026-12-05T17:30:00.000Z', c))
  check('a list made the next morning is not', !inRange('2026-12-05T18:30:00.000Z', c))
  check('custom with only a start date works', createdRange('custom', '2026-12-01', '', NOW).to === undefined)
  check('custom with only an end date works', createdRange('custom', '', '2026-12-05', NOW).from === undefined)
  check('start after end is an error', 'error' in createdRange('custom', '2026-12-09', '2026-12-01', NOW))
  check('a start and end on the same day is fine', !('error' in createdRange('custom', '2026-12-09', '2026-12-09', NOW)))
  check('an impossible date (31-Nov) is an error', 'error' in createdRange('custom', '2026-11-31', '', NOW))
  check('text instead of a date is an error', 'error' in createdRange('custom', 'yesterday', '', NOW))
  check('istDayStart is stable across the day', istDayStart(NOW.getTime()) === istDayStart(NOW.getTime() + 3_600_000))
}

console.log('\nDate display')
{
  const f = formatCreated('2026-12-09T05:00:00.000Z')
  check('date is DD-Mon-YYYY', f.date === '09-Dec-2026', f.date)
  check('time is hh:mm AM/PM in IST', f.time === '10:30 AM', f.time)
  const pm = formatCreated('2026-12-09T09:45:00.000Z')
  check('afternoon shows PM', pm.time === '03:15 PM', pm.time)
  const rollover = formatCreated('2026-12-31T19:00:00.000Z')
  check('IST rolls the date over (00:30 on 01-Jan)', rollover.date === '01-Jan-2027' && rollover.time === '12:30 AM', `${rollover.date} ${rollover.time}`)
  check('a bad date does not crash', formatCreated('nonsense').date === '—')
}

console.log('\nSearch')
{
  const row = { name: 'Marketing Contacts', description: 'Quarterly newsletter', ownerName: 'Asha Rao', tags: ['Food', 'Pune'] }
  check('empty search matches everything', matchesSearch(row, '  '))
  check('matches the name, ignoring case', matchesSearch(row, 'marketing'))
  check('matches the description', matchesSearch(row, 'newsletter'))
  check('matches the owner', matchesSearch(row, 'asha'))
  check('matches a tag', matchesSearch(row, 'pune'))
  check('does not match something else', !matchesSearch(row, 'water'))
  check('a row with no description or tags still works', matchesSearch({ name: 'Plain' }, 'plain'))
}

console.log('\nSorting')
{
  const rows = [
    { name: 'beta', contactCount: 10, createdAt: '2026-12-02T00:00:00.000Z', updatedAt: '2026-12-08T00:00:00.000Z' },
    { name: 'Alpha', contactCount: 150, createdAt: '2026-12-05T00:00:00.000Z', updatedAt: '2026-12-03T00:00:00.000Z' },
    { name: 'gamma 10', contactCount: 3, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z' },
    { name: 'gamma 2', contactCount: 10, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' },
  ]
  const names = (s) => sortRows(rows, s).map((r) => r.name).join(' | ')
  check('recently created', names('created_desc') === 'Alpha | beta | gamma 2 | gamma 10', names('created_desc'))
  check('oldest created', names('created_asc') === 'gamma 2 | gamma 10 | beta | Alpha', names('created_asc'))
  check('name A–Z ignores case and orders numbers naturally', names('name_asc') === 'Alpha | beta | gamma 2 | gamma 10', names('name_asc'))
  check('name Z–A', names('name_desc') === 'gamma 10 | gamma 2 | beta | Alpha', names('name_desc'))
  check('most contacts', names('contacts_desc') === 'Alpha | beta | gamma 2 | gamma 10', names('contacts_desc'))
  check('least contacts', names('contacts_asc') === 'gamma 10 | beta | gamma 2 | Alpha', names('contacts_asc'))
  check('recently updated', names('updated_desc') === 'gamma 10 | beta | Alpha | gamma 2', names('updated_desc'))
  check('sorting does not change the original array', rows[0].name === 'beta')
  check('there are exactly the 7 sort options asked for', SORT_KEYS.length === 7 && SORT_KEYS.every((k) => SORT_LABEL[k]))
  check('an unknown sort falls back to recently created', parseSort('weird') === 'created_desc')
  check('an unknown date preset is ignored', parsePreset('weird') === '' && parsePreset('30d') === '30d')
}

console.log('\nTags')
{
  check('trims, drops blanks and repeats (any case)', eq(normaliseTags([' Food ', 'food', '', 'Water  Lab', 'WATER lab']), ['Food', 'Water Lab']))
  check('keeps the first spelling', normaliseTags(['PUNE', 'pune'])[0] === 'PUNE')
  check('caps at 10 tags', normaliseTags(Array.from({ length: 25 }, (_, i) => `t${i}`)).length === 10)
  check('cuts a tag at 30 characters', normaliseTags(['x'.repeat(80)])[0].length === 30)
  check('anything that is not a list gives no tags', eq(normaliseTags('food'), []) && eq(normaliseTags(undefined), []))
  check('non-text items are ignored', eq(normaliseTags([1, null, 'ok']), ['ok']))
}

console.log('\nColumn matching (import into an existing list)')
{
  const target = ['Client name', 'Email', 'City']
  const m = matchColumns(target, ['CLIENT_NAME', 'email', 'Phone'])
  check('matches by name ignoring case and punctuation', m['Client name'] === 'CLIENT_NAME' && m.Email === 'email')
  check('a column the sheet lacks is simply not matched', m.City === undefined)
  check('finds the new columns', eq(newColumns(target, ['CLIENT_NAME', 'email', 'Phone', 'phone']), ['Phone']))
  check('no new columns when all match', eq(newColumns(target, ['client name', 'EMAIL', 'city']), []))
  check('ignores a blank header', eq(newColumns(target, ['', '  ']), []))
  check('a new empty list starts with a name and an email column', eq(DEFAULT_HEADERS, ['Client name', 'Email']) && DEFAULT_EMAIL_COLUMN === 'Email')
}

console.log('\nWho can change a list')
{
  const admin = { id: 'a1', role: 'admin' }
  const staff = { id: 'u1', role: 'user' }
  const other = { id: 'u2', role: 'user' }
  check('an administrator can change any list', canEditList({ ownerId: 'u2' }, admin))
  check('the owner can change their own list', canEditList({ ownerId: 'u1' }, staff))
  check('another staff member cannot', !canEditList({ ownerId: 'u1' }, other))
  check('a list with no owner (older lists) stays editable by staff', canEditList({}, staff))
}

// --- Which sheet column is the company / name / mobile (the All contacts table) ---------------------
{
  const std = guessContactColumns(['Email', 'Company Name', 'First Name', 'Last Name', 'Mobile'], 'Email')
  check('standard headers are found', std.company === 'Company Name' && std.firstName === 'First Name' && std.lastName === 'Last Name' && std.mobile === 'Mobile', JSON.stringify(std))
  const alt = guessContactColumns(['E-mail', 'Name', 'Organisation', 'Phone No.'], 'E-mail')
  check('a single "Name" column stands in for the first name', alt.firstName === 'Name' && alt.lastName === undefined, JSON.stringify(alt))
  check('organisation and phone variants are found', alt.company === 'Organisation' && alt.mobile === 'Phone No.', JSON.stringify(alt))
  const none = guessContactColumns(['Email', 'City', 'Client Name'], 'Email')
  check('unrelated headers (and "client name") are not guessed', !none.company && !none.firstName && !none.lastName && !none.mobile, JSON.stringify(none))
  const mail = guessContactColumns(['Email', 'Alternate Email', 'Company'], 'Email')
  check('email-like columns are never used', mail.company === 'Company' && !mail.firstName, JSON.stringify(mail))
  const dup = Object.values(guessContactColumns(['Email', 'Name', 'Contact Person'], 'Email')).filter(Boolean)
  check('one column is never used twice', new Set(dup).size === dup.length, JSON.stringify(dup))
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
