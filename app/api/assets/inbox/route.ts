import type {NextRequest} from 'next/server';
import {authorizeAssets} from '@/lib/assets/access';
import {jcbJson,jcbError} from '@/lib/integrations/jcb/server';
import {JcbError} from '@/lib/integrations/jcb/client';
const kinds=['movement','yard_arrival','yard_departure','fault','not_checked_in','data_unavailable','sign_watch'];
type ItemRow={id:string;machine_id:string;provider:string;kind:string;title:string;detail:string;occurred_at:string;created_at:string;payload:Record<string,unknown>};
export async function GET(request:NextRequest){try{
 const auth=await authorizeAssets(request,true,['admin','transport','office','workshop']),kind=request.nextUrl.searchParams.get('kind'),fleet=request.nextUrl.searchParams.get('fleet')?.trim()??'',offset=Number(request.nextUrl.searchParams.get('offset')??0),before=request.nextUrl.searchParams.get('before')??new Date().toISOString();
 if(kind&&!kinds.includes(kind)||fleet.length>100||!Number.isInteger(offset)||offset<0||offset>10000||!Number.isFinite(Date.parse(before)))throw new JcbError('Invalid inbox filter.',400);
 if(request.nextUrl.searchParams.get('summary')==='true'){const count=await auth.supabase.rpc('asset_inbox_unread_count');if(count.error)throw new JcbError('Inbox count unavailable.',503);return jcbJson({unread:Number(count.data)});}
 if(fleet){
  const search=fleet.replace(/[,%()]/g,' ').trim(),pattern=`%${search.replaceAll('%','\\%').replaceAll('_','\\_')}%`;
  const machines=await auth.supabase.from('machines').select('id,machine_number,make,model').or(`machine_number.ilike.${pattern},make.ilike.${pattern},model.ilike.${pattern}`),matchingNotes:{event_id:string}[]=[];
  if(machines.error)throw new JcbError('Alert search unavailable.',503);for(let start=0;;start+=1000){const page=await auth.supabase.from('asset_event_notes').select('event_id').or(`note.ilike.${pattern},author_name.ilike.${pattern}`).range(start,start+999);if(page.error)throw new JcbError('Alert search unavailable.',503);matchingNotes.push(...page.data);if(page.data.length<1000)break;}const machineIds=(machines.data??[]).map(machine=>machine.id),noteEventIds=[...new Set(matchingNotes.map(note=>note.event_id))];
  const events:ItemRow[]=[];
  if(machineIds.length)for(let start=0;;start+=1000){const page=await auth.supabase.from('asset_events').select('id,machine_id,provider,kind,title,detail,occurred_at,created_at,payload').in('machine_id',machineIds).neq('kind','movement').neq('title','Fault check unavailable').order('created_at',{ascending:false}).range(start,start+999);if(page.error)throw new JcbError('Historical alerts unavailable.',503);events.push(...page.data as ItemRow[]);if(page.data.length<1000)break;}
  for(let start=0;start<noteEventIds.length;start+=200){const page=await auth.supabase.from('asset_events').select('id,machine_id,provider,kind,title,detail,occurred_at,created_at,payload').in('id',noteEventIds.slice(start,start+200)).neq('kind','movement').neq('title','Fault check unavailable').order('created_at',{ascending:false});if(page.error)throw new JcbError('Historical alerts unavailable.',503);events.push(...page.data as ItemRow[]);}
  const uniqueEvents=[...new Map(events.map(event=>[event.id,event])).values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)),resultMachineIds=[...new Set(uniqueEvents.map(event=>event.machine_id).filter(Boolean))],resultMachines=resultMachineIds.length?await auth.supabase.from('machines').select('id,machine_number,make,model').in('id',resultMachineIds):{data:[],error:null};
  if(resultMachines.error)throw new JcbError('Machine identities unavailable.',503);
  const eventIds=uniqueEvents.map(event=>event.id),statuses:{event_id:string;read_at:string;acknowledged_at:string|null}[]=[],notes:{id:string;event_id:string;note:string;author_name:string;created_at:string}[]=[];
  for(let start=0;start<eventIds.length;start+=200){const ids=eventIds.slice(start,start+200),[statusPage,notePage]=await Promise.all([auth.supabase.from('asset_event_status').select('event_id,read_at,acknowledged_at').in('event_id',ids),auth.supabase.from('asset_event_notes').select('id,event_id,note,author_name,created_at').in('event_id',ids).order('created_at',{ascending:true})]);if(statusPage.error||notePage.error)throw new JcbError('Historical alert details unavailable.',503);statuses.push(...statusPage.data);notes.push(...notePage.data);}
  const count=await auth.supabase.rpc('asset_inbox_unread_count');if(count.error)throw new JcbError('Inbox count unavailable.',503);
  return jcbJson({rows:uniqueEvents.map(event=>{const status=statuses.find(item=>item.event_id===event.id);return {...event,read_at:status?.read_at??null,acknowledged_at:status?.acknowledged_at??null,machine:resultMachines.data?.find(machine=>machine.id===event.machine_id),notes:notes.filter(note=>note.event_id===event.id)};}),next:null,before,enabled:process.env.ASSET_INBOX_ENABLED==='true',unread:Number(count.data)});
 }
 const categoryCount=kind?(async()=>{let total=0;for(let pageOffset=0;pageOffset<=10000;pageOffset+=50){const page=await auth.supabase.rpc('asset_inbox_page',{p_kind:kind,p_unread:true,p_before:before,p_offset:pageOffset});if(page.error)throw new JcbError('Inbox count unavailable.',503);total+=Math.min(page.data.length,50);if(page.data.length<=50)break;}return total;})():null;
 const [r,count]=await Promise.all([auth.supabase.rpc('asset_inbox_page',{p_kind:kind||null,p_unread:request.nextUrl.searchParams.get('unread')==='true',p_before:before,p_offset:offset}),categoryCount??auth.supabase.rpc('asset_inbox_unread_count')]);
 if(r.error||typeof count!=='number'&&count.error)throw new JcbError('Asset Alerts is not ready. Please retry after setup completes.',503);
 const rows=r.data.slice(0,50),ids=[...new Set(rows.map((r:{machine_id:string})=>r.machine_id).filter(Boolean))],eventIds=rows.map((r:{id:string})=>r.id);
 const [machines,notes]=await Promise.all([ids.length?auth.supabase.from('machines').select('id,machine_number,make,model').in('id',ids):Promise.resolve({data:[],error:null}),eventIds.length?auth.supabase.from('asset_event_notes').select('id,event_id,note,author_name,created_at').in('event_id',eventIds).order('created_at',{ascending:true}):Promise.resolve({data:[],error:null})]);
 if(machines.error)throw new JcbError('Machine identities unavailable.',503);if(notes.error)throw new JcbError('Alert notes unavailable.',503);
 return jcbJson({rows:rows.map((r:{id:string;machine_id:string})=>({...r,machine:machines.data?.find(m=>m.id===r.machine_id),notes:notes.data?.filter(n=>n.event_id===r.id)})),next:r.data.length>50?offset+50:null,before,enabled:process.env.ASSET_INBOX_ENABLED==='true',unread:typeof count==='number'?count:Number(count.data)});
 }catch(e){return jcbError(e);}}
