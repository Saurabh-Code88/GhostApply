import { useState } from 'react'
import { apiRequest } from '../api.js'
export default function AuthForm({ onLogin }) {
  const [register, setRegister] = useState(false), [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage('')
    const data = new FormData(event.currentTarget)
    const body = { email: data.get('email'), password: data.get('password') }
    if (register) body.name = data.get('name')
    try {
      const result = await apiRequest(register ? '/auth/register' : '/auth/login', { method: 'POST', body })
      if (register) { setRegister(false); setMessage(result.message) }
      else onLogin(result)
    } catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }
  return <main className="auth card">
    <h1>GhostApply</h1><h2>{register ? 'Create account' : 'Sign in'}</h2>
    <form onSubmit={submit}>
      {register && <label>Name<input name="name" maxLength={80} autoComplete="name" /></label>}
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="username" /></label>
      <label>Password<input name="password" type="password" required minLength={register ? 12 : 1} autoComplete={register ? 'new-password' : 'current-password'} /></label>
      {register && <p>Use at least 12 characters, within 72 UTF-8 bytes.</p>}
      <button disabled={busy}>{busy ? 'Please wait...' : register ? 'Register' : 'Sign in'}</button>
    </form>
    <button className="secondary" disabled={busy} onClick={() => { setRegister(value => !value); setMessage('') }}>{register ? 'Back to sign in' : 'Create account'}</button>
    {message && <p role="status">{message}</p>}
    <p>Self-service password recovery is disabled in this foundation release.</p>
  </main>
}
