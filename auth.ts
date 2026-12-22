import NextAuth from 'next-auth'
import type { Session } from 'next-auth'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import type { PlanTier, UserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { APP_CONFIG } from '@/lib/config'

export const isGoogleAuthConfigured = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
)

const nextAuth = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: isGoogleAuthConfigured
    ? [
        Google({
          clientId: process.env.AUTH_GOOGLE_ID!,
          clientSecret: process.env.AUTH_GOOGLE_SECRET!,
        }),
      ]
    : [],
  session: {
    strategy: 'database',
  },
  pages: {
    signIn: '/akaun',
  },
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { plan: true, planExpiresAt: true, role: true, email: true },
        })
        const isEnvAdmin =
          Boolean(dbUser?.email) && APP_CONFIG.adminEmails.includes(dbUser!.email!.toLowerCase())
        session.user.plan = (dbUser?.plan ?? 'PERCUMA') as PlanTier
        session.user.planExpiresAt = dbUser?.planExpiresAt?.toISOString() ?? null
        session.user.role = (isEnvAdmin ? 'ADMIN' : (dbUser?.role ?? 'USER')) as UserRole
      }
      return session
    },
  },
})

export const { handlers, signIn, signOut } = nextAuth

if (APP_CONFIG.localTest) {
  console.log(
    `[ujian-tempatan] Mod tanpa had aktif (tanpa log masuk Google) untuk ${APP_CONFIG.localTestEmail}.`,
  )
}

/**
 * Sesi biasa melalui Google. Di localhost sahaja (NODE_ENV != production +
 * LOCAL_TEST_UNLIMITED=true), jatuh balik kepada pengguna ujian tempatan
 * supaya penjanaan set/PDF boleh diuji tanpa log masuk.
 */
export async function auth(): Promise<Session | null> {
  const session = await nextAuth.auth()
  if (session?.user?.id || !APP_CONFIG.localTest) {
    return session
  }

  const user = await prisma.user.upsert({
    where: { email: APP_CONFIG.localTestEmail },
    update: {},
    create: {
      email: APP_CONFIG.localTestEmail,
      name: 'Ujian Tempatan',
      emailVerified: new Date(),
      plan: 'RM10',
      role: 'ADMIN',
    },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      plan: true,
      planExpiresAt: true,
      role: true,
    },
  })

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      plan: user.plan,
      planExpiresAt: user.planExpiresAt?.toISOString() ?? null,
      role: user.role,
    },
    expires: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  }
}
