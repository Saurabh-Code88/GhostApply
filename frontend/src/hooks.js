import {useCallback,useEffect,useRef,useState} from 'react'
import {apiRequest} from './api.js'
export function useResource(path,token,onUnauthorized,revision=0){
 const [state,setState]=useState({data:null,loading:true,error:null})
 useEffect(()=>{const controller=new AbortController();setState(s=>({...s,loading:true,error:null}));apiRequest(path,{token,signal:controller.signal}).then(data=>{if(!controller.signal.aborted)setState({data,loading:false,error:null})}).catch(error=>{if(error.name!=='AbortError'){setState({data:null,loading:false,error});if(error.status===401)onUnauthorized()}});return()=>controller.abort()},[path,token,onUnauthorized,revision])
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
