/**
 * A throwaway SMTP server for testing the send engine without touching a real
 * mail service. Not a real MTA — it speaks just enough of the protocol for
 * nodemailer, and it fakes specific failures based on the recipient address:
 *
 *   reject@test   -> permanent 550 (must NOT be retried)
 *   flaky@test    -> transient 451 on the first two attempts, then accepted
 *   anything else -> accepted
 *
 * Run standalone:  node scripts/fake-smtp.mjs 2525
 */
import net from 'node:net'

const DEFAULT_PORT = 2525

export function startFakeSmtp(port = DEFAULT_PORT) {
  // `messages` keeps each accepted mail in full (envelope lines + raw data), so tests can read
  // its headers, links and the DSN parameters (ENVID / NOTIFY) the sender asked for.
  const state = { accepted: [], rejected: [], flakyAttempts: 0, connections: 0, messages: [] }
  // Tracked so shutdown can destroy them. A pooled nodemailer connection stays
  // open, and closing the server with live sockets trips a libuv assertion on
  // Windows when the process then exits.
  const sockets = new Set()

  const server = net.createServer((socket) => {
    state.connections += 1
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))

    let buffer = ''
    let inData = false
    let recipient = ''
    let mailLine = ''
    let rcptLine = ''
    /** null | 'username' | 'password' — where we are in the AUTH LOGIN exchange. */
    let authStage = null

    const write = (line) => socket.write(`${line}\r\n`)
    write('220 fake.smtp.local ESMTP ready')

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')

      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end === -1) return
          const data = buffer.slice(0, end)
          buffer = buffer.slice(end + 5)
          inData = false
          state.accepted.push(recipient)
          state.messages.push({ to: recipient, mailLine, rcptLine, data })
          write(`250 2.0.0 Ok: queued as ${Math.random().toString(36).slice(2, 10)}`)
          continue
        }

        const newline = buffer.indexOf('\r\n')
        if (newline === -1) return
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 2)
        const upper = line.toUpperCase()

        // --- AUTH LOGIN is a multi-line exchange, handled before verbs ------
        if (authStage === 'username') {
          authStage = 'password'
          write('334 UGFzc3dvcmQ6') // "Password:"
          continue
        }
        if (authStage === 'password') {
          authStage = null
          write('235 2.7.0 Authentication successful')
          continue
        }

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          write('250-fake.smtp.local')
          write('250-AUTH LOGIN PLAIN')
          write('250-DSN')
          write('250-8BITMIME')
          write('250 SMTPUTF8')
        } else if (upper.startsWith('AUTH LOGIN')) {
          authStage = 'username'
          write('334 VXNlcm5hbWU6') // "Username:"
        } else if (upper.startsWith('AUTH PLAIN')) {
          write('235 2.7.0 Authentication successful')
        } else if (upper.startsWith('MAIL FROM')) {
          mailLine = line
          write('250 2.1.0 Ok')
        } else if (upper.startsWith('RCPT TO')) {
          recipient = (line.match(/<([^>]*)>/) ?? [, ''])[1].toLowerCase()
          rcptLine = line

          if (recipient.startsWith('reject@')) {
            state.rejected.push(recipient)
            write('550 5.1.1 Recipient address rejected: user unknown')
          } else if (recipient.startsWith('flaky@')) {
            state.flakyAttempts += 1
            if (state.flakyAttempts <= 2) write('451 4.3.0 Temporary local problem, try again')
            else write('250 2.1.5 Ok')
          } else {
            write('250 2.1.5 Ok')
          }
        } else if (upper.startsWith('DATA')) {
          inData = true
          write('354 End data with <CR><LF>.<CR><LF>')
        } else if (upper.startsWith('QUIT')) {
          write('221 2.0.0 Bye')
          socket.end()
          return
        } else {
          write('250 2.0.0 Ok')
        }
      }
    })

    socket.on('error', () => {})
  })

  /** Destroys live connections first, then stops listening. */
  const close = () =>
    new Promise((resolve) => {
      for (const socket of sockets) socket.destroy()
      sockets.clear()
      server.close(() => resolve())
    })

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ server, state, port, close }))
  })
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  const { port } = await startFakeSmtp(Number(process.argv[2] ?? DEFAULT_PORT))
  console.log(`Fake SMTP listening on 127.0.0.1:${port}`)
}
