export function requireUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim() || userId === 'default') {
    const error = new Error('Authenticated user required')
    error.status = 401
    throw error
  }
  return userId
}

export function jobWhere(userId, id) {
  return { id, userId: requireUserId(userId) }
}

export function logWhere(userId, id) {
  return { ...(id ? { id } : {}), job: { userId: requireUserId(userId) } }
}

export function notFound() {
  const error = new Error('Job not found')
  error.status = 404
  return error
}
