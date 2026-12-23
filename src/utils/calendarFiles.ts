import ICAL from 'ical.js'
import {unzipSync,strFromU8} from 'fflate'
import type {FamilyEvent} from '../types/family'
const pad=(n:number)=>String(n).padStart(2,'0')
const local=(d:Date)=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())
function civil(t:ICAL.Time,component:ICAL.Component){
 const tz=component.getFirstProperty('dtstart')?.getParameter('tzid')
 if(!t.isDate&&t.zone.tzid==='floating'&&typeof tz==='string'){
 const target=Date.UTC(t.year,t.month-1,t.day,t.hour,t.minute,t.second)
 let epoch=target
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
 for(let i=0;i<3;i++){
 const p=Object.fromEntries(fmt.formatToParts(epoch).map(x=>[x.type,x.value]))
 epoch+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)
 }
 return local(new Date(epoch))
 }
 return local(t.toJSDate())
}
export function parseFiles(bytes:Uint8Array,zip:boolean,from:string,to:string){
 if(bytes.length>5000000||!from||!to||from>to)throw Error('Choose a valid date range and a file under 5 MB.')
 let size=0,steps=0
 const files=zip?Object.values(unzipSync(bytes,{filter:f=>{
 if(!/\.ics$/i.test(f.name))return false
 size+=f.originalSize
 if(size>8000000)throw Error('Archive too large. Import individual calendars.')
 return true
 }})):[bytes]
 if(!files.length)throw Error('No calendar files found.')
 const result=new Map<string,FamilyEvent>()
 for(const file of files){
 const root=new ICAL.Component(ICAL.parse(strFromU8(file).replace(/^\uFEFF/,'')))
 if(root.name!=='vcalendar')throw Error('Expected an iCalendar file.')
 const events=root.getAllSubcomponents('vevent')
 const exceptions=events.filter(x=>x.hasProperty('recurrence-id'))
 for(const c of events){
 if(c.hasProperty('recurrence-id')||c.getFirstPropertyValue('status')==='CANCELLED')continue
 const ev=new ICAL.Event(c,{exceptions:exceptions.filter(x=>x.getFirstPropertyValue('uid')===c.getFirstPropertyValue('uid'))})
 if(!ev.uid||!ev.startDate)throw Error('Event missing UID or date.')
 const it=ev.iterator()
 for(let d=it.next();d;d=it.next()){
 if(++steps>50000||result.size>=2000)throw Error('Too many occurrences. Export a smaller calendar.')
 if(d.year>+to.slice(0,4)+1)break
 const {startDate,endDate,item}=ev.getOccurrenceDetails(d)
 if(item.component.getFirstPropertyValue('status')==='CANCELLED')continue
 const startIso=civil(startDate,item.component)
 if(startIso.slice(0,10)<from||startIso.slice(0,10)>to)continue
 const end=endDate.clone()
 if(startDate.isDate&&end.compare(startDate)>0)end.adjust(-1,0,0,0)
 const endIso=startDate.isDate?end.toString().slice(0,10)+'T23:59':civil(end,item.component)
 const key=JSON.stringify([ev.uid,ev.isRecurring()?d.toString():''])
 result.set(key,{id:'',authorId:'',googleEventId:key,title:(item.summary||'Untitled event').slice(0,120),description:[item.location,item.description].filter(Boolean).join('\n').slice(0,600),startIso,endIso,allDay:startDate.isDate,category:'family',memberNames:[],status:'upcoming',reminderMinutes:0})
 if(!ev.isRecurring())break
 }
 }
 }
 return [...result.values()].sort((a,b)=>a.startIso.localeCompare(b.startIso))
}
export function exportCalendar(events:FamilyEvent[]){
 const root=new ICAL.Component('vcalendar')
 root.addPropertyWithValue('version','2.0')
 root.addPropertyWithValue('prodid','-//ConvoCalendar//Family//EN')
 for(const e of events){
 const item=new ICAL.Event()
 item.uid=e.id+'@convocalendar'
 item.summary=e.title;item.description=e.description
 const time=(s:string)=>e.allDay?ICAL.Time.fromDateString(s.slice(0,10)):ICAL.Time.fromDateTimeString(s.slice(0,16)+':00')
 item.startDate=time(e.startIso)
 const end=time(e.endIso||e.startIso)
 if(e.allDay)end.adjust(1,0,0,0)
 item.endDate=end
 item.component.addPropertyWithValue('dtstamp',ICAL.Time.fromJSDate(new Date(),true))
 root.addSubcomponent(item.component)
 }
 return root.toString()+'\r\n'
}
