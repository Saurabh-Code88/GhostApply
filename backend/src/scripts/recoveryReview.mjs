// Record agent source inspections for the current local profile/job versions.
import {readFile,writeFile} from 'node:fs/promises'
import dotenv from 'dotenv'
import pg from 'pg'
const settings=dotenv.parse(await readFile(new URL('../../.env.v4.local',import.meta.url),'utf8')),url=new URL(settings.DATABASE_URL)
if(url.hostname!=='127.0.0.1'||url.port!=='5434'||url.pathname!=='/ghostapply_v4_personal'||settings.NODE_ENV!=='development')throw Error('Expected isolated local personal database')
const owner=process.argv[process.argv.indexOf('--user-id')+1]
if(!owner||!process.argv.includes('--apply'))throw Error('Use --apply --user-id <local account id>')
const current=JSON.parse(await readFile('.cache/recovery/recovered-matches.json','utf8')),pool=new pg.Pool({connectionString:url.href})
const discovery=JSON.parse(await readFile('.cache/recovery/live-discovery-results.json','utf8'))
const notes=JSON.parse(await readFile('.cache/recovery/source-review-notes.json','utf8'))
const inspections=[]
try{
 const rows=(await pool.query(`SELECT m.id,m.eligibility,m.explanation,j.url,j.providerjobid,j.lastfetchedat FROM job_matches m JOIN jobs j ON j.id=m.jobid AND j.userid=m.userid WHERE m.userid=$1 AND m.contextversion=$2 AND m.algorithm=$3`,[owner,current.contextVersion,current.algorithm])).rows
 for(const r of rows){const entry=Object.entries(notes).find(([key])=>r.url.includes(key)||r.providerjobid===key);if(!entry)continue;const [outcome,summary,shortlist]=entry[1],batch=discovery.find(b=>b.opportunities.some(j=>j.applicationUrl===r.url||j.applicationUrl?.startsWith(r.url+'/'))),review={outcome,summary,checkedAt:batch?.checkedAt??r.lastfetchedat,reviewedAt:new Date().toISOString(),reviewer:'agent_source_inspection',originalUrl:r.url};
  await pool.query("UPDATE job_matches SET explanation=jsonb_set(explanation,'{manualReview}',$3::jsonb),reviewstatus=CASE WHEN $4 THEN 'saved' ELSE reviewstatus END WHERE id=$1 AND userid=$2",[r.id,owner,JSON.stringify(review),shortlist&&r.eligibility!=='confirmed_conflict']);inspections.push(review)
 }
 const rejected=JSON.parse(await readFile('.cache/recovery/rejected-reviews.json','utf8'))
 await writeFile('.cache/recovery/manual-screening.json',JSON.stringify({inspections,rejected,notes:'Descriptions were read directly from current public API/official-page evidence. Rejected candidates are not added merely to reach 20.'},null,2))
 console.log(JSON.stringify({sourceInspectionsRecorded:inspections.length,additionalCandidatesScreened:rejected.length,shortlisted:(await pool.query("SELECT eligibility,count(*)::int count FROM job_matches WHERE userid=$1 AND contextversion=$2 AND algorithm=$3 AND reviewstatus='saved' GROUP BY eligibility",[owner,current.contextVersion,current.algorithm])).rows}))
}finally{await pool.end()}
