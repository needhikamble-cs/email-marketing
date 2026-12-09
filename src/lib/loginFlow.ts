import { AuthError } from 'next-auth'
import { redirect } from 'next/navigation'

import { signIn } from '@/auth'

/**
 * Sign-in logic shared by /login and /admin/login. Both pages call the same
 * NextAuth credentials sign-in; roles and permissions are still decided from
 * the database after sign-in, exactly as before. Only the screens differ.
 */

export const LOGIN_ERRORS: Record<string, string> = {
  CredentialsSignin:
    'Incorrect email or password, or the account is disabled. Check the details, or ask the administrator.',
  Disabled: 'Your account is disabled or no longer exists. Ask the administrator.',
  Configuration: 'Sign-in is not set up correctly on the server. Tell the administrator.',
}

/** Only allow same-site return paths, never an arbitrary URL. */
export function safePath(callbackUrl?: string): string {
  return callbackUrl && callbackUrl.startsWith('/') && !callbackUrl.startsWith('//') ? callbackUrl : '/'
}

/**
 * Run the sign-in. On success NextAuth redirects (by throwing). On a real
 * sign-in failure, send the person back to `loginPath` with an error code.
 */
export async function attemptLogin(formData: FormData, redirectTo: string, loginPath: string): Promise<void> {
  try {
    await signIn('credentials', {
      email: String(formData.get('email') ?? ''),
      password: String(formData.get('password') ?? ''),
      redirectTo,
    })
  } catch (err) {
    // signIn redirects on success by throwing; only handle real sign-in failures.
    if (err instanceof AuthError) {
      const code = err.type === 'CredentialsSignin' ? 'CredentialsSignin' : 'Configuration'
      redirect(`${loginPath}?error=${code}&callbackUrl=${encodeURIComponent(redirectTo)}`)
    }
    throw err
  }
}
