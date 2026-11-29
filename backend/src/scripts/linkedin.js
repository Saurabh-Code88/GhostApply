import { runUserCommand, loadCommandServices } from './userCommand.js'

runUserCommand(process.argv.slice(2), 'linkedin', loadCommandServices)
  .then(result => console.log(JSON.stringify({ event: 'cli_summary', ...result })))
  .catch(error => {
    console.error(JSON.stringify({ event: 'cli_failed', error: (['INVALID_USER_ID', 'USER_NOT_FOUND'].includes(error.code) ? error.message : error.summary?.error) || 'Command failed; check user ID, resume, embeddings and database readiness' }))
    process.exitCode = 1
  })
