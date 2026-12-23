import {createClient} from '@supabase/supabase-js'
import type {FamilyEvent,FamilyPerson,FamilyMessage,FamilyBill,MedicalRecord,ScrapbookAlbum,ScrapbookItem} from '../types/family'
const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:key}=import.meta.env
export const db=url && key ? createClient(url,key,{auth:{storage:window.sessionStorage}}) : null
export type User={uid:string,email:string,displayName:string}
export async function logout(){const {error}=await db.auth.signOut({scope:'local'});if(error) throw error}
export async function uploadScrapbookMediaFile(h:string,album:string,id:string,file:File){
 const path=h+'/'+album+'/'+id
 const {error}=await db.storage.from('family-media').upload(path,file)
 if(error)throw error
 return path
}
export async function workspace(){
 const {data:m}=await db.from('memberships').select('household').maybeSingle().throwOnError()
 if(!m)return null
 const {data:o}=await db.from('households').select('id,invite,expires').eq('id',m.household).maybeSingle().throwOnError()
 return {familyId:m.household,familyName:'My household',isOwner:!!o,inviteCode:o && Date.parse(o.expires)>Date.now()?o.invite:''}
}
export async function regenerateFamilyInviteCode(){
 await db.rpc('new_invite').throwOnError()
 return workspace()
}
export const refresh=()=>window.dispatchEvent(new Event('family-refresh'))
function store<T extends {id:string}>(kind:string){
 const insert=async(h:string,uid:string,value:T)=>{
  await db.from('entries').insert({household:h,kind,id:value.id,body:{...value,authorId:uid}}).throwOnError()
  refresh()
 }
 const update=async(h:string,body:T)=>{
  await db.from('entries').update({body}).eq('household',h).eq('kind',kind).eq('id',body.id).select('id').single().throwOnError()
  refresh()
 }
 const patch=async(h:string,id:string,fields:Partial<T>)=>{
  const {data}=await db.from('entries').select('body').eq('household',h).eq('kind',kind).eq('id',id).single().throwOnError()
  await update(h,{...data.body,...fields})
 }
 const remove=async(h:string,id:string)=>{
  await db.from('entries').delete().eq('household',h).eq('kind',kind).eq('id',id).select('id').single().throwOnError()
  refresh()
 }
 return {insert,update,patch,remove}
}
export const {insert:saveFamilyEvent,update:updateFamilyEventDetails,patch:updateFamilyEventFields,remove:removeFamilyEvent}=store<FamilyEvent>('event')
export const {insert:saveFamilyProfile,update:updateFamilyProfile,remove:removeFamilyProfile}=store<FamilyPerson>('profile')
export const {insert:sendFamilyMessage}=store<FamilyMessage>('message')
export const {insert:saveScrapbookAlbum}=store<ScrapbookAlbum>('album')
export const addScrapbookMediaItem=(h:string,albumId:string,u:string,item:ScrapbookItem)=>store<ScrapbookItem & {albumId:string}>('item').insert(h,u,{...item,albumId})
const bills=store<FamilyBill>('bill')
export const {insert:saveFamilyBill,update:updateFamilyBillDetails,remove:removeFamilyBill}=bills
export const markFamilyBillPaid=(h:string,id:string)=>bills.patch(h,id,{status:'paid'})
const medical=store<MedicalRecord>('medical')
export const {insert:saveMedicalRecord,update:updateMedicalRecordDetails,remove:removeMedicalRecord}=medical
export const updateMedicalRecordStatus=(h:string,id:string,status:MedicalRecord['status'])=>medical.patch(h,id,{status})

export async function snapshot(h:string){
 const groups:Record<string,any[]>={event:[],profile:[],message:[],bill:[],medical:[],album:[],item:[]}
 for(let i=0;;i+=500){
  const {data}=await db.from('entries').select('kind,body').eq('household',h).order('created_at').order('kind').order('id').range(i,i+499).throwOnError()
  for(const row of data)groups[row.kind].push(row.body)
  if(data.length<500)break
 }
 const paths=groups.item.map(x=>x.url).filter(p=>typeof p==='string'&&p.startsWith(h+'/'))
 const links=new Map<string,string>()
 if(paths.length){
  const {data,error}=await db.storage.from('family-media').createSignedUrls(paths,600)
  if(error)throw error
  for(const link of data)if(link.signedUrl) links.set(link.path,link.signedUrl)
 }
 for(const a of groups.album)a.items=groups.item.filter(x=>x.albumId===a.id).map(x=>({...x,url:links.get(x.url)||''}))
 return groups
}
