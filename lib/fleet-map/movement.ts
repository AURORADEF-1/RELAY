import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';

const CURRENT_TRAVEL_MS=5*60_000;

export function movingHeading(machine:LinkedJcbMachine,now=Date.now()):number|null{
 const travel=machine.travel,speed=travel?.speedMph,heading=travel?.heading,at=Date.parse(travel?.at??'');
 if(typeof speed!=='number'||!Number.isFinite(speed)||speed<1||speed>150)return null;
 if(typeof heading!=='number'||!Number.isFinite(heading)||heading<0||heading>360)return null;
 const age=now-at;if(!Number.isFinite(age)||age<0||age>CURRENT_TRAVEL_MS)return null;
 return heading%360;
}
