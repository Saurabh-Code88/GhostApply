// Build-time public asset allowlist. No credentials or local cache are accepted.
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'
const manifest=JSON.parse(await readFile(new URL('./manifest.json',import.meta.url),'utf8'))
const destination=process.argv[2]
if(!destination)throw Error('Supply model destination')
for(const [name,checksum] of Object.entries(manifest.licenseFiles)){
 const bytes=await readFile(new URL(name,import.meta.url))
 if(createHash('sha256').update(bytes).digest('hex')!==checksum)throw Error('Model license metadata checksum mismatch')
}
for(const [name,checksum] of Object.entries(manifest.files)){
 const response=await fetch(`https://huggingface.co/${manifest.model}/resolve/${manifest.revision}/${name}`,{signal:AbortSignal.timeout(180000)})
 if(!response.ok)throw Error('Public model asset unavailable')
 const bytes=Buffer.from(await response.arrayBuffer())
 if(createHash('sha256').update(bytes).digest('hex')!==checksum)throw Error('Public model asset checksum mismatch')
 const target=path.join(destination,manifest.model,name)
 await mkdir(path.dirname(target),{recursive:true});await writeFile(target,bytes)
 console.log(`Verified ${name} (${bytes.length} bytes)`)
}
