import { randomUUID } from 'node:crypto'
import { HttpError } from '../utils/httpError.js'
import { requireUserId } from '../utils/tenant.js'

export function createIngestionStore(pool,{durableAdmission=false}={}) {
  return {
    async withOwner(userId, work) {
      requireUserId(userId)
      const client = await pool.connect(); let locked = false, globalLocked=false, broken = false
      try {
        if(durableAdmission){globalLocked=(await client.query("SELECT pg_try_advisory_lock(hashtext('hunt-admission'),0) AS locked")).rows[0]?.locked===true;if(!globalLocked)throw new HttpError(409,'HUNT_BUSY','Discovery is active');if((await client.query("SELECT id FROM hunt_runs WHERE status IN ('queued','running','cancelling') LIMIT 1")).rowCount)throw new HttpError(409,'HUNT_BUSY','Discovery is active')}
        const result = await client.query('SELECT pg_try_advisory_lock(hashtext($1), hashtext($2)) AS locked', ['greenhouse-ingestion', userId])
        locked = result.rows[0]?.locked === true
        if (!locked) throw new HttpError(409, 'FETCH_IN_PROGRESS', 'A fetch is already running for this account')
        const owner = await client.query('SELECT id FROM users WHERE id = $1', [userId])
        if (owner.rowCount !== 1) throw new HttpError(401, 'UNAUTHORIZED', 'Account no longer exists')
        return await work({
          save: async (job, fetchedAt) => {
            // Foundation admits only the currently enabled provider. Extra internal
            // normalized metadata is intentionally not persisted in the v3 schema.
            if(job.source !== 'greenhouse') throw new HttpError(400, 'UNSUPPORTED_PROVIDER', 'Unsupported provider')
            await client.query('BEGIN')
            try {
              const found = await client.query(`SELECT id, source, providerjobid, boardtoken, documenthash FROM jobs
                WHERE userid = $1 AND ((source = $5 AND boardtoken = $2 AND providerjobid = $3) OR url = $4) FOR UPDATE`,
                [userId, job.boardToken, job.providerJobId, job.url, job.source])
              if (found.rows.length > 1 || found.rows.some(row => row.source !== job.source || (row.providerjobid && (row.providerjobid !== job.providerJobId || row.boardtoken !== job.boardToken)))) {
                await client.query('COMMIT'); return 'duplicate'
              }
              const old = found.rows[0]
              const columns = ['providerjobid','boardtoken','title','company','description','location','department','employmenttype','rolecategory','experiencelevel','locationeligibility','documenthash','url','postedat','providerupdatedat']
              const values = [job.providerJobId, job.boardToken, job.title, job.company, job.description, job.location, job.department, job.employmentType, job.roleCategory, job.experienceLevel, job.locationEligibility, job.documentHash, job.url, job.postedAt?.toISOString() || null, job.providerUpdatedAt?.toISOString() || null]
              if (old) {
                // Keep IDs, discovery time, vector bytes, status and unrelated history intact.
                await client.query(`UPDATE jobs SET ${columns.map((name,i) => `${name} = $${i+1}`).join(', ')},
                  lastfetchedat = $16, updatedat = $16, embeddingstale = embeddingstale OR documenthash IS DISTINCT FROM $12
                  WHERE id = $17 AND userid = $18`, [...values, fetchedAt.toISOString(), old.id, userId])
              } else {
                await client.query(`INSERT INTO jobs (id, userid, source, ${columns.join(', ')}, createdat, updatedat, lastfetchedat, embeddingstale)
                  VALUES ($1, $2, 'greenhouse', ${values.map((_,i) => `$${i+3}`).join(', ')}, $18, $18, $18, true)`, [randomUUID(), userId, ...values, fetchedAt.toISOString()])
              }
              await client.query('COMMIT')
              return !old ? 'inserted' : old.documenthash === job.documentHash ? 'duplicate' : 'updated'
            } catch (error) {
              try { await client.query('ROLLBACK') } catch { broken = true }
              // URL/index races remain safe; unrelated rows never get overwritten.
              if (error.code === '23505') return 'duplicate'
              throw new HttpError(503, 'INGESTION_DATABASE_FAILED', 'Job storage is unavailable; already stored jobs are preserved')
            }
          },
          complete: async at => { const result = await client.query('UPDATE users SET lastgreenhousefetchat = $1 WHERE id = $2', [at.toISOString(), userId]); if (result.rowCount !== 1) throw new Error('Account no longer exists') }
        })
      } finally {
        if (locked) { try { await client.query('SELECT pg_advisory_unlock(hashtext($1), hashtext($2))', ['greenhouse-ingestion', userId]) } catch { broken = true } }
        if(globalLocked)try{await client.query("SELECT pg_advisory_unlock(hashtext('hunt-admission'),0)")}catch{broken=true}
        client.release(broken)
      }
    }
  }
}
