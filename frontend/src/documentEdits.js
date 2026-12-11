export function documentPatch(current,drafts,reviewStatus){
 const changes=Object.fromEntries(Object.entries(drafts).filter(([key,value])=>value!==current.drafts[key]))
 if(JSON.stringify(changes).length>48000)throw Error('Combined document edits exceed 48,000 characters. Shorten the drafts before saving; your unsaved edits are preserved.')
 return {revision:current.revision,...(Object.keys(changes).length?{drafts:changes}:{}),...(reviewStatus?{reviewStatus}:{})}
}
