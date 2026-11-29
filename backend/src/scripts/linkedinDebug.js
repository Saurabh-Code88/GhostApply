import { pathToFileURL } from 'node:url'

export function diagnosticKeyword(args, env = process.env) {
  if (env.LINKEDIN_DEBUG !== 'true') throw new Error('Set LINKEDIN_DEBUG=true to enable local diagnostic files')
  if (args.length !== 1 || typeof args[0] !== 'string' || !args[0].trim() || args[0].length > 200) {
    throw new Error('Usage: npm run debug:linkedin -- "one search phrase" (maximum 200 characters)')
  }
  return args[0].trim()
}

export async function runDiagnostic(args, env = process.env, load = async () => {
  const [{ launchBrowser }, { withSourcePage }, { discoverLinkedIn }] = await Promise.all([
    import('../utils/browser.js'), import('../utils/sourceRun.js'), import('../utils/linkedinDiscovery.js')])
  return { run: keyword => withSourcePage(launchBrowser, page => discoverLinkedIn(page, [keyword], { debugOptions: { enabled: true } })) }
}) {
  const keyword = diagnosticKeyword(args, env)
  const services = await load()
  const jobs = await services.run(keyword)
  return { event: 'linkedin_diagnostic_complete', discovered: jobs.length, stored: 0 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDiagnostic(process.argv.slice(2))
    .then(result => console.log(JSON.stringify(result)))
    .catch(() => { console.error('LinkedIn diagnostic did not complete. Check arguments, LINKEDIN_DEBUG and the local diagnostic files; no database writes were attempted.'); process.exitCode = 1 })
}
