import { LoginForm } from '@/components/login/LoginForm'
import { AdminLoginShell } from '@/components/login/LoginShell'
import { missingAuthSettings } from '@/lib/authConfig'
import { LOGIN_ERRORS, attemptLogin, safePath } from '@/lib/loginFlow'

export const dynamic = 'force-dynamic'

/**
 * Administrator sign-in screen. It uses exactly the same sign-in as /login;
 * the role is still read from the database after sign-in, so this page is a
 * different design, not a different permission check.
 */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>
}) {
  const { error, callbackUrl } = await searchParams
  const missing = missingAuthSettings()
  const redirectTo = safePath(callbackUrl)

  async function login(formData: FormData) {
    'use server'
    await attemptLogin(formData, redirectTo, '/admin/login')
  }

  return (
    <AdminLoginShell
      error={error}
      errorText={error ? (LOGIN_ERRORS[error] ?? 'Sign-in failed. Please try again.') : ''}
      missing={missing}
    >
      {missing.length === 0 && <LoginForm action={login} variant="admin" />}
    </AdminLoginShell>
  )
}
