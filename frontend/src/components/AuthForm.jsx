import {useState} from 'react'
import {apiRequest} from '../api.js'
import {Brand,Icon} from './ui.jsx'
export default function AuthForm({onLogin}){
 const [register,setRegister]=useState(false),[busy,setBusy]=useState(false),[visible,setVisible]=useState(false),[message,setMessage]=useState(null)
 async function submit(event){
  event.preventDefault();if(busy)return
  const data=new FormData(event.currentTarget),body={email:data.get('email'),password:data.get('password')}
  if(register)body.name=data.get('name')
  if(new TextEncoder().encode(body.password).length>72){setMessage({error:true,text:'Use a password within 72 UTF-8 bytes.'});return}
  setBusy(true);setMessage(null)
  try{const result=await apiRequest(register?'/auth/register':'/auth/login',{method:'POST',body});if(register){setRegister(false);setVisible(false);setMessage({error:false,text:result.message})}else onLogin(result)}
  catch(error){setMessage({error:true,text:error.message})}
  finally{setBusy(false)}
 }
 return <main className="auth-layout"><section className="auth-story"><Brand/><div className="auth-positioning"><span className="eyebrow">JOB DISCOVERY, WITH PERSPECTIVE</span><h1>Your next move.<br/><span>Grounded in evidence.</span></h1><p>Find the roles worth your attention. Understand what they require. Keep the original evidence a click away.</p><div className="auth-features"><div><Icon name="jobs"/><span><strong>Discover with intention</strong><small>Public company jobs, in one focused workspace.</small></span></div><div><Icon name="spark"/><span><strong>Ask. Inspect. Decide.</strong><small>AI-selected evidence. Source-backed qualifications.</small></span></div><div><Icon name="file"/><span><strong>Make it personal, optionally</strong><small>Your resume adds context. It is never required.</small></span></div></div></div><p className="auth-footnote">Less noise. A clearer path forward.</p></section><section className="auth-form-side"><div className="auth-form-wrap"><div className="auth-mobile-brand"><Brand/></div><span className="auth-welcome-icon"><Icon name={register?'file':'arrow'} size={22}/></span><h2>{register?'Create your workspace':'Welcome back'}</h2><p className="auth-description">{register?'A focused home for your next opportunity.':'Sign in to pick up your search.'}</p><form key={register?'register':'login'} onSubmit={submit}>
 {register&&<label htmlFor="auth-name">Name <span className="muted">(optional)</span><input id="auth-name" name="name" maxLength={80} autoComplete="name" placeholder="Your name"/></label>}
 <label htmlFor="auth-email">Email address<input id="auth-email" name="email" type="email" required maxLength={254} autoComplete="username" placeholder="you@example.com"/></label><label htmlFor="auth-password">Password<span className="password-field"><input id="auth-password" aria-label="Password" name="password" type={visible?'text':'password'} required minLength={register?12:1} autoComplete={register?'new-password':'current-password'} placeholder={register?'At least 12 characters':'Enter your password'} aria-describedby={register?'password-help':undefined}/><button type="button" className="icon-button" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(x=>!x)}><Icon name="eye" size={17}/></button></span></label>{register&&<p className="caption" id="password-help">At least 12 characters, within 72 UTF-8 bytes.</p>}
 {message&&<p className={'auth-message '+(message.error?'error':'')} role={message.error?'alert':'status'}>{message.text}</p>}
 <button className="button primary auth-submit" disabled={busy}>{busy?'Please wait…':register?'Create account':'Sign in'}<Icon name="arrow" size={16}/></button></form><p className="auth-switch">{register?'Already have an account?':'New to GhostApply?'} <button className="text-button" disabled={busy} onClick={()=>{setRegister(x=>!x);setMessage(null);setVisible(false)}}>{register?'Sign in':'Create an account'}</button></p><div className="auth-security"><Icon name="info" size={14}/><p>Account recovery is not available yet. Keep your sign-in credentials secure.</p></div></div></section></main>
}
