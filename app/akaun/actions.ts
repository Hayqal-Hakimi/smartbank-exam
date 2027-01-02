'use server'

import { signIn, signOut } from '@/auth'

export async function signInWithGoogle(formData: FormData) {
  const raw = formData.get('callbackUrl')
  const redirectTo =
    typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')
      ? raw
      : '/akaun'
  await signIn('google', { redirectTo })
}

export async function signOutAction() {
  await signOut({ redirectTo: '/akaun' })
}
