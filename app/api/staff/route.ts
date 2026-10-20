import type {NextRequest} from 'next/server';
import {authorizeAssets} from '@/lib/assets/access';
import {getAssetCareFleet} from '@/lib/integrations/assetcare/server';
import {groupedFleet} from '@/lib/fleet-map/group-store';
import {allRows,operationsDatabase} from '@/lib/fleet-operations/server';
import type {SavedAsset} from '@/lib/integrations/assetcare/yard-inbox';
import {staffDaily,type StaffEvent} from '@/lib/staff/daily';
import {ukMidnight} from '@/lib/plant-wallboard/model';
import {londonDate} from '@/lib/yard-report';
import {staffRow} from '@/lib/staff/model';
import {jcbJson,jcbError} from '@/lib/integrations/jcb/server';
import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';
import {JcbError} from '@/lib/integrations/jcb/client';
function usableMachine(value:unknown):value is LinkedJcbMachine{return !!value&&typeof value==='object'&&typeof (value as LinkedJcbMachine).pin==='string'&&typeof (value as LinkedJcbMachine).equipmentId==='string'&&(value as LinkedJcbMachine).pin.trim().length>0&&(value as LinkedJcbMachine).equipmentId.trim().length>0;}
export async function GET(request:NextRequest){try{
 await authorizeAssets(request,true);
 const history=await allRows<SavedAsset>(operationsDatabase(),'assetcare_assets','asset_id,machine,position_history','asset_id');
 let sourceMachines=history.map(row=>row.machine).filter(usableMachine),warning:string|null='Live tracking is temporarily unavailable. Showing the latest saved positions.';
 try{const fleet=await getAssetCareFleet();sourceMachines=fleet.machines.filter(usableMachine);warning=fleet.stale?'Tracking collection needs attention. Showing the latest available positions.':null;}catch{/* Saved tracker positions keep this page useful during a provider outage. */}
 const machines=await groupedFleet(sourceMachines),now=Date.now(),byId=new Map(history.map(h=>[h.asset_id,h.position_history??[]]));
 const people=machines.filter(m=>m.assetCategory==='People');
 let dailyEvents:StaffEvent[]=[],dailyAvailable=false;
 try{if(process.env.ASSETCARE_OWNER_ID){const r=await operationsDatabase().rpc('staff_daily_events',{p_ids:people.map(m=>m.pin),p_owner:process.env.ASSETCARE_OWNER_ID,p_start:new Date(ukMidnight(londonDate(now))).toISOString()});if(!r.error&&Array.isArray(r.data)&&r.data.length<=10000){dailyEvents=r.data;dailyAvailable=true;}}}catch{/* Keep positions visible when daily history is unavailable. */}
 return jcbJson({rows:machines.filter(m=>m.assetCategory==='People').map(m=>({...staffRow(m,byId.get(m.pin)??[],now),daily:staffDaily(dailyEvents.filter(e=>e.asset_id===m.pin),now,dailyAvailable)})).sort((a,b)=>a.label.localeCompare(b.label)),checkedAt:new Date(now).toISOString(),warning});
 }catch(e){if(!(e instanceof JcbError))console.error('Staff yard presence failed',e);return jcbError(e);}}
