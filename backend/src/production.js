// Production must never inherit a development .env or silently select development policy.
process.env.NODE_ENV='production'
const {runServer}=await import('./index.js')
runServer({loadEnvironment:false})
