// Asia/Kolkata has no DST: UTC+05:30. Return a half-open UTC interval.
export function indiaDayBounds(now = new Date()) {
  const offset = 330 * 60000, shifted = new Date(now.getTime() + offset)
  const start = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset)
  return { gte: start, lt: new Date(start.getTime() + 86400000) }
}
