import {createContext,useCallback,useContext,useEffect,useState} from 'react'
import {THEME_KEY,readPreference,resolveTheme,savePreference} from '../uiPreferences.js'
import {Icon} from './ui.jsx'
const ThemeContext=createContext(null)
export function initializeTheme(){
 const preference=readPreference(window.localStorage,THEME_KEY,'dark',['dark','light','system'])
 document.documentElement.dataset.theme=resolveTheme(preference,window.matchMedia('(prefers-color-scheme: dark)').matches)
 return preference
}
export function ThemeProvider({children}){
 const [preference,setPreference]=useState(()=>readPreference(window.localStorage,THEME_KEY,'dark',['dark','light','system']))
 const [theme,setTheme]=useState(()=>resolveTheme(preference,window.matchMedia('(prefers-color-scheme: dark)').matches))
 useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)'),apply=()=>{const value=resolveTheme(preference,media.matches);document.documentElement.dataset.theme=value;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',value==='dark'?'#101114':'#f4f5f7');setTheme(value)};apply();media.addEventListener('change',apply);return()=>media.removeEventListener('change',apply)},[preference])
 const choose=useCallback(value=>{savePreference(window.localStorage,THEME_KEY,value);setPreference(value)},[])
 return <ThemeContext.Provider value={{preference,theme,setPreference:choose}}>{children}</ThemeContext.Provider>
}
export const useTheme=()=>useContext(ThemeContext)
export function ThemeSwitcher(){
 const {theme,setPreference}=useTheme()
 return <button type="button" className="icon-button theme-toggle" data-testid="theme-toggle" aria-label={'Switch to '+(theme==='dark'?'light':'dark')+' theme'} title={'Switch to '+(theme==='dark'?'light':'dark')+' theme'} onClick={()=>setPreference(theme==='dark'?'light':'dark')}><Icon name={theme==='dark'?'sun':'moon'} size={19}/></button>
}

