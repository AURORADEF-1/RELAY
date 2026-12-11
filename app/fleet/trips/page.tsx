import {AuthGuard} from '@/components/auth-guard';
import {ConsoleShell} from '@/components/console/console-shell';
import {TripHistoryWorkspace} from '@/components/trip-history/workspace';

export default async function FleetTripsPage({searchParams}:{searchParams:Promise<{asset?:string;name?:string}>}){const params=await searchParams,asset=params.asset?.trim(),name=params.name?.trim();return <AuthGuard requiredRole="admin"><ConsoleShell title="TRIP HISTORY" eyebrow="ASSETCARE+ ASSETS"><TripHistoryWorkspace initialMachine={asset?{id:asset,name:name||asset,group:''}:undefined}/></ConsoleShell></AuthGuard>;}
