import type {LinkedJcbMachine} from '@/lib/integrations/jcb/types';

const CURRENT_TRAVEL_MS=5*60_000;

export function movingHeading(machine:LinkedJcbMachine,now=Date.now()):number|null{
 const travel=machine.travel,speed=travel?.speedMph,heading=travel?.heading;
 if(typeof speed!=='number'||!Number.isFinite(speed)||speed<1||speed>150)return null;
 if(typeof heading!=='number'||!Number.isFinite(heading)||heading<0||heading>360)return null;
 // AssetCare+ can mark the GPS fix time unknown when `location.age` is
 // positive even though the telemetry record itself has a trustworthy date.
 // Use that report date for freshness rather than discarding live movement.
 const at=Date.parse(travel?.at??machine.lastReportedAt??'');
 const age=now-at;if(!Number.isFinite(age)||age<0||age>CURRENT_TRAVEL_MS)return null;
 return heading%360;
}
