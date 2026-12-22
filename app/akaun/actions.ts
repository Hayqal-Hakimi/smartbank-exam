'use server'

import { signIn, signOut } from '@/auth'

export async function signInWithGoogle() {
  await signIn('google', { redirectTo: '/akaun' })
}

export async function signOutAction() {
  await signOut({ redirectTo: '/akaun' })
}
