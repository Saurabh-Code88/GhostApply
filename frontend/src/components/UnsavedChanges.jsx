import {createContext,useCallback,useContext,useEffect,useId,useRef,useState} from 'react'
const Context=createContext({navigate:fn=>fn(),register:()=>()=>{}})
export function UnsavedChangesProvider({children}){
 const entries=useRef(new Map()),dialog=useRef(null),[pending,setPending]=useState(null)
 const register=useCallback((id,entry)=>{entries.current.set(id,entry);return()=>entries.current.delete(id)},[])
 const navigate=useCallback((action,cancel)=>{const dirty=[...entries.current.values()].filter(e=>e.dirty);if(dirty.length)setPending({action,dirty,cancel});else action()},[])
 useEffect(()=>{if(pending)dialog.current?.showModal();else dialog.current?.close()},[pending])
 return <Context.Provider value={{register,navigate}}>{children}<dialog className="confirmation-dialog" ref={dialog} aria-labelledby="unsaved-title" onCancel={()=>{pending?.cancel?.();setPending(null)}}><div className="confirmation-body"><span className="eyebrow">UNSAVED CHANGES</span><h2 id="unsaved-title">Keep editing or leave?</h2><p>Your draft has not been saved. Leaving will discard these edits; your saved profile and confirmed facts stay unchanged.</p><div className="confirmation-actions"><button className="button secondary" autoFocus onClick={()=>{pending?.cancel?.();setPending(null)}}>Keep editing</button><button className="button danger" onClick={()=>{const next=pending;setPending(null);next?.dirty.forEach(e=>e.discard());next?.action()}}>Discard draft & leave</button></div></div></dialog></Context.Provider>
}
export const useNavigationGuard=()=>useContext(Context).navigate
export function useUnsavedChanges(dirty,onDiscard){
 const id=useId(),{register}=useContext(Context),discard=useRef(onDiscard);discard.current=onDiscard
 useEffect(()=>register(id,{dirty,discard:()=>discard.current?.()}),[id,dirty,register])
 useEffect(()=>{if(!dirty)return;const warn=e=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
}

