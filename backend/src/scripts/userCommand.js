import { userArgument } from '../utils/pipelineUser.js'

export async function runUserCommand(args, mode, loadServices) {
  const userId = userArgument(args)
  let services
  try {
    services = await loadServices(mode)
    const user = await services.prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (!user || user.id !== userId) { const error = new Error('User does not exist'); error.code = 'USER_NOT_FOUND'; throw error }
    return await services.run(userId)
  } finally {
    if (services) {
      const closed = await Promise.allSettled([services.prisma.$disconnect(), services.pool.end()])
      if (closed.some(result => result.status === 'rejected')) throw new Error('Database connection cleanup failed')
    }
  }
}

export async function loadCommandServices(mode) {
  await import('dotenv/config')
  const database = await import('../db/client.js')
  try {
    // Match mode has no dependency on huntAgent, scheduler, Gmail or browser modules.
    if (mode !== 'match') throw new Error('Unsupported command mode')
    const service = await import('../services/matching.js')
    return { prisma: database.prisma, pool: database.default,
      run: userId => service.runMatchAgent(userId) }
  } catch {
    await Promise.allSettled([database.prisma.$disconnect(), database.default.end()])
    throw new Error('Could not load command services')
  }
}
