// Operator-only utility. No HTTP reset endpoint, command-line passwords or .env fallback.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {emitKeypressEvents} from 'node:readline'
import dotenv from 'dotenv'
import pg from 'pg'
import bcrypt from 'bcryptjs'
import {credentials,createAuthService} from '../services/auth.js'

export function personalResetUrl(value){
 const u=new URL(value)
 if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.port!=='5434'||u.pathname!=='/ghostapply_v4_personal'||u.username!=='ghostapply_v4'||u.hash||[...u.searchParams.keys()].some(k=>!['connection_limit','pool_timeout'].includes(k)))throw Error('PERSONAL_V4_IDENTITY_REQUIRED')
 return u
}
export async function hiddenPassword(prompt,input=process.stdin,output=process.stdout){
 if(!input.isTTY||!output.isTTY||typeof input.setRawMode!=='function')throw Error('INTERACTIVE_TERMINAL_REQUIRED')
 output.write(prompt);emitKeypressEvents(input);const previous=input.isRaw;input.setRawMode(true);input.resume()
 return new Promise((resolve,reject)=>{let value='';const finish=(error)=>{input.removeListener('keypress',key);input.setRawMode(previous);input.pause();output.write('\n');if(error)reject(error);else resolve(value);value=''}
  const key=(text,event={})=>{if(event.ctrl&&event.name==='c')return finish(Error('RESET_CANCELLED'));if(event.name==='return'||event.name==='enter')return finish();if(event.name==='backspace'){value=[...value].slice(0,-1).join('');return}if(!event.ctrl&&!event.meta&&typeof text==='string'&&!/[\u0000-\u001f\u007f]/.test(text)&&value.length+text.length<=1024)value+=text}
  input.on('keypress',key)
 })
}
export async function resetExistingAccount(pool,email,password){
 const checked=credentials({email,password},true),client=await pool.connect()
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await client.query("SET LOCAL statement_timeout='10s'")
  const identity=(await client.query('SELECT current_database() database,current_user owner')).rows[0]
  if(identity.database!=='ghostapply_v4_personal'||identity.owner!=='ghostapply_v4')throw Error('PERSONAL_V4_IDENTITY_REQUIRED')
  const user=(await client.query('SELECT * FROM users WHERE email=$1 FOR UPDATE',[checked.email])).rows[0];if(!user)throw Error('ACCOUNT_NOT_FOUND')
  const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'users' ORDER BY tablename")).rows.map(r=>r.tablename)
  const fingerprints=async()=>{const result={};for(const table of tables){if(!/^[a-z_]+$/.test(table))throw Error('UNEXPECTED_TABLE');result[table]=(await client.query('SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),\'\' ORDER BY md5(to_jsonb(t)::text)),\'\')) hash FROM "'+table+'" t')).rows[0].hash}return result}
  const before=await fingerprints(),otherUsers=(await client.query("SELECT md5(coalesce(string_agg(to_jsonb(u)::text,'|' ORDER BY id),'')) hash FROM users u WHERE id<>$1",[user.id])).rows[0].hash
  const passwordHash=await bcrypt.hash(checked.password,12)
  await client.query('UPDATE users SET password=$2 WHERE id=$1',[user.id,passwordHash])
  const after=(await client.query('SELECT * FROM users WHERE id=$1',[user.id])).rows[0],{password:oldSecret,...oldFacts}=user,{password:newSecret,...newFacts}=after
  if(JSON.stringify(oldFacts)!==JSON.stringify(newFacts)||JSON.stringify(before)!==JSON.stringify(await fingerprints())||otherUsers!==(await client.query("SELECT md5(coalesce(string_agg(to_jsonb(u)::text,'|' ORDER BY id),'')) hash FROM users u WHERE id<>$1",[user.id])).rows[0].hash)throw Error('PRESERVATION_CHECK_FAILED')
  // Exercise the same login service as HTTP authentication while the transaction can still roll back.
  const auth=createAuthService({user:{findUnique:async()=>after}},'local-reset-verification-only-secret'),verified=await auth.login({email:checked.email,password:checked.password});if(verified.user.id!==user.id)throw Error('LOGIN_VERIFICATION_FAILED')
  await client.query('COMMIT');return {id:user.id,tablesPreserved:tables.length,fingerprints:before}
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
}
async function main(){
 const mode=process.argv[2];if(!['--list','--reset'].includes(mode)||process.argv.length!==3)throw Error('USE_LIST_OR_RESET')
 if(mode==='--reset'&&(!process.stdin.isTTY||!process.stdout.isTTY))throw Error('INTERACTIVE_TERMINAL_REQUIRED')
 const env=dotenv.parse(await readFile(new URL('../../.env.v4.local',import.meta.url),'utf8')),url=personalResetUrl(env.DATABASE_URL)
 // Explicit fields prevent libpq URL parameters from overriding the verified destination.
 const pool=new pg.Pool({host:'127.0.0.1',port:5434,database:'ghostapply_v4_personal',user:'ghostapply_v4',password:decodeURIComponent(url.password),ssl:false,max:1,connectionTimeoutMillis:5000})
 try{
  const identity=(await pool.query('SELECT current_database() database,current_user owner')).rows[0];if(identity.database!=='ghostapply_v4_personal'||identity.owner!=='ghostapply_v4')throw Error('PERSONAL_V4_IDENTITY_REQUIRED')
  const accounts=(await pool.query('SELECT email FROM users ORDER BY email')).rows
  console.log('Registered personal-v4 accounts (127.0.0.1:5434):');for(const {email}of accounts)console.log('  '+email)
  if(mode==='--list')return
  const terminal=createInterface({input:process.stdin,output:process.stdout});const email=(await terminal.question('Account email to reset: ')).trim().toLowerCase();terminal.close();if(!accounts.some(a=>a.email===email))throw Error('ACCOUNT_NOT_FOUND')
  let password=await hiddenPassword('New password (hidden, 12+ characters, at most 72 UTF-8 bytes): '),confirmation=await hiddenPassword('Confirm new password (hidden): ');if(password!==confirmation)throw Error('PASSWORDS_DO_NOT_MATCH');confirmation=''
  const result=await resetExistingAccount(pool,email,password)
  let httpVerified=false;try{const response=await fetch('http://127.0.0.1:3002/auth/login',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});if(response.ok){const body=await response.json();httpVerified=body.user?.id===result.id}}catch{}finally{password=''}
  await mkdir(new URL('../../.cache/',import.meta.url),{recursive:true});await writeFile(new URL('../../.cache/local-password-reset-status.json',import.meta.url),JSON.stringify({completedAt:new Date().toISOString(),passwordReset:true,authServiceVerified:true,httpLoginVerified:httpVerified,accountIdPreserved:true,otherAccountDataPreserved:true,tablesPreserved:result.tablesPreserved,preservationSha256:createHash('sha256').update(JSON.stringify(result.fingerprints)).digest('hex'),sessions:'Existing stateless JWTs have no per-account revocation support; expire within one hour',database:'ghostapply_v4_personal',port:5434})+'\n',{mode:0o600})
  console.log('Password reset complete. Account ID and all other database records preserved.')
  console.log(httpVerified?'Verified: login with the new password succeeded against the running backend.':'Password changed and authentication service verified. Running-backend HTTP verification unavailable; sign in in the browser.')
  console.log('Existing JWT sessions cannot be revoked per account in this version; they expire within one hour. Other accounts and signing keys were not changed.')
 }finally{await pool.end()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Reset not completed or verification failed. Check account selection, password confirmation/length, and personal v4 availability. No passwords or hashes were logged.');process.exitCode=1})
