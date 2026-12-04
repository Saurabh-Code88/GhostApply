// Avoid fetch/Undici cold initialization under Render's 0.1 CPU quota.
import {get} from 'node:http'
try {
  const request = get({host:'127.0.0.1',port:process.env.PORT||3001,path:'/health',timeout:4000}, response => {
    response.resume()
    process.exit(response.statusCode>=200&&response.statusCode<300?0:1)
  })
  request.on('timeout',()=>request.destroy())
  request.on('error',()=>process.exit(1))
} catch {
  process.exit(1)
}
