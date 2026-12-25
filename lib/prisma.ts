import { PrismaClient } from '@prisma/client'
import { PrismaNeon } from '@prisma/adapter-neon'
import { getCloudflareContext } from '@opennextjs/cloudflare'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }
// workerd: socket/WebSocket request-scoped — satu PrismaClient (Neon Pool) setiap request.
const requestPrisma = new WeakMap<object, PrismaClient>()

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL ?? ''
  const schema = connectionString
    ? (new URL(connectionString).searchParams.get('schema') ?? 'public')
    : 'public'
  const adapter = new PrismaNeon({ connectionString }, { schema })
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })
}

function getPrismaClient() {
  let ctx: object | undefined
  try {
    ctx = getCloudflareContext().ctx
  } catch {
    ctx = undefined
  }
  if (ctx) {
    let client = requestPrisma.get(ctx)
    if (!client) {
      client = createPrismaClient()
      requestPrisma.set(ctx, client)
    }
    return client
  }
  globalForPrisma.prisma ??= createPrismaClient()
  return globalForPrisma.prisma
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient()
    const value = Reflect.get(client, prop, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})
