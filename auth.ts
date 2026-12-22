import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import type { PlanTier, UserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { APP_CONFIG } from '@/lib/config'

export const isGoogleAuthConfigured = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
)

export const { handlers, auth, signIn, signOut } = NextAuth({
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
