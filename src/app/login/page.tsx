import { LoginForm } from '@/components/login/LoginForm'
import { UserLoginShell } from '@/components/login/LoginShell'
import { missingAuthSettings } from '@/lib/authConfig'
import { LOGIN_ERRORS, attemptLogin, safePath } from '@/lib/loginFlow'

export const dynamic = 'force-dynamic'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>
}) {
  const { error, callbackUrl } = await searchParams
  const missing = missingAuthSettings()
  const redirectTo = safePath(callbackUrl)

  async function login(formData: FormData) {
    'use server'
    await attemptLogin(formData, redirectTo, '/login')
  }

  return (
    <UserLoginShell
      error={error}
      errorText={error ? (LOGIN_ERRORS[error] ?? 'Sign-in failed. Please try again.') : ''}
      missing={missing}
    >
      {missing.length === 0 && <LoginForm action={login} variant="user" />}
    </UserLoginShell>
  )
}
