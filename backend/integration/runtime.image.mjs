// Run with --network none against the final image, never a private data mount.
import assert from 'node:assert/strict'
import {access,readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import './release.dependencies.mjs'
assert.notEqual(process.getuid(),0)
const capabilityMask=(await readFile('/proc/self/status','utf8')).match(/^CapEff:\s+(\w+)/m)[1]
assert.equal(BigInt('0x'+capabilityMask),0n)
const removed=['/usr/local/bin/npm','/usr/local/bin/npx','/usr/local/bin/yarn','/usr/local/bin/corepack','/usr/local/lib/node_modules','/usr/local/include/node','/app/node_modules/prisma','/app/node_modules/@prisma/engines','/usr/bin/curl']
for(const path of removed)await assert.rejects(access(path),e=>e.code==='ENOENT')
const privileged=execFileSync('find',['/usr','/bin','/sbin','-xdev','-type','f','-perm','/6000'],{encoding:'utf8'}).trim()
assert.equal(privileged,'','Runtime must contain no setuid/setgid programs')
const maps=await readFile('/proc/self/maps','utf8')
assert.doesNotMatch(maps,/lib(?:curl|krb5|gssapi|ldap|acl|tinfo|ncurses|sqlite3)/)
const prismaLinkage=execFileSync('ldd',['/app/node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node'],{encoding:'utf8'})
assert.doesNotMatch(prismaLinkage,/lib(?:curl|krb5|gssapi|ldap|acl|tinfo|ncurses|sqlite3)/)
assert.match(prismaLinkage,/libssl\.so\.3/)
const report={runtimeUser:process.getuid(),effectiveCapabilities:capabilityMask,removedTools:removed,noSetuidSetgid:true,loadedNativeLibraries:process.report.getReport().sharedObjects.filter(p=>p.startsWith('/')).sort(),prismaLinkage,nativeInferenceLoadsAffectedOsLibraries:false}
console.log(JSON.stringify(report))
