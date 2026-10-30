import {createHash} from 'node:crypto';
import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';
export type AssetGroup={lookup_hash:string;cost_centre:string;category?:string};
export const normaliseLabel=(value:string)=>value.trim().replace(/\s+/g,' ').toUpperCase();
export const hasFiveDigitFleetNumber=(value:string)=>/^\d{5}(?:$|\s+[-–—]\s+)/.test(normaliseLabel(value));
function assetGroupKeyNames(label:string){
 const name=normaliseLabel(label),keys=[`label:${name}`];
 const fleet=/^(\d{4,6})(?:$|\s+[-–—]\s+|\s+\(HIDDEN\)$)/.exec(name)?.[1];
 const registration=/^([A-Z]{2}\d{2}\s?[A-Z]{3})(?:$|\s+[-–—]\s+)/.exec(name)?.[1];
 if(fleet)keys.push(`fleet:${fleet}`);if(registration)keys.push(`registration:${registration.replace(/\s/g,'')}`);
 return keys;
}
const hashKey=(key:string)=>createHash('sha256').update(key).digest('hex');
export const assetGroupKeys=(label:string)=>assetGroupKeyNames(label).map(hashKey);
export const assetGroupOverrideKeys=(label:string)=>assetGroupKeyNames(label).map(key=>hashKey(`override:${key}`));
export function applyAssetGroups(machines:LinkedJcbMachine[],groups:AssetGroup[]){
 const byKey=new Map(groups.map(g=>[g.lookup_hash,g]));
 return machines.map(m=>{
  const keys=[...assetGroupKeys(m.equipmentId),...(m.relay?assetGroupKeys(m.relay.machine_number):[])];
  const overrideKeys=[...assetGroupOverrideKeys(m.equipmentId),...(m.relay?assetGroupOverrideKeys(m.relay.machine_number):[])];
  const overrides=overrideKeys.flatMap(k=>byKey.has(k)?[byKey.get(k)!]:[]);
  const matches=overrides.length?overrides:keys.flatMap(k=>byKey.has(k)?[byKey.get(k)!]:[]);
  const unique=[...new Set(matches.map(g=>`${g.cost_centre}\0${g.category??''}`))];
  const g=unique.length===1?matches[0]:null;
  if(matches.length===0&&(hasFiveDigitFleetNumber(m.equipmentId)||!!m.relay&&hasFiveDigitFleetNumber(m.relay.machine_number)))return {...m,assetGroup:'Plant',assetCategory:'Plant'};
  return {...m,assetGroup:g?.cost_centre??(m.source==='assetcare'?'Unmatched':'Plant'),assetCategory:g?.category??(m.source!=='assetcare'?'Plant':'Unclassified')};
 });
}
