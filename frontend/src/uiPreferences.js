export const THEME_KEY='ga_ui_theme'
export function readPreference(storage,key,fallback,allowed){
 try{const value=storage?.getItem(key);return allowed.includes(value)?value:fallback}catch{return fallback}
}
export function savePreference(storage,key,value){try{storage?.setItem(key,value)}catch{/* Storage may be unavailable in private browsing. */}}
export function resolveTheme(preference,systemDark=true){return preference==='system'?(systemDark?'dark':'light'):preference==='light'?'light':'dark'}
export function recentSearches(storage,owner){
 try{const value=JSON.parse(storage?.getItem('ga_ui_searches:'+owner)||'[]');return Array.isArray(value)?value.filter(q=>typeof q==='string'&&q.trim()&&q.length<=500).slice(0,5):[]}catch{return []}
}
export function rememberSearch(storage,owner,query){
 const value=query.trim().slice(0,500),list=[value,...recentSearches(storage,owner).filter(q=>q.toLowerCase()!==value.toLowerCase())].filter(Boolean).slice(0,5)
 savePreference(storage,'ga_ui_searches:'+owner,JSON.stringify(list));return list
}

