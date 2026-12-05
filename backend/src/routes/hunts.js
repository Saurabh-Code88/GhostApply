import express from 'express'
import {asyncRoute,HttpError} from '../utils/httpError.js'
import {rateLimit} from '../middleware/security.js'
import {DISCOVERY_PROVIDERS} from '../config/discoveryProviders.js'
export function createSourcesRouter(getService){
 const r=express.Router()
 // Five-item import batches: 100 companies require 40 resolve/save requests.
 // Expensive external work remains serial and globally admission-bounded.
 r.use(rateLimit({maximum:60,windowMs:60000,key:req=>req.user.userId}))
 r.get('/catalog',asyncRoute(async(req,res)=>res.json(await getService().catalog())))
 r.post('/resolve',asyncRoute(async(req,res)=>res.json(await getService().resolve(req.user.userId,req.body))))
 r.post('/parse-import',asyncRoute(async(req,res)=>res.json(await getService().parseImport(req.user.userId,req.body))))
 r.post('/resolve-batch',asyncRoute(async(req,res)=>res.json(await getService().resolveBatch(req.user.userId,req.body))))
 r.post('/save-batch',asyncRoute(async(req,res)=>res.json(await getService().saveBatch(req.user.userId,req.body))))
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
 r.get('/config',(req,res)=>res.json({enabled,providers:DISCOVERY_PROVIDERS,maxSources:8}))
 r.post('/',asyncRoute(async(req,res)=>{if(!enabled)throw new HttpError(503,'HUNT_ACTIVATION_GATED','Hunts are gated until coordinated multi-source integration');res.status(202).json(await getService().create(req.user.userId,req.body))}))
 r.get('/:id',asyncRoute(async(req,res)=>res.json({hunt:await getService().get(req.user.userId,req.params.id)})))
 r.post('/:id/cancel',asyncRoute(async(req,res)=>res.json(await getService().cancel(req.user.userId,req.params.id))))
 return r
}
