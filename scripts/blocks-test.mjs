/**
 * Offline test of the email block compiler. No server, no database.
 *   npm run test:blocks
 */
import { compileBlocks, createBlock, safeUrl, starterBlocks } from '../src/lib/blocks.ts'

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

console.log('\nBlock compiler test\n')

const starter = compileBlocks(starterBlocks())
check('starter template is a full HTML document', /^<!DOCTYPE html>/.test(starter) && starter.includes('</html>'))
check('placeholders pass through untouched', starter.includes('{{Client name}}'))
check('starter has unsubscribe wording (preflight stays quiet)', /unsubscribe/i.test(starter))

const text = { ...createBlock('text'), text: '<script>alert(1)</script> Britannia & Co.\n\nSecond "para"' }
const out = compileBlocks([text])
check('markup in text is escaped', !out.includes('<script>') && out.includes('&lt;script&gt;'))
check('ampersand and quotes escaped', out.includes('Britannia &amp; Co.') && out.includes('&quot;para&quot;'))
check('blank line makes a new paragraph', (out.match(/<p /g) ?? []).length === 2)

check('https link allowed', safeUrl('https://envirocare.co.in/x') === 'https://envirocare.co.in/x')
check('mailto allowed', safeUrl('mailto:a@b.com') === 'mailto:a@b.com')
check('javascript: link neutralised', safeUrl('javascript:alert(1)') === '#')
check('data: link neutralised', safeUrl('data:text/html;base64,AAAA') === '#')
check('bare word neutralised', safeUrl('envirocare') === '#')
check('pure placeholder link allowed', safeUrl('{{Report link}}') === '{{Report link}}')

const btn = compileBlocks([{ ...createBlock('button'), label: 'Go "now"', href: 'javascript:alert(1)' }])
check('button with bad link falls back to #', btn.includes('href="#"') && !btn.includes('javascript:'))
check('button label escaped', btn.includes('Go &quot;now&quot;'))

const imgOk = compileBlocks([{ ...createBlock('image'), src: 'https://example.com/a.png', alt: 'A "logo"' }])
check('https image rendered', imgOk.includes('<img src="https://example.com/a.png"'))
check('image alt escaped', imgOk.includes('alt="A &quot;logo&quot;"'))
const imgBad = compileBlocks([{ ...createBlock('image'), src: 'C:\\pics\\a.png' }])
check('local image path is dropped, not emitted', !imgBad.includes('<img') && imgBad.includes('skipped'))
const imgHttp = compileBlocks([{ ...createBlock('image'), src: 'http://example.com/a.png' }])
check('plain http image dropped', !imgHttp.includes('<img'))

const styled = compileBlocks([createBlock('heading')], { brandColor: 'red;} body{display:none', backgroundColor: '#112233' })
check('bad colour value cannot inject CSS', !styled.includes('display:none') && styled.includes('#2d4891'))
check('valid colour accepted', styled.includes('#112233'))

check('empty template still valid HTML', compileBlocks([]).includes('<table'))

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed === 0 ? 0 : 1)
