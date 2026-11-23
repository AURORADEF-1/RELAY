import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';

export function normaliseStaffMachine(value:unknown):LinkedJcbMachine|null{
 if(!value||typeof value!=='object')return null;
 const machine=value as LinkedJcbMachine;
 if(typeof machine.pin!=='string'||typeof machine.equipmentId!=='string'||!machine.pin.trim()||!machine.equipmentId.trim())return null;
 if(machine.relay&&typeof machine.relay.machine_number!=='string')return {...machine,relay:{...machine.relay,machine_number:machine.relay.machine_number==null?machine.equipmentId:String(machine.relay.machine_number)}};
 return machine;
}

export function isStaffAssetGroup(value:string|null|undefined){
 const group=(value??'').trim().replace(/\s+/g,' ').toLowerCase();
 return group!==''&&!new Set(['non shared','plant','bulker trailers','stock']).has(group);
}
