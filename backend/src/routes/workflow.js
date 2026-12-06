import express from 'express'
import {asyncRoute,HttpError} from '../utils/httpError.js'
import {rateLimit} from '../middleware/security.js'
const gate=enabled=>(req,res,next)=>enabled?next():next(new HttpError(503,'WORKFLOW_ACTIVATION_GATED','Tracker and orchestration require the separately approved isolated local migration and activation'))
export function createWorkflowRouter(service,enabled){
 const r=express.Router();r.use(gate(enabled));r.use(rateLimit({maximum:90,windowMs:60000,key:req=>req.user.userId}))
 r.get('/dashboard',asyncRoute(async(req,res)=>res.json(await service().dashboard(req.user.userId))))
 r.get('/preferences',asyncRoute(async(req,res)=>res.json(await service().preferences(req.user.userId))))
 r.put('/preferences',asyncRoute(async(req,res)=>res.json(await service().preferences(req.user.userId,req.body))))
 r.post('/runs',rateLimit({maximum:4,windowMs:60000,key:req=>req.user.userId}),asyncRoute(async(req,res)=>res.status(202).json(await service().create(req.user.userId,req.body))))
 r.get('/runs/latest',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId)})))
 r.get('/runs/:id',asyncRoute(async(req,res)=>res.json({run:await service().run(req.user.userId,req.params.id)})))
 r.post('/runs/:id/cancel',asyncRoute(async(req,res)=>res.json(await service().cancel(req.user.userId,req.params.id))))
 r.get('/tracker',asyncRoute(async(req,res)=>res.json({applications:await service().tracker(req.user.userId)})))
 r.post('/tracker',asyncRoute(async(req,res)=>res.status(201).json(await service().addTracker(req.user.userId,req.body))))
 r.get('/tracker/:id',asyncRoute(async(req,res)=>res.json(await service().tracker(req.user.userId,req.params.id))))
 r.patch('/tracker/:id',asyncRoute(async(req,res)=>res.json(await service().editTracker(req.user.userId,req.params.id,req.body))))
 r.post('/packages/:id/approve',asyncRoute(async(req,res)=>res.json(await service().reviewPackage(req.user.userId,req.params.id))))
 r.get('/notifications',asyncRoute(async(req,res)=>res.json({notifications:await service().notifications(req.user.userId)})))
 r.patch('/notifications/:id/read',asyncRoute(async(req,res)=>res.json(await service().notifications(req.user.userId,req.params.id))))
 r.post('/trigger-token',rateLimit({maximum:3,windowMs:60000,key:req=>req.user.userId}),asyncRoute(async(req,res)=>res.json(await service().triggerToken(req.user.userId))))
 return r
}
export function createExternalWorkflowRouter(service,enabled){const r=express.Router();r.use(gate(enabled));r.post('/tick',rateLimit({maximum:5,windowMs:60000}),asyncRoute(async(req,res)=>{if(req.body&&Object.keys(req.body).length)throw new HttpError(400,'INVALID_TRIGGER','No owner or workflow overrides allowed');const bearer=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];res.status(202).json(await service().externalTick(bearer))}));return r}
