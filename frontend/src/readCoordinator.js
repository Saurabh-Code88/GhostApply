// Per-session read sharing. An unmounted subscriber never cancels another view's read.
export function createReadCoordinator(now=()=>Date.now()) {
 const pending=new Map(),cache=new Map(),cooldowns=new Map(),epochs=new Map();let generation=0
 function clear(){generation++;cache.clear();pending.clear();cooldowns.clear();epochs.clear()}
 function invalidate(owner,preserve=[]){epochs.set(owner,(epochs.get(owner)||0)+1);for(const map of [cache,pending])for(const key of map.keys())if(key.startsWith(owner+'\n')&&!preserve.some(path=>key===owner+'\n'+path))map.delete(key)}
 function guard(key){const blocked=cooldowns.get(key);if(blocked&&blocked.until>now())throw blocked.error}
 function cooldown(key,error){if(error.status===429&&error.retryAt>now())cooldowns.set(key,{until:error.retryAt,error})}
 function read(key,load,ttl=5000){
  const blocked=cooldowns.get(key);if(blocked&&blocked.until>now())return Promise.reject(blocked.error)
  const value=cache.get(key);if(ttl>0&&value&&value.until>now())return Promise.resolve(value.data)
  if(pending.has(key))return pending.get(key)
  const owner=key.split('\n')[0],epoch=epochs.get(owner)||0,started=generation
  const task=Promise.resolve().then(load).then(data=>{if(generation===started&&(epochs.get(owner)||0)===epoch)cache.set(key,{data,until:now()+ttl});return data}).catch(error=>{if(error.status===429&&error.retryAt>now()&&generation===started)cooldowns.set(key,{until:error.retryAt,error});throw error}).finally(()=>{if(pending.get(key)===task)pending.delete(key)})
  pending.set(key,task);return task
 }
 return {read,invalidate,clear,guard,cooldown}
}
export function retryAt(value,now=Date.now()){
 if(!value)return now+30000
 const seconds=Number(value);return Number.isFinite(seconds)?now+Math.max(0,seconds)*1000:Math.max(now,Date.parse(value)||now+30000)
}
export function subscribe(task,signal){
 if(!signal)return task
 if(signal.aborted)return Promise.reject(new DOMException('Aborted','AbortError'))
 return new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});task.then(value=>{signal.removeEventListener('abort',abort);if(!signal.aborted)resolve(value)},error=>{signal.removeEventListener('abort',abort);if(!signal.aborted)reject(error)})})
}
