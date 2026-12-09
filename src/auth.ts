import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'

import { authenticate, type Role } from '@/lib/users'

/**
 * Email and password sign-in. The administrator creates every account on the
 * Users page; there is no self sign-up. Accounts live in MongoDB (see
 * src/lib/users.ts) and passwords are stored only as salted hashes.
 *
 * Env (required in production): AUTH_SECRET, MONGODB_URI.
 * ADMIN_EMAIL / ADMIN_PASSWORD create the very first administrator.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const user = await authenticate(String(credentials?.email ?? ''), String(credentials?.password ?? ''))
        if (!user) return null
        return { id: user.id, name: user.name, email: user.email, role: user.role }
      },
    }),
  ],
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 }, // one working day
  trustHost: true, // runs on our own server, behind whatever HTTPS front end IT sets up
  pages: { signIn: '/login', error: '/login' },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id
        token.role = user.role
      }
      return token
    },
    session({ session, token }) {
      session.user.id = (token.uid as string | undefined) ?? ''
      session.user.role = (token.role as Role | undefined) ?? 'user'
      return session
    },
  },
})
