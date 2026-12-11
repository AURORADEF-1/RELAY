import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

describe('fleet map live refresh',()=>{
 const source=readFileSync(new URL('../components/telematics/fleet-workspace.tsx',import.meta.url),'utf8');

 it('refreshes positions in the background without polling a hidden tab',()=>{
  expect(source).toContain('const LIVE_FLEET_REFRESH_MS=30_000');
  expect(source).toContain("document.visibilityState==='visible'");
  expect(source).toContain("document.addEventListener('visibilitychange',resume)");
  expect(source).toContain("window.addEventListener('online',resume)");
  expect(source).toContain("setFleetRefresh(value=>value+1)");
 });

 it('keeps automatic fleet refresh separate from selected-machine detail refreshes',()=>{
  expect(source).toContain('[combined,provider,version,fleetRefresh,request]');
  expect(source).toContain('[machine,version,request,combined,fleet?.admin]');
 });
});
