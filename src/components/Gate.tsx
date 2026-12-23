import {useEffect,useState,ReactNode} from 'react'
import {db,logout,User,workspace} from '../services/household'
import type {FamilyWorkspaceInfo} from '../types/family'

export default function Gate({children}:{children:(u:User,w:FamilyWorkspaceInfo)=>ReactNode}){
 const [user,setUser]=useState<User|null>(null)
 const [home,setHome]=useState<FamilyWorkspaceInfo|null>(null)
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [signup,setSignup]=useState(false)
 const [code,setCode]=useState('')
 const [recover,setRecover]=useState(false)
 useEffect(()=>{
 if(!db)return
 const {data}=db.auth.onAuthStateChange((event,session)=>{
 if(event==='PASSWORD_RECOVERY')setRecover(true)
 const u=session?.user
 if(!u){setUser(null);setHome(null);setLoading(false);setRecover(false);return}
 setUser(prev=>prev?.uid===u.id?prev:{uid:u.id,email:u.email,displayName:u.email.split('@')[0]})
 })
 return ()=>data.subscription.unsubscribe()
 },[])
 useEffect(()=>{
 if(!user)return
 let active=true
 setLoading(true)
 workspace().then(w=>{if(active){setHome(w);setLoading(false);setNotice('')}}).catch(()=>{if(active)setNotice('Could not load your household. Check the database setup and reload.')})
 return ()=>{active=false}
 },[user])
 async function run(action:()=>Promise<void>){
 setBusy(true);setNotice('')
 try{await action()}catch(e){setNotice(e instanceof Error?e.message:'Request failed. Try again.')}finally{setBusy(false)}
 }
 if(user&&home&&!recover)return children(user,home)
 const field='w-full border border-slate-300 p-3 rounded-xl'
 const primary='bg-teal-800 text-white font-semibold rounded-xl p-3 disabled:opacity-50'
 return <main className="min-h-screen grid place-items-center bg-teal-50 p-5 text-slate-900">
 <section className="bg-white p-8 rounded-3xl shadow-lg w-full max-w-md space-y-5">
 <h1 className="font-display text-3xl font-bold text-teal-900">ConvoCalendar</h1>
 {!db?<p>Setup required. Add the Supabase URL and publishable key to the preview environment and rebuild.</p>:
 recover?<form className="grid gap-3" onSubmit={e=>{e.preventDefault();const password=String(new FormData(e.currentTarget).get('password'));void run(async()=>{const {error}=await db.auth.updateUser({password});if(error)throw error;setRecover(false)})}}>
 <input className={field} type="password" name="password" placeholder="New password" minLength={12} required/><button className={primary}>Save new password</button></form>:
 loading?<p>Opening your household…</p>:user?<div className="grid gap-4">
 <p>Each account belongs to one household. Join with an invitation if someone has already created yours.</p>
 <input className={field} placeholder="Household invite code" value={code} onChange={e=>setCode(e.target.value)}/>
 <button disabled={busy} className={primary} onClick={()=>run(async()=>{
 await db.rpc('start_household',{code:code.trim()||null}).throwOnError();setHome(await workspace())
 })}>{code.trim()?'Join household':'Create my household'}</button>
 </div>:<form className="grid gap-4" onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 const email=String(data.get('email')).trim(),password=String(data.get('password'))
 const reset=(e.nativeEvent as SubmitEvent).submitter?.id==='reset'
 void run(async()=>{
 const result=reset?await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin}):signup?await db.auth.signUp({email,password,options:{emailRedirectTo:location.origin}}):await db.auth.signInWithPassword({email,password})
 if(result.error)throw result.error
 if(reset||signup)setNotice('Check your email for the next step.')
 })
 }}>
 <p>{signup?'Create an account to start or join a household.':'Sign in to your family workspace.'}</p>
 <input className={field} type="email" name="email" autoComplete="email" required placeholder="Email address"/>
 <input className={field} type="password" name="password" autoComplete={signup?'new-password':'current-password'} minLength={signup?12:1} required placeholder={signup?'Password (12+ characters)':'Password'}/>
 <button className={primary} disabled={busy}>{signup?'Create account':'Sign in'}</button>
 <button type="button" onClick={()=>{setSignup(!signup);setNotice('')}}>{signup?'Back to sign in':'Create an account'}</button>
 {!signup&&<button id="reset" formNoValidate disabled={busy}>Email a password reset link</button>}
 </form>}
 {notice&&<p role="status">{notice}</p>}
 {user&&<button onClick={()=>run(logout)}>Sign out</button>}
 </section></main>
}
