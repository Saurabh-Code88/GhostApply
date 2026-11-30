import express from 'express'
import { asyncRoute } from '../utils/httpError.js'
export function createRagRouter(service) {
  const router=express.Router()
  router.get('/status',asyncRoute(async(req,res)=>res.json(await service.status(req.user.userId))))
  return router
}
