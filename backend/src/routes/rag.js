import express from 'express'
import { asyncRoute } from '../utils/httpError.js'
import { rateLimit } from '../middleware/security.js'
export function createRagRouter(service,limits={}) {
  const router=express.Router()
  router.get('/status',asyncRoute(async(req,res)=>res.json(await service.status(req.user.userId))))
  const expensive=rateLimit({maximum:6,windowMs:60000,key:req=>req.user.userId,...limits})
  router.post('/search',expensive,asyncRoute(async(req,res)=>res.json(await service.search(req.user.userId,req.body))))
  router.post('/ask',expensive,asyncRoute(async(req,res)=>res.json(await service.ask(req.user.userId,req.body))))
  return router
}
