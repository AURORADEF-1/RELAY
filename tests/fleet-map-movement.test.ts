import {describe,expect,it} from 'vitest';
import {movingHeading} from '@/lib/fleet-map/movement';
import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';

const now=Date.parse('2026-10-26T12:00:00Z');
const machine=(speedMph:number|null,heading:number|null,at=new Date(now).toISOString())=>({
 pin:'vehicle',equipmentId:'Test vehicle',source:'assetcare',travel:{speedMph,heading,road:null,at},
} as LinkedJcbMachine);

describe('live fleet map movement arrows',()=>{
 it('shows a heading only for a currently moving asset',()=>{
  expect(movingHeading(machine(22,91),now)).toBe(91);
  expect(movingHeading(machine(0,91),now)).toBeNull();
  expect(movingHeading(machine(.9,91),now)).toBeNull();
 });

 it('uses a round pin when direction or movement evidence is unavailable or stale',()=>{
  expect(movingHeading(machine(null,91),now)).toBeNull();
  expect(movingHeading(machine(22,null),now)).toBeNull();
  expect(movingHeading(machine(22,91,'2026-10-26T11:54:59Z'),now)).toBeNull();
 });

 it('normalises a valid full-circle heading',()=>{
  expect(movingHeading(machine(5,360),now)).toBe(0);
 });

 it('uses the telemetry report time when the provider omits the GPS fix time',()=>{
  const reported=machine(18,72);reported.travel!.at=null;reported.lastReportedAt=new Date(now).toISOString();
  expect(movingHeading(reported,now)).toBe(72);
  expect(movingHeading({...reported,lastReportedAt:'2026-10-26T11:54:59Z'},now)).toBeNull();
 });
});
