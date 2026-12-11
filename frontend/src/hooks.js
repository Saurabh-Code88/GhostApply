import {useCallback,useEffect,useRef,useState} from 'react'
import {apiRequest} from './api.js'
export function useResource(path,token,onUnauthorized,revision=0,poll=false,cacheMs){
 const [state,setState]=useState({data:null,loading:true,error:null})
 useEffect(()=>{if(!path){setState({data:null,loading:false,error:null});return}const controller=new AbortController();let timer,reads=0
  async function load(){try{const data=await apiRequest(path,{token,signal:controller.signal,...(revision>0?{cacheMs:0}:cacheMs!==undefined?{cacheMs}:{})});if(controller.signal.aborted)return
   setState({data,loading:false,error:null});reads++
   if(poll&&data.automaticIndexing&&data.pendingDocuments>(data.failedDocuments||0)&&reads<120)timer=setTimeout(load,5000)
  }catch(error){if(!controller.signal.aborted){setState({data:null,loading:false,error});if(error.status===401)onUnauthorized()}}}
  setState(s=>({...s,loading:true,error:null}));load();return()=>{controller.abort();clearTimeout(timer)}
 },[path,token,onUnauthorized,revision,poll,cacheMs])
 return state
}
export function useFetchJobs(token,onUnauthorized,onComplete){
 const [state,setState]=useState({busy:false,summary:null,error:null}),active=useRef(false),mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 const fetchJobs=useCallback(async()=>{if(active.current)return;active.current=true;setState({busy:true,summary:null,error:null})
  try{const data=await apiRequest('/api/jobs/fetch',{token,method:'POST'});if(mounted.current){setState({busy:false,summary:data.summary,error:null});onComplete()}}
  catch(error){if(mounted.current){setState({busy:false,summary:error.summary||null,error});if(error.status===401)onUnauthorized();else if(error.summary?.newJobsInserted||error.summary?.existingJobsUpdated)onComplete()}}
  finally{active.current=false}
 },[token,onUnauthorized,onComplete])
 return {...state,fetchJobs}
}
