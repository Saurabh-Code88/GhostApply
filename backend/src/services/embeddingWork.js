import { HttpError } from '../utils/httpError.js'

// Shared model admission. Foreground wins the next turn; queues are bounded.
const active = new Set()
const foreground = [], background = []
export function embeddingWork(work, lowPriority = false, limit = 1) {
  const queue = lowPriority ? background : foreground
  if (queue.length >= (lowPriority ? 1 : 2)) return Promise.reject(new HttpError(503, 'RAG_BUSY', 'Embedding capacity is busy; retry shortly'))
  return new Promise((resolve, reject) => {
    queue.push({ work, resolve, reject, limit }); drain()
  })
}
function drain() {
  const queue=foreground.length?foreground:background
  const next=queue[0]
  if (!next) return
  if(active.size>=Math.min(next.limit,...[...active].map(item=>item.limit)))return
  queue.shift();active.add(next)
  Promise.resolve().then(next.work).then(next.resolve, next.reject).finally(() => { active.delete(next); drain() })
  drain()
}
