import express from 'express'
import {asyncRoute,HttpError} from '../utils/httpError.js'
import {rateLimit} from '../middleware/security.js'
export function createMatchesRouter(service,enabled){
 const router=express.Router()
 router.use((req,res,next)=>enabled?next():next(new HttpError(503,'MATCH_ACTIVATION_GATED','Match Agent is available only in explicitly enabled isolated local development')))
 router.use(rateLimit({maximum:60,windowMs:60000,key:req=>req.user.userId}))
 router.get('/preferences',asyncRoute(async(req,res)=>res.json(await service().preferences(req.user.userId))))
 router.put('/preferences',asyncRoute(async(req,res)=>res.json(await service().preferences(req.user.userId,req.body))))
 router.get('/',asyncRoute(async(req,res)=>{
  if(Object.keys(req.query).some(k=>!['page','category'].includes(k))||req.query.page!==undefined&&!/^[1-9]\d{0,3}$/.test(req.query.page)||req.query.category&&!['all','strong','compatible','needs_verification','confirmed_conflict','promising','unsuitable','saved'].includes(req.query.category))throw new HttpError(400,'INVALID_MATCH_FILTER','Use supported match categories and page')
  res.json(await service().list(req.user.userId,{page:Number(req.query.page??1),category:req.query.category??'all'}))
 }))
 router.post('/runs',asyncRoute(async(req,res)=>{if(req.body&&Object.keys(req.body).length)throw new HttpError(400,'INVALID_MATCH_REQUEST','No job IDs or owner overrides are accepted');res.status(202).json(await service().enqueue(req.user.userId))}))
 router.get('/runs/latest',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId)})))
 router.get('/runs/:id',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId,req.params.id)})))
 router.post('/runs/:id/cancel',asyncRoute(async(req,res)=>res.json(await service().cancel(req.user.userId,req.params.id))))
 router.patch('/:id',asyncRoute(async(req,res)=>{if(!req.body||Object.keys(req.body).some(k=>k!=='reviewStatus'))throw new HttpError(400,'INVALID_REVIEW','Only reviewStatus is accepted');res.json(await service().review(req.user.userId,req.params.id,req.body.reviewStatus))}))
 return router
}
