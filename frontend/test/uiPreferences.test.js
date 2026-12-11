import test from 'node:test'
import assert from 'node:assert/strict'
import {readPreference,savePreference,resolveTheme,recentSearches,rememberSearch,THEME_KEY} from '../src/uiPreferences.js'
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}}
test('theme preferences remain usable with missing, invalid or unavailable storage',()=>{
 const s=storage();assert.equal(readPreference(s,THEME_KEY,'dark',['dark','light','system']),'dark')
 savePreference(s,THEME_KEY,'light');assert.equal(readPreference(s,THEME_KEY,'dark',['dark','light','system']),'light')
 s.setItem(THEME_KEY,'invalid');assert.equal(readPreference(s,THEME_KEY,'dark',['dark','light','system']),'dark')
 const unavailable={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}
 assert.equal(readPreference(unavailable,THEME_KEY,'dark',['dark','light']),'dark');assert.doesNotThrow(()=>savePreference(unavailable,THEME_KEY,'light'))
 assert.equal(resolveTheme('system',false),'light');assert.equal(resolveTheme('system',true),'dark');assert.equal(resolveTheme('light',true),'light')
})
test('recent searches are bounded, deduplicated and isolated by account',()=>{
 const s=storage()
 for(const q of ['backend','frontend','junior','graduate','intern','BACKEND'])rememberSearch(s,'first',q)
 assert.deepEqual(recentSearches(s,'first'),['BACKEND','intern','graduate','junior','frontend'])
 assert.deepEqual(recentSearches(s,'second'),[])
 s.setItem('ga_ui_searches:second','{"not":"an array"}');assert.deepEqual(recentSearches(s,'second'),[])
 s.setItem('ga_ui_searches:second','[null,3,"","valid"]');assert.deepEqual(recentSearches(s,'second'),['valid'])
})

