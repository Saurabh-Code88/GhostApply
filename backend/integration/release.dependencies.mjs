// Supported CPU-only dependency contract; run in the production image, network disabled.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {createRagEmbeddings} from '../src/services/ragEmbeddings.js'
const require=createRequire(import.meta.url),onnxRequire=createRequire(require.resolve('onnxruntime-node'))
assert.equal(process.env.ONNXRUNTIME_NODE_INSTALL_CUDA,'skip')
assert.equal(onnxRequire('tar/package.json').version,'8.0.2')
const onnx=JSON.parse(await readFile(new URL('../node_modules/onnxruntime-node/package.json',import.meta.url),'utf8'))
const transformers=JSON.parse(await readFile(new URL('../node_modules/@huggingface/transformers/package.json',import.meta.url),'utf8'))
assert.equal(onnx.version,'1.21.0');assert.equal(transformers.version,'3.8.1')
execFileSync(process.execPath,['node_modules/onnxruntime-node/script/install.js'],{env:process.env,timeout:60000,stdio:'pipe'})
globalThis.fetch=()=>{throw Error('Network forbidden')}
const vector=await createRagEmbeddings().embed('Python backend API engineering and PostgreSQL skills')
assert.equal(vector.length,384)
const loadedTar=Object.keys(require.cache).some(name=>/[\\/]node_modules[\\/]tar[\\/](?!package\.json)/.test(name))
assert.equal(loadedTar,false,'Active native CPU inference must not import the install-only tar parser')
console.log(JSON.stringify({onnx:onnx.version,transformers:transformers.version,tar:'8.0.2',cudaInstaller:'skipped',offlineCpuInference:true,dimensions:vector.length,runtimeTarParserLoaded:loadedTar}))
