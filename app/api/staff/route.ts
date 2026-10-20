import type {NextRequest} from 'next/server';
import {authorizeAssets} from '@/lib/assets/access';
import {getAssetCareFleet} from '@/lib/integrations/assetcare/server';
import {groupedFleet} from '@/lib/fleet-map/group-store';
import {allRows,operationsDatabase} from '@/lib/fleet-operations/server';
import type {SavedAsset} from '@/lib/integrations/assetcare/yard-inbox';
import {staffRow} from '@/lib/staff/model';
import {jcbJson} from '@/lib/integrations/jcb/server';
import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';
import {JcbError} from '@/lib/integrations/jcb/client';
export function normaliseStaffMachine(value:unknown):LinkedJcbMachine|null{if(!value||typeof value!=='object')return null;const machine=value as LinkedJcbMachine;if(typeof machine.pin!=='string'||typeof machine.equipmentId!=='string'||!machine.pin.trim()||!machine.equipmentId.trim())return null;if(machine.relay&&typeof machine.relay.machine_number!=='string')return {...machine,relay:{...machine.relay,machine_number:machine.relay.machine_number==null?machine.equipmentId:String(machine.relay.machine_number)}};return machine;}
export function isStaffAssetGroup(value:string|null|undefined){const group=(value??'').trim().replace(/\s+/g,' ').toLowerCase();return group!==''&&!new Set(['non shared','plant','bulker trailers','stock']).has(group);}
export async function GET(request:NextRequest){try{
 await authorizeAssets(request,true,['admin','workshop','office','transport']);
 const history=await allRows<SavedAsset>(operationsDatabase(),'assetcare_assets','asset_id,machine,position_history','asset_id');
 let sourceMachines=history.map(row=>normaliseStaffMachine(row.machine)).filter((machine):machine is LinkedJcbMachine=>!!machine),warning:string|null='Live tracking is temporarily unavailable. Showing the latest saved positions.';
 try{const fleet=await getAssetCareFleet();sourceMachines=fleet.machines.map(normaliseStaffMachine).filter((machine):machine is LinkedJcbMachine=>!!machine);warning=fleet.stale?'Tracking collection needs attention. Showing the latest available positions.':null;}catch{/* Saved tracker positions keep this page useful during a provider outage. */}
 const machines=await groupedFleet(sourceMachines),now=Date.now(),byId=new Map(history.map(h=>[h.asset_id,h.position_history??[]]));
 return jcbJson({rows:machines.filter(m=>isStaffAssetGroup(m.assetGroup)).map(m=>staffRow(m,byId.get(m.pin)??[],now)).sort((a,b)=>a.label.localeCompare(b.label)),checkedAt:new Date(now).toISOString(),warning});
 }catch(e){if(!(e instanceof JcbError))console.error('Staff yard presence failed',e);return jcbJson({error:e instanceof JcbError?e.message:'Staff tracker positions are temporarily unavailable.'},e instanceof JcbError?e.status:503);}}
