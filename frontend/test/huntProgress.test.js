import test from 'node:test'
import assert from 'node:assert/strict'
import {activeHunt,nextHuntPoll} from '../src/huntProgress.js'
test('hunt polling follows only durable active states with a bounded five-second interval',()=>{
 for(const status of ['queued','running','cancelling']){assert.equal(activeHunt(status),true);assert.equal(nextHuntPoll(status,1),5000)}
})
test('terminal hunts and unknown statuses never schedule idle polling',()=>{
 for(const status of ['succeeded','partial','failed','cancelled',undefined,'unknown']){assert.equal(activeHunt(status),false);assert.equal(nextHuntPoll(status,1),null)}
})
test('a long active run stops automatic status requests at the session polling budget',()=>{
 assert.equal(nextHuntPoll('running',189),5000);assert.equal(nextHuntPoll('running',190),null);assert.equal(nextHuntPoll('running',191),null)
})
