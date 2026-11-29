// Honor both Groq Retry-After forms without sleeping or retrying a rejected request.
export function groqCooldownMs(headers, now = Date.now()) {
  const get = name => headers?.get?.(name) ?? headers?.[name]
  const milliseconds = Number(get('retry-after-ms'))
  if (Number.isFinite(milliseconds) && milliseconds > 0) return milliseconds
  const value = get('retry-after')
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000
  const until = Date.parse(value) - now
  return Number.isFinite(until) && until > 0 ? until : 60000
}
