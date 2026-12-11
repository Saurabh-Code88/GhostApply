import {test} from 'node:test'
import assert from 'node:assert/strict'
import {qualificationClauses} from '../src/services/qualificationEvidence.js'
import {scoreMatch} from '../src/services/matchScoring.js'
test('Question-form qualifications headings end responsibility scope',()=>{
 const records=qualificationClauses('About the role\nBuild user interfaces.\nWhat are we looking for?\nExperience working in ReactJS.',{completeSource:true})
 assert.equal(records.find(r=>r.text==='Experience working in ReactJS.').classification,'required')
})
test('Notes after responsibilities retain internship duration as verification, not a fabricated fact',()=>{
 const job={id:'test-only',title:'Frontend Engineering Intern',location:'Bengaluru, India',description:'About the role\nBuild interfaces.\nWhat are we looking for?\nExperience working in ReactJS.\nPlease Note :\nDuration of this internship will be 3-6 Months.',source:'test',documentHash:'test'}
 const confirmed=Object.freeze({internshipAvailable:true,onsiteAvailable:true,professionalExperienceYears:0,confirmedSkills:['React']}),before=JSON.stringify(confirmed)
 const result=scoreMatch(job,{confirmed},{targetRoles:['Frontend Developer'],primarySkills:['React']})
 assert.equal(result.opportunityClass,'promising');assert.ok(result.unknowns.some(r=>r.field==='internshipDuration'))
 assert.equal(JSON.stringify(confirmed),before)
 const unavailable=scoreMatch(job,{confirmed:{...confirmed,internshipAvailable:false}},{targetRoles:['Frontend Developer'],primarySkills:['React']})
 assert.equal(unavailable.opportunityClass,'unsuitable')
})
