import test from 'node:test'
import assert from 'node:assert/strict'
import {validateApiOrigin} from '../apiOrigin.js'
test('production API configuration accepts same-origin or exact secure origins and rejects leaked credentials',()=>{
 for(const value of ['', 'https://api.example.invalid'])assert.equal(validateApiOrigin(value,true),value)
 for(const value of ['http://api.example.invalid','https://secret:password@api.example.invalid','https://api.example.invalid/path','javascript:alert(1)'])assert.throws(()=>validateApiOrigin(value,true),e=>!e.message.includes('password'))
})
