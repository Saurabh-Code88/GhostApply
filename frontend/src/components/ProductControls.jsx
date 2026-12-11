import {createContext,useContext,useEffect,useId,useRef,useState} from 'react'
import {Icon} from './ui.jsx'
import {internshipPreferenceConflict} from '../profileState.js'
import {readPreference,savePreference} from '../uiPreferences.js'
const ToastContext=createContext(()=>{})
export const useToast=()=>useContext(ToastContext)
export function ToastProvider({children}){
 const [message,setMessage]=useState(null)
 useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(null),5000);return()=>clearTimeout(timer)},[message])
 return <ToastContext.Provider value={text=>setMessage({text,id:Date.now()})}>{children}{message&&<div className="toast" role="status"><Icon name="check"/><span>{message.text}</span><button className="icon-button" aria-label="Dismiss notification" onClick={()=>setMessage(null)}><Icon name="close"/></button></div>}</ToastContext.Provider>
}
export function TagInput({label,value=[],onChange,max=30,disabled=false,hint='Type a value and press Enter',suggestions=[]}){
 const [text,setText]=useState(''),[error,setError]=useState(''),id=useId()
 function add(raw){const next=raw.trim();if(!next)return;if(next.length>100){setError('Keep each entry under 100 characters.');return}if(value.length>=max){setError('Use at most '+max+' entries.');return}if(!value.some(v=>v.toLowerCase()===next.toLowerCase()))onChange([...value,next]);setText('');setError('')}
 return <div className="tag-field"><label htmlFor={id}>{label}</label><div className={'tag-control '+(disabled?'disabled':'')}>{value.map(v=><span className="tag" key={v}>{v}<button type="button" disabled={disabled} aria-label={'Remove '+v} onClick={()=>onChange(value.filter(x=>x!==v))}><Icon name="close" size={12}/></button></span>)}<input id={id} disabled={disabled} value={text} maxLength={101} aria-describedby={id+'-help'} aria-invalid={!!error} placeholder={value.length?'Add another…':'Add '+label.toLowerCase()+'…'} onChange={e=>setText(e.target.value)} onBlur={()=>add(text)} onKeyDown={e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();add(text)}if(e.key==='Backspace'&&!text&&value.length)onChange(value.slice(0,-1))}}/></div><small id={id+'-help'} className={error?'field-error':'caption'}>{error||hint}</small>{suggestions.filter(v=>!value.includes(v)).length>0&&<div className="tag-suggestions">{suggestions.filter(v=>!value.includes(v)).map(v=><button type="button" className="text-button" key={v} disabled={disabled} onClick={()=>add(v)}>+ {v}</button>)}</div>}</div>
}
export function Drawer({label,onClose,children,footer}){
 const ref=useRef(null),close=useRef(onClose);close.current=onClose
 useEffect(()=>{const dialog=ref.current;dialog.showModal();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;dialog.close()}},[])
 return <dialog ref={ref} className="product-drawer" aria-label={label} onCancel={e=>{e.preventDefault();close.current()}} onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left)close.current()}}}><div className="drawer-top"><span>{label}</span><button className="icon-button" aria-label={'Close '+label.toLowerCase()} onClick={onClose}><Icon name="close"/></button></div><div className="drawer-content">{children}</div>{footer&&<div className="drawer-footer">{footer}</div>}</dialog>
}
export function AvailabilityWarning({profile,preferences}){
 if(!internshipPreferenceConflict(profile,preferences))return null
 return <div className="availability-warning" role="alert"><Icon name="info"/><div><strong>Internship preferences conflict with confirmed availability</strong><p>Internships are selected, but your confirmed profile says you are not available. They remain unsuitable until you explicitly update the facts or remove this preference.</p></div></div>
}
export function WorkspaceTabs({label,choices,value,onChange,className='workspace-tabs'}){
 const id=useId()
 return <div className={className} role="tablist" aria-label={label} onKeyDown={e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
  e.preventDefault();const index=choices.findIndex(([key])=>key===value)
  const next=e.key==='Home'?0:e.key==='End'?choices.length-1:(index+(e.key==='ArrowRight'?1:-1)+choices.length)%choices.length
  onChange(choices[next][0]);e.currentTarget.querySelectorAll('[role=tab]')[next]?.focus()
 }}>{choices.map(([key,text])=><button key={key} id={id+'-'+key} role="tab" tabIndex={value===key?0:-1} aria-selected={value===key} onClick={()=>onChange(key)}>{text}</button>)}</div>
}
export function useJobLayout(){
 const [value,setValue]=useState(()=>readPreference(localStorage,'ga_ui_job_layout','list',['list','grid']))
 return [value,next=>{savePreference(localStorage,'ga_ui_job_layout',next);setValue(next)}]
}
export function ViewToggle({value,onChange}){
 return <div className="view-toggle" role="group" aria-label="Job presentation">{[['list','List view'],['grid','Grid view']].map(([key,label])=><button type="button" key={key} aria-label={label} title={label} aria-pressed={value===key} onClick={()=>onChange(key)}><Icon name={key==='list'?'list':'tiles'} size={17}/></button>)}</div>
}
