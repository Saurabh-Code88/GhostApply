import { readFileSync } from 'node:fs'
const watchlist = JSON.parse(readFileSync(new URL('./greenhouseBoards.json', import.meta.url), 'utf8'))
export function greenhouseBoards(env = process.env) {
  const requested = env.GREENHOUSE_BOARDS ? env.GREENHOUSE_BOARDS.split(',').map(x => x.trim()) : null
  if (requested?.some(token => !watchlist.some(board => board.token === token))) throw new Error('GREENHOUSE_BOARDS must contain configured board tokens')
  return watchlist.filter(board => board.enabled && (!requested || requested.includes(board.token))).map(board => ({ ...board }))
}
