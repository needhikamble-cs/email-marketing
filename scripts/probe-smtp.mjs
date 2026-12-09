/**
 * Asks the SMTP server what it supports, WITHOUT sending any email and WITHOUT logging in.
 * Main question: does it advertise DSN (delivery status notifications)? Without DSN, the app
 * cannot ask for delivery receipts and "Delivered" will only come from opens and clicks.
 *
 *   npm run probe:smtp                       (uses DEFAULT_SMTP_HOST / DEFAULT_SMTP_PORT from .env.local)
 *   node scripts/probe-smtp.mjs smtp.office365.com 587
 *
 * Run it on the office network. If a proxy or antivirus inspects TLS you may see a certificate
 * error; set SMTP_ALLOW_SELF_SIGNED=true for this check only (same as the app setting).
 */
import net from 'node:net'
import tls from 'node:tls'

const host = process.argv[2] ?? process.env.DEFAULT_SMTP_HOST ?? 'smtp.office365.com'
const port = Number(process.argv[3] ?? process.env.DEFAULT_SMTP_PORT ?? 587)
const allowSelfSigned = process.env.SMTP_ALLOW_SELF_SIGNED === 'true'

/** Reads reply lines until a final one ("250 ..." rather than "250-..."). */
function reader(socket) {
  let buf = ''
  let waiting = null
  const take = () => {
    const lines = buf.split('\r\n')
    for (let i = 0; i < lines.length - 1; i += 1) {
      if (/^\d{3} /.test(lines[i])) {
        const reply = lines.slice(0, i + 1)
        buf = lines.slice(i + 1).join('\r\n')
        return reply
      }
    }
    return null
  }
  const onData = (chunk) => {
    buf += chunk.toString('utf8')
    const reply = take()
    if (reply && waiting) {
      const w = waiting
      waiting = null
      w(reply)
    }
  }
  socket.on('data', onData)
  return {
    next: () =>
      new Promise((resolve, reject) => {
        const ready = take()
        if (ready) return resolve(ready)
        waiting = resolve
        socket.once('error', reject)
        setTimeout(() => reject(new Error('Timed out waiting for the server.')), 15_000)
      }),
    stop: () => socket.off('data', onData),
  }
}

const send = (socket, line) => socket.write(`${line}\r\n`)

async function main() {
  console.log(`\nProbing ${host}:${port} (no login, no email is sent)\n`)
  const plain = net.connect({ host, port })
  await new Promise((resolve, reject) => {
    plain.once('connect', resolve)
    plain.once('error', reject)
  })
  let r = reader(plain)
  const banner = await r.next()
  console.log(`  Server says: ${banner.join(' ').slice(0, 100)}`)

  send(plain, 'EHLO probe.local')
  const ehlo1 = await r.next()
  if (!ehlo1.some((l) => /STARTTLS/i.test(l))) {
    console.log('  The server does not offer STARTTLS on this port. Try port 587.')
    plain.destroy()
    return
  }
  send(plain, 'STARTTLS')
  const go = await r.next()
  if (!go[go.length - 1].startsWith('220')) throw new Error(`STARTTLS refused: ${go.join(' ')}`)
  r.stop()

  const secure = tls.connect({ socket: plain, servername: host, rejectUnauthorized: !allowSelfSigned })
  await new Promise((resolve, reject) => {
    secure.once('secureConnect', resolve)
    secure.once('error', reject)
  })
  r = reader(secure)
  send(secure, 'EHLO probe.local')
  const ehlo = await r.next()
  send(secure, 'QUIT')
  secure.end()

  console.log('\n  Features advertised after STARTTLS:')
  for (const l of ehlo) console.log(`    ${l.slice(4)}`)

  const dsn = ehlo.some((l) => /^250[ -]DSN\b/i.test(l))
  console.log('')
  if (dsn) {
    console.log('  RESULT: DSN is advertised. The app can request delivery receipts.')
    console.log('  Receipts still need the Graph settings (README, "Tracking") so the app can read them.')
  } else {
    console.log('  RESULT: DSN is NOT advertised. The app cannot request delivery receipts here.')
    console.log('  "Delivered" will then come only from opens and clicks. Ask IT whether another')
    console.log('  route is possible (for example Exchange message trace, or a different SMTP relay).')
  }
  console.log('')
}

main().catch((err) => {
  console.error(`\n  Could not complete the check: ${err.code ?? ''} ${err.message}\n`)
  process.exit(1)
})
