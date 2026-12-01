import { readFileSync } from 'node:fs'
const watchlist = JSON.parse(readFileSync(new URL('./greenhouseBoards.json', import.meta.url), 'utf8'))
export const GREENHOUSE_MAX_BOARDS = 25
export const GREENHOUSE_PROFILES = ['baseline','fresher','early_career']
export function validateGreenhouseBoards(boards) {
  if(!Array.isArray(boards)||!boards.length||boards.length>100)throw new Error('Watchlist must contain 1-100 verified boards')
  const seen=new Set()
  for(const board of boards){
    if(!board||typeof board.name!=='string'||!board.name.trim()||!/^[a-z0-9_-]{1,80}$/.test(board.token)||seen.has(board.token)||typeof board.enabled!=='boolean'||!Array.isArray(board.profiles)||board.profiles.some(p=>!GREENHOUSE_PROFILES.includes(p))||!Number.isFinite(Date.parse(board.verifiedAt))||board.verificationEndpoint!==`https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=true`)throw new Error('Invalid or duplicate verified Greenhouse board')
    seen.add(board.token)
  }
  return boards
}
validateGreenhouseBoards(watchlist)
export const verifiedEmployers=Object.freeze(watchlist.filter(b=>b.enabled).map(b=>Object.freeze({name:b.name})))
export function greenhouseBoards(env = process.env) {
  const profile=env.GREENHOUSE_BOARD_PROFILE||'baseline'
  if(!GREENHOUSE_PROFILES.includes(profile))throw new Error('Unknown Greenhouse board profile')
  const requested = env.GREENHOUSE_BOARDS ? env.GREENHOUSE_BOARDS.split(',').map(x => x.trim()) : null
  if (requested&&(new Set(requested).size!==requested.length||requested.some(token => !watchlist.some(board => board.enabled&&board.token === token)))) throw new Error('GREENHOUSE_BOARDS must contain unique configured enabled board tokens')
  const selected=watchlist.filter(board => board.enabled && (requested ? requested.includes(board.token):board.profiles.includes(profile)))
  if(!selected.length||selected.length>GREENHOUSE_MAX_BOARDS)throw new Error('Select 1-25 Greenhouse boards per fetch')
  return selected.map(board => ({ ...board,profiles:[...board.profiles] }))
}
