import { pathToFileURL } from 'node:url'
import { pipelineUserId } from '../utils/pipelineUser.js'
import { indexingOptions } from '../services/rag.js'
export function parseIndexArgs(args) {
  const userId=pipelineUserId(args[0]), options={};let index=1
  while(index<args.length) {
    const flag=args[index++]
    if(flag==='--limit') {
      if(options.limit!==undefined||!/^\d+$/.test(args[index]||''))throw new Error('Usage: npm run rag:index -- <userId> [--limit 1-500] [--dry-run] [--force]')
      options.limit=Number(args[index++])
    } else if(flag==='--dry-run'||flag==='--force') {
      const name=flag==='--force'?'force':'dryRun';if(options[name])throw new Error('Repeated indexing option');options[name]=true
    } else throw new Error('Unknown indexing option')
  }
  return {userId,options:indexingOptions(options)}
}
export async function runIndexCommand(args,load=async()=>{
  await import('dotenv/config')
  const database=await import('../db/client.js')
  try {
    const {createRagService}=await import('../services/rag.js')
    return {pool:database.default,prisma:database.prisma,service:createRagService({pool:database.default})}
  } catch {
    await Promise.allSettled([database.default.end(),database.prisma.$disconnect()]);throw new Error('Indexing service could not be initialized')
  }
}) {
  const {userId,options}=parseIndexArgs(args);let services
  try {services=await load();return await services.service.index(userId,options)}
  finally {if(services) {const closed=await Promise.allSettled([services.pool.end(),services.prisma.$disconnect()]);if(closed.some(result=>result.status==='rejected'))throw new Error('Database cleanup failed')}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  runIndexCommand(process.argv.slice(2)).then(summary=>{console.log(JSON.stringify({event:'rag_index_summary',...summary}));if(summary.failedJobs||summary.changedDuringIndexing)process.exitCode=1})
    .catch(()=>{console.error(JSON.stringify({event:'rag_index_failed',message:'Check explicit user ID/options, migration, local model cache and database readiness; no document text is logged'}));process.exitCode=1})
}
