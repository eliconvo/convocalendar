import {useState} from 'react'
import {db} from '../services/household'
import {refresh} from '../services/household'
import {exportCalendar} from '../utils/calendarFiles'
import type {FamilyPerson,FamilyEvent,EventCategory} from '../types/family'

export default function CalendarFiles({household,uid,events,members}:{household:string,uid:string,events:FamilyEvent[],members:FamilyPerson[]}){
 const [open,show]=useState(false),[file,pick]=useState<File>(),[rows,preview]=useState<FamilyEvent[]>([])
 const year=new Date().getFullYear()
 const [from,start]=useState(year+'-01-01'),[to,end]=useState((year+1)+'-12-31')
 const [selected,choose]=useState<Set<string>>(new Set())
 const [category,tag]=useState<EventCategory>('family'),[name,assign]=useState('')
 const [busy,wait]=useState(false),[status,tell]=useState('')
 const known=new Set(events.map(e=>e.googleEventId))
 const fresh=rows.filter(e=>!known.has(e.googleEventId))
 const batch=events.map(e=>(e as FamilyEvent & {importBatch?:string}).importBatch).filter(Boolean).sort().pop()
 function read(){
 if(!file||file.size>5000000){tell('Select a calendar under 5 MB.');return}
 wait(true);preview([]);tell('Reading file…')
 const worker=new Worker(new URL('../utils/import.worker.ts',import.meta.url),{type:'module'})
 const timer=setTimeout(()=>finish('Import timed out. Choose a smaller file.'),10000)
 function finish(message:string){worker.terminate();clearTimeout(timer);tell(message);wait(false)}
 worker.onerror=()=>finish('Cannot read this calendar.')
 worker.onmessage=({data})=>{
 if(data.error)return finish(data.error)
 preview(data.rows)
 choose(new Set(data.rows.map((r:FamilyEvent)=>r.googleEventId)))
 finish(data.rows.length?'Review before sharing.':'No events in this date range.')
 }
 file.arrayBuffer().then(b=>worker.postMessage({bytes:new Uint8Array(b),zip:/\.zip$/i.test(file.name),from,to})).catch(()=>finish('File unavailable.'))
 }
 async function save(undo=false){
 if(undo&&!confirm('Remove all events from the latest import, including edits?'))return
 wait(true)
 try{
 if(undo){
 await db.from('entries').delete().eq('household',household).eq('kind','event').eq('body->>importBatch',batch).throwOnError()
 tell('Latest batch removed.')
 }else{
 const importBatch=new Date().toISOString()
 const data=await Promise.all(fresh.filter(e=>selected.has(e.googleEventId)).map(async e=>{
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.googleEventId))
 const id='ics-'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
 return {id,kind:'event',household,body:{...e,id,authorId:uid,importBatch,category,memberNames:name?[name]:members.map(m=>m.name)}}
 }))
 await db.from('entries').insert(data).throwOnError()
 tell('Imported '+data.length+' events.');preview([])
 }
 refresh()
 }catch{tell('Could not save. Refresh and check for duplicates.')}finally{wait(false)}
 }
 function download(){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([exportCalendar(events)],{type:'text/calendar'}));a.download='ConvoCalendar.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 return <><button className="text-sm font-semibold border rounded-xl px-4 py-2" onClick={()=>show(true)}>Import / export</button>
 {open&&<div className="fixed inset-0 bg-slate-950/50 z-[100] grid place-items-center p-3">
 <section role="dialog" aria-label="Calendar files" className="bg-white text-slate-900 rounded-2xl w-full max-w-xl max-h-[90dvh] overflow-auto p-5 space-y-4 text-sm">
 <div className="flex justify-between"><strong>Import from Google Calendar</strong><button disabled={busy} onClick={()=>show(false)}>Close</button></div>
 <p>Export an ICS or ZIP on your computer. Preview locally, then share selected titles, locations and notes with your whole household. Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}. This is a one-time copy.</p>
 <fieldset disabled={busy} className="space-y-3">
 <input type="file" accept=".ics,.zip" onChange={e=>{pick(e.target.files?.[0]);preview([])}}/>
 <div className="flex gap-3 flex-wrap"><label>From <input type="date" value={from} onChange={e=>{start(e.target.value);preview([])}}/></label>
 <label>To <input type="date" value={to} onChange={e=>{end(e.target.value);preview([])}}/></label>
 <button disabled={!file} onClick={read} className="text-teal-800 font-semibold">Preview</button></div>
 <p role="status">{status} {rows.length>0&&rows.length-fresh.length+' duplicates skipped.'}</p>
 {fresh.length>0&&<>
 <select aria-label="Member" value={name} onChange={e=>assign(e.target.value)}><option value="">Everyone</option>{members.map(m=><option key={m.id}>{m.name}</option>)}</select>
 <select aria-label="Category" value={category} onChange={e=>tag(e.target.value as EventCategory)}>{['family','school','vacation','medical','bill','errand'].map(c=><option key={c}>{c}</option>)}</select>
 <button onClick={()=>choose(new Set(selected.size?[]:fresh.map(r=>r.googleEventId)))}>{selected.size?'Clear':'Select all'}</button>
 <div className="max-h-60 overflow-auto divide-y">{fresh.map(r=><label key={r.googleEventId} className="block py-2 break-words"><input type="checkbox" checked={selected.has(r.googleEventId)} onChange={e=>{const s=new Set(selected);if(e.target.checked)s.add(r.googleEventId);else s.delete(r.googleEventId);choose(s)}}/> {r.startIso.replace('T',' ')} · {r.title}<small className="block">{r.description}</small></label>)}</div>
 <button className="bg-teal-800 text-white p-3 rounded-xl" disabled={!fresh.some(r=>selected.has(r.googleEventId))} onClick={()=>save()}>Import selected events</button></>}
 <div className="flex justify-between border-t pt-3"><button onClick={download}>Export calendar (.ics)</button>{batch&&<button onClick={()=>save(true)}>Undo latest import</button>}</div>
 </fieldset></section></div>}</>
}