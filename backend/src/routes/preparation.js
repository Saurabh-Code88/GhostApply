import express from 'express'
import {asyncRoute,HttpError} from '../utils/httpError.js'
import {rateLimit} from '../middleware/security.js'
export function createPreparationRouter(service,enabled){
 const r=express.Router();r.use((req,res,next)=>enabled?next():next(new HttpError(503,'PREPARATION_ACTIVATION_GATED','Research and application preparation require explicit isolated local activation')))
 r.use(rateLimit({maximum:60,windowMs:60000,key:req=>req.user.userId}))
 r.get('/shortlist',asyncRoute(async(req,res)=>res.json({jobs:await service().selected(req.user.userId)})))
 r.post('/runs',rateLimit({maximum:6,windowMs:60000,key:req=>req.user.userId}),asyncRoute(async(req,res)=>res.status(202).json(await service().create(req.user.userId,req.body))))
 r.get('/runs/latest',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId)})))
 r.get('/runs/:id',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId,req.params.id)})))
 r.post('/runs/:id/cancel',asyncRoute(async(req,res)=>res.json(await service().cancel(req.user.userId,req.params.id))))
 r.get('/research',asyncRoute(async(req,res)=>res.json({research:await service().researches(req.user.userId)})))
 r.get('/packages',asyncRoute(async(req,res)=>res.json({packages:await service().packages(req.user.userId)})))
 r.get('/packages/:id',asyncRoute(async(req,res)=>res.json({package:await service().package(req.user.userId,req.params.id)})))
 r.patch('/packages/:id',asyncRoute(async(req,res)=>res.json(await service().edit(req.user.userId,req.params.id,req.body))))
 r.post('/packages/:id/reset',asyncRoute(async(req,res)=>res.json(await service().reset(req.user.userId,req.params.id,req.body))))
 r.get('/packages/:id/export',asyncRoute(async(req,res)=>{const file=await service().export(req.user.userId,req.params.id,req.query.format??'md');res.set({'Content-Type':file.type,'Content-Disposition':'attachment; filename="tailored-resume.'+file.extension+'"','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"});res.send(file.content)}))
 return r
}
