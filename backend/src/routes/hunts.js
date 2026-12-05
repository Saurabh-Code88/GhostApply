import express from 'express'
import {asyncRoute,HttpError} from '../utils/httpError.js'
import {rateLimit} from '../middleware/security.js'
export function createSourcesRouter(getService){
 const r=express.Router()
 r.use(rateLimit({maximum:30,windowMs:60000,key:req=>req.user.userId}))
 r.post('/validate',asyncRoute(async(req,res)=>res.json(await getService().validate(req.user.userId,req.body))))
 r.post('/import-greenhouse',asyncRoute(async(req,res)=>res.json({sources:await getService().importGreenhouse(req.user.userId)})))
 r.post('/',asyncRoute(async(req,res)=>res.status(201).json({source:await getService().add(req.user.userId,req.body)})))
 r.get('/',asyncRoute(async(req,res)=>res.json({sources:await getService().list(req.user.userId)})))
 r.patch('/:id',asyncRoute(async(req,res)=>res.json({source:await getService().patch(req.user.userId,req.params.id,req.body)})))
 r.delete('/:id',asyncRoute(async(req,res)=>res.json({source:await getService().remove(req.user.userId,req.params.id)})))
 return r
}
export function createHuntsRouter(getService,enabled=false){
 const r=express.Router()
 r.use(rateLimit({maximum:30,windowMs:60000,key:req=>req.user.userId}))
 r.get('/config',(req,res)=>res.json({enabled,providers:['greenhouse','lever','ashby'],maxSources:8}))
 r.post('/',asyncRoute(async(req,res)=>{if(!enabled)throw new HttpError(503,'HUNT_ACTIVATION_GATED','Hunts are gated until coordinated multi-source integration');res.status(202).json(await getService().create(req.user.userId,req.body))}))
 r.get('/:id',asyncRoute(async(req,res)=>res.json({hunt:await getService().get(req.user.userId,req.params.id)})))
 r.post('/:id/cancel',asyncRoute(async(req,res)=>res.json(await getService().cancel(req.user.userId,req.params.id))))
 return r
}
