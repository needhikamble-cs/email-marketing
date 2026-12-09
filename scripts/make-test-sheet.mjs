/**
 * Generates a small recipient sheet for exercising the app without touching a
 * real client list.
 *
 *   node scripts/make-test-sheet.mjs your.name@envirocare.co.in
 *
 * Deliberately includes the failure cases worth testing: a valid address, an
 * address with an "&" in the client name (HTML escaping), a malformed address,
 * a duplicate, and a row with a blank merge value.
 */
import ExcelJS from 'exceljs'

const yourEmail = process.argv[2]
if (!yourEmail) {
  console.error('Usage: node scripts/make-test-sheet.mjs your.name@envirocare.co.in')
  process.exit(1)
}

const workbook = new ExcelJS.Workbook()
const sheet = workbook.addWorksheet('Clients')

sheet.addRow(['Email', 'Client name', 'Contact person'])
sheet.addRow([yourEmail, 'Britannia & Co. Foods', 'Test One'])
sheet.addRow([yourEmail, 'Sunrise Exports Pvt. Ltd.', 'Test Two'])
sheet.addRow([yourEmail, '', 'Test Three (blank client name — should warn)'])
sheet.addRow(['notanemail', 'Bad Address Ltd.', 'Test Four (should be blocked)'])
sheet.addRow([yourEmail, 'Duplicate Row Ltd.', 'Test Five (duplicate — should be blocked)'])

sheet.columns.forEach((column) => {
  column.width = 34
})

await workbook.xlsx.writeFile('test-recipients.xlsx')
console.log('Wrote test-recipients.xlsx')
console.log('Expected on upload: 6 rows, 3 sendable, 2 blocked, 1 blank value warning.')