export async function POST(request:NextRequest){try{
 const auth=await authorizeAssets(request,true,['admin','transport','office','workshop']),body=await request.json().catch(()=>null);
 if(body?.action==='acknowledge_all'){
  const kind=typeof body.kind==='string'&&body.kind?body.kind:null;
  if(kind&&!kinds.includes(kind))throw new JcbError('Invalid inbox filter.',400);
  if(kind){
   const before=new Date().toISOString(),ids:string[]=[];
   for(let offset=0;offset<=10000;offset+=50){const page=await auth.supabase.rpc('asset_inbox_page',{p_kind:kind,p_unread:true,p_before:before,p_offset:offset});if(page.error)throw new JcbError('Unable to load category alerts.',503);ids.push(...page.data.slice(0,50).map((event:{id:string})=>event.id));if(page.data.length<=50)break;}
   const now=new Date().toISOString();for(let start=0;start<ids.length;start+=500){const applied=await auth.supabase.from('asset_event_status').upsert(ids.slice(start,start+500).map(event_id=>({event_id,read_at:now,read_by:auth.user.id,acknowledged_at:now,acknowledged_by:auth.user.id})),{onConflict:'event_id'});if(applied.error)throw new JcbError('Unable to acknowledge category alerts.',503);}
   return jcbJson({ok:true,acknowledged:ids.length});
  }
  const acknowledged=await auth.supabase.rpc('asset_inbox_acknowledge_all');
  if(acknowledged.error)throw new JcbError('Unable to acknowledge all alerts.',503);
  return jcbJson({ok:true,acknowledged:Number(acknowledged.data)});
 }
 if(body?.action==='add_note'){
  const note=typeof body.note==='string'?body.note.trim():'';
  if(typeof body.id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.id)||!note||note.length>1000)throw new JcbError('Enter a note of up to 1,000 characters.',400);
  const [event,profile]=await Promise.all([auth.supabase.from('asset_events').select('id').eq('id',body.id).maybeSingle(),auth.supabase.from('profiles').select('full_name').eq('id',auth.user.id).maybeSingle()]);
  if(event.error||profile.error)throw new JcbError('Unable to verify this note.',503);if(!event.data)throw new JcbError('Event not found.',404);
  const added=await auth.supabase.from('asset_event_notes').insert({event_id:body.id,created_by:auth.user.id,author_name:profile.data?.full_name||'AssetCare+ user',note}).select('id,event_id,note,author_name,created_at').single();
  if(added.error)throw new JcbError('Unable to add note.',503);return jcbJson({note:added.data},201);
 }
 if(!body||typeof body.id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.id)||!['read','acknowledge'].includes(body.action))throw new JcbError('Invalid inbox action.',400);
 const event=await auth.supabase.from('asset_events').select('id').eq('id',body.id).maybeSingle();if(event.error)throw new JcbError('Inbox unavailable.',503);if(!event.data)throw new JcbError('Event not found.',404);
 const now=new Date().toISOString(),r=await auth.supabase.from('asset_event_status').upsert({event_id:body.id,read_at:now,read_by:auth.user.id,...(body.action==='acknowledge'?{acknowledged_at:now,acknowledged_by:auth.user.id}:{})},{onConflict:'event_id',ignoreDuplicates:body.action==='read'});
 if(r.error)throw new JcbError('Unable to update inbox.',503);return jcbJson({ok:true});
 }catch(e){return jcbError(e);}}
