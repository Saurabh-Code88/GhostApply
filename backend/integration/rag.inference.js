// Explicit local-cache smoke test: no .env, database, network, Groq or model download.
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { writeFile } from 'node:fs/promises'
import { createEmbeddingGenerator, cosineSimilarity } from '../src/utils/embeddings.js'
import { createRagEmbeddings } from '../src/services/ragEmbeddings.js'
import { chunkDocument } from '../src/services/jobDocuments.js'
import { ragConfig } from '../src/config/rag.js'
export function cachedEmbeddings(config=ragConfig({}),{lowPriority=false}={}) {
  const generate=createEmbeddingGenerator({environment:{EMBEDDING_CACHE_DIR:process.env.EMBEDDING_CACHE_DIR||fileURLToPath(new URL('../.cache/models/',import.meta.url))},logger:{log(){},warn(){}}})
  const getPipeline=()=>generate.getLocalPipeline({localOnly:true})
  return {...createRagEmbeddings({config,getPipeline,lowPriority}),foreground:createRagEmbeddings({config,getPipeline})}
}
export async function verifyCachedInference() {
  const network=globalThis.fetch;globalThis.fetch=()=>{throw new Error('Network access is forbidden in this cached-only test')}
  try {
    const started=performance.now(),config=ragConfig({}),embeddings=cachedEmbeddings(config),tokenizer=await embeddings.tokenizer()
    const descriptions=['Build Python backend APIs with PostgreSQL and distributed systems.','Design graphic illustrations and brand typography for marketing.']
    const vectors=await embeddings.embedBatch(descriptions),query=await embeddings.embed('Python backend API development')
    for(const vector of vectors)assert.equal(vector.length,384)
    const similarities=vectors.map(vector=>cosineSimilarity(query,vector))
    assert.ok(similarities[0]>similarities[1])
    const document='Required qualifications\n\n'+('Python backend APIs and PostgreSQL skills are required. '.repeat(120))+'\n\nPreferred qualifications\n\n'+('Distributed systems experience is preferred. '.repeat(80))
    const chunks=chunkDocument(document,tokenizer,config)
    assert.ok(chunks.length>1);assert.ok(chunks.every(chunk=>tokenizer.encode(chunk.content,{add_special_tokens:true}).length<=224))
    const sample=await embeddings.embedBatch(chunks.slice(0,config.batchSize).map(chunk=>chunk.content))
    assert.ok(sample.every(vector=>Math.abs(Math.sqrt(vector.reduce((sum,x)=>sum+x*x,0))-1)<0.001))
    return {checkedAt:new Date().toISOString(),mode:'actual cached-only inference on synthetic public test text',node:process.version,
      model:config.model,dtype:config.dtype,dimension:384,tokenizerMaximum:tokenizer.model_max_length,effectiveContext:256,
      chunkTokens:224,overlapTokens:24,chunks:chunks.length,maxObservedChunkTokens:Math.max(...chunks.map(chunk=>chunk.tokenCount)),
      vectorNorms:vectors.map(vector=>Math.sqrt(vector.reduce((sum,x)=>sum+x*x,0))),querySimilarities:similarities,
      durationMs:Math.round(performance.now()-started),rssMB:Math.round(process.memoryUsage().rss/1048576),networkRequests:0}
  } finally {globalThis.fetch=network}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(process.argv[2]!=='--cached-only')throw new Error('Use --cached-only; no downloads are allowed')
  const report=await verifyCachedInference()
  if(process.argv[3]==='--record')await writeFile(new URL('../../docs/SESSION_03_INFERENCE.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report,null,2))
}
