import test from 'node:test'
import assert from 'node:assert/strict'
import {runtimeConfig} from '../src/config/runtime.js'
import {createWorkflowAgent} from '../src/services/workflowAgent.js'
const env={NODE_ENV:'production',JWT_SECRET:'A9vK2qR7mX4pL8sN6cT3wY5hB1dF0zJu',FRONTEND_URL:'https://app.example.invalid',DATABASE_URL:'postgresql://synthetic:fixture@db.example.invalid/test?sslmode=require&sslaccept=strict&connection_limit=2&pool_timeout=5'}
test('production v4 needs both explicit activation flags',()=>{
 assert.equal(runtimeConfig(env).v4Production,false)
 for(const patch of [{MULTISOURCE_HUNTS_ENABLED:'true'},{V4_PRODUCTION_ENABLED:'true'},{V4_PRODUCTION_ENABLED:'yes'}])assert.throws(()=>runtimeConfig({...env,...patch}),{code:'CONFIGURATION_INVALID'})
 assert.equal(runtimeConfig({...env,MULTISOURCE_HUNTS_ENABLED:'true',V4_PRODUCTION_ENABLED:'true'}).v4Production,true)
})
test('v4 activation never exempts production TLS, origin or secret policy',()=>{
 const enabled={...env,MULTISOURCE_HUNTS_ENABLED:'true',V4_PRODUCTION_ENABLED:'true'}
 for(const patch of [{DB_SSL_REJECT_UNAUTHORIZED:'false'},{DATABASE_URL:env.DATABASE_URL.replace('sslmode=require','sslmode=disable')},{FRONTEND_URL:'http://public.example.invalid'},{JWT_SECRET:'x'.repeat(40)}])assert.throws(()=>runtimeConfig({...enabled,...patch}),{code:'CONFIGURATION_INVALID'})
})
test('disabled recurrence cannot admit due schedules or save enabled preferences',async()=>{
 const store=new Proxy({},{get(){throw Error('No database call is allowed')}})
 const agent=createWorkflowAgent({store,recurringEnabled:false})
 assert.deepEqual(await agent.tick(),{started:0})
 assert.deepEqual(await agent.tick('owner'),{started:0})
 await assert.rejects(agent.preferences('owner',{enabled:true,confirmRecurring:true}),{code:'RECURRING_DISABLED'})
 await agent.close()
})
import {startServer} from '../src/index.js'
test('production v4 warms local model before HTTP admission and fails closed on warmup failure',async()=>{
 const events=[]
 const db={initDB:async()=>events.push('db'),assertProductionSchema:async()=>events.push('schema'),getDBHealth:async()=>({db:'up',vector:'ready'}),default:{end:async()=>events.push('pool closed')},prisma:{$connect:async()=>events.push('orm'),$disconnect:async()=>events.push('orm closed')}}
 await assert.rejects(startServer({env:{...env,V4_PRODUCTION_ENABLED:'true',MULTISOURCE_HUNTS_ENABLED:'true'},loadDatabase:async()=>db,warmModel:async()=>{events.push('model');throw Error('offline model unavailable')}}),/offline model unavailable/)
 assert.deepEqual(events.slice(0,4),['db','schema','orm','model'])
 assert.ok(events.includes('pool closed')&&events.includes('orm closed'))
})
