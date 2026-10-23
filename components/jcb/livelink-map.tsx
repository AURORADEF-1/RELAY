"use client";
import {currentTransit} from '@/lib/assets/transit';
import {useEffect,useRef,useState,useMemo} from 'react';
import type {ReactNode} from 'react';
import L from 'leaflet';
import {locationViews} from '@/lib/fleet-map/location-views';
import {costCentreColour} from '@/lib/fleet-map/cost-centre-colours';
import {LocationViews} from '@/components/telematics/location-views';
import yard from '@/lib/fleet-operations/yard.json';
import 'leaflet/dist/leaflet.css';
import {machineKey,machineBrand,partsRequestUrl,positionAge,type LinkedJcbMachine} from '@/lib/integrations/jcb/types';
const noFlags:string[]=[];
const noExpected:{latitude:number;longitude:number;label:string}[]=[];
export default function LiveLinkMap({machines,selectedPin,onSelect,onFullScreen,onClusterChange,onFleetView,onYardView,toolbarActions,showYard=true,focusYard=false,yardFiltered=false,labels=false,cluster=false,base='map',sidePanel=false,flaggedKeys=noFlags,expectedPositions:suppliedExpectedPositions=noExpected}:{machines:LinkedJcbMachine[];selectedPin:string|null;onSelect:(pin:string)=>void;onFullScreen?:()=>void;onClusterChange?:(cluster:boolean)=>void;onFleetView?:()=>void;onYardView?:()=>void;toolbarActions?:ReactNode;showYard?:boolean;focusYard?:boolean;yardFiltered?:boolean;labels?:boolean;cluster?:boolean;base?:'map'|'satellite';sidePanel?:boolean;flaggedKeys?:string[];expectedPositions?:{latitude:number;longitude:number;label:string}[]}){
 const container=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),fitted=useRef(false),lastSelection=useRef<string|null>(null),select=useRef(onSelect);
 const [tileError,setTileError]=useState(false),[expanded,setExpanded]=useState(false),[viewMode,setViewMode]=useState<'fleet'|'yard'|'selected'>('fleet');
 const flagged=useMemo(()=>new Set(flaggedKeys),[flaggedKeys]),expectedPositions=useMemo(()=>suppliedExpectedPositions.length?suppliedExpectedPositions:machines.length===1&&machines[0].roamHire?.expectedPosition?[{...machines[0].roamHire.expectedPosition,label:machines[0].roamHire.site||`Hire ${machines[0].roamHire.reference}`}]:[],[suppliedExpectedPositions,machines]);
 const selected=machines.find(m=>machineKey(m)===selectedPin);
 useEffect(()=>{select.current=onSelect;},[onSelect]);
 useEffect(()=>{if(!container.current)return;const instance=L.map(container.current,{scrollWheelZoom:true}).setView([52.5,.9],8);map.current=instance;fitted.current=false;const observer=new ResizeObserver(()=>instance.invalidateSize());observer.observe(container.current);return()=>{observer.disconnect();instance.remove();map.current=null;};},[]);
 useEffect(()=>{
  const instance=map.current;if(!instance)return;const key=process.env.NEXT_PUBLIC_MAPTILER_KEY;
  const satellite=base==='satellite'&&!!key;
  const layer=L.tileLayer(satellite?`https://api.maptiler.com/maps/satellite-v4/{z}/{x}/{y}.jpg?key=${encodeURIComponent(key!)}`:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:satellite?'<a href="https://www.maptiler.com/copyright/">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright">&copy; OpenStreetMap contributors</a>':'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(instance);
  layer.on('tileerror',()=>setTileError(true));layer.on('load',()=>setTileError(false));return()=>{layer.remove();};
 },[base]);
 useEffect(()=>{const instance=map.current;if(!instance||!showYard)return;const polygon=L.polygon(yard.geometry.coordinates[0].map(([lon,lat])=>[lat,lon] as [number,number]),{color:'#19846d',weight:2,fillOpacity:.12}).addTo(instance).bindTooltip('MLP Yard · Show assets inside',{sticky:true});polygon.on('click',()=>{setViewMode('yard');onYardView?.();});return()=>{polygon.remove();};},[showYard,onYardView]);
 function fit(){const instance=map.current;if(!instance)return;setViewMode('fleet');onFleetView?.();const bounds=L.latLngBounds([]);if(focusYard)yard.geometry.coordinates[0].forEach(([lon,lat])=>bounds.extend([lat,lon]));else {machines.forEach(m=>{if(m.position)bounds.extend([m.position.latitude,m.position.longitude]);});expectedPositions.forEach(p=>bounds.extend([p.latitude,p.longitude]));}if(bounds.isValid())instance.fitBounds(bounds,{padding:[40,40],maxZoom:focusYard?17:14});}
 useEffect(()=>{
  const instance=map.current;if(!instance)return;
  const valid=machines.filter(m=>m.position&&Number.isFinite(m.position.latitude)&&Math.abs(m.position.latitude)<=90&&Number.isFinite(m.position.longitude)&&Math.abs(m.position.longitude)<=180);
  if(!fitted.current&&(valid.length||expectedPositions.length)){const bounds=L.latLngBounds([]);if(focusYard)yard.geometry.coordinates[0].forEach(([lon,lat])=>bounds.extend([lat,lon]));else {valid.forEach(m=>bounds.extend([m.position!.latitude,m.position!.longitude]));expectedPositions.forEach(p=>bounds.extend([p.latitude,p.longitude]));}instance.fitBounds(bounds,{padding:[40,40],maxZoom:focusYard?17:14});fitted.current=true;}
  const group=L.layerGroup().addTo(instance);
  // Open once for an explicit selection, never again during pan/zoom redraws.
  let openSelection=lastSelection.current!==selectedPin;
  function draw(){
   group.clearLayers();const bins=new Map<string,LinkedJcbMachine[]>(),zoom=instance!.getZoom();
   for(const m of valid){const p=m.position!,ll=L.latLng(p.latitude,p.longitude);if(!instance!.getBounds().pad(.2).contains(ll))continue;const px=instance!.project(ll,zoom);const key=cluster&&!flagged.has(machineKey(m))&&machineKey(m)!==selectedPin?`${Math.floor(px.x/54)}:${Math.floor(px.y/54)}`:machineKey(m);const bin=bins.get(key);if(bin)bin.push(m);else bins.set(key,[m]);}
   for(const members of bins.values()){
    if(members.length>1){const bounds=L.latLngBounds(members.map(m=>[m.position!.latitude,m.position!.longitude] as [number,number]));const memberColours=[...new Set(members.map(m=>costCentreColour(m.assetGroup)))],clusterColour=memberColours.length===1?memberColours[0]:`conic-gradient(${memberColours.map((colour,index)=>`${colour} ${index/memberColours.length*100}% ${(index+1)/memberColours.length*100}%`).join(',')})`;const marker=L.marker(bounds.getCenter(),{icon:L.divIcon({className:'fleet-map-cluster',html:`<span style="background:${clusterColour}">${members.length}</span>`,iconSize:[44,44]}),title:`${members.length} assets — select to expand`}).addTo(group);
     const content=document.createElement('div');content.className='fleet-cluster-list';for(const m of members){const b=document.createElement('button');b.textContent=m.relay?.machine_number||m.equipmentId;b.onclick=()=>select.current(machineKey(m));content.append(b);}marker.bindPopup(content);marker.on('click',()=>{if(zoom<18)instance!.fitBounds(bounds,{maxZoom:zoom+2,padding:[40,40]});});continue;
    }
    const m=members[0],p=m.position!,name=m.relay?.machine_number||m.equipmentId||m.pin,age=p.at?Date.now()-Date.parse(p.at):NaN,old=!Number.isFinite(age)||age<0||age>86400000,transit=!!currentTransit(m),heading=typeof m.travel?.heading==='number'&&Number.isFinite(m.travel.heading)?((m.travel.heading%360)+360)%360:null,colour=costCentreColour(m.assetGroup);
    const isFlagged=flagged.has(machineKey(m));
    const markerShape=heading===null?`<span class="jcb-map-dot" style="background:${colour}"></span>`:`<span class="jcb-map-direction" style="--fleet-heading:${heading.toFixed(1)}deg;--fleet-colour:${colour}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 20 21 12 17 4 21Z"/></svg></span>`;
    const icon=L.divIcon({className:`jcb-map-marker${heading===null?'':' has-heading'}${isFlagged?' fleet-is-flagged':''}`,html:`${markerShape}${isFlagged?'<span class="fleet-map-flag" aria-hidden="true">⚑</span>':''}`,iconSize:[36,36],iconAnchor:[18,18]});
    const marker=L.marker([p.latitude,p.longitude],{icon,zIndexOffset:isFlagged?1000:0,title:`${name}${isFlagged?' · Flagged':''}${transit?' · In transit':''}${heading===null?'':` · Heading ${Math.round(heading)}°`} · ${old?'Not checked in':positionAge(p.at)}`}).addTo(group);
    const popup=document.createElement('div');popup.className=`fleet-compact-popup${m.roamHire?' fleet-roam-popup':''}`;
    if(m.roamHire){const kicker=document.createElement('span');kicker.className='fleet-roam-popup-kicker';kicker.textContent='AssetCare+ · ROAM Hire';popup.append(kicker);}
    const title=document.createElement('strong');title.textContent=`${isFlagged?'⚑ Flagged · ':''}${name} · ${machineBrand(m)} ${m.model}${transit?' · In transit':''}`;popup.append(title);
    if(m.roamHire){
     const facts=document.createElement('dl');facts.className='fleet-roam-popup-facts';
     const addFact=(label:string,value:string,emphasis=false)=>{const row=document.createElement('div'),term=document.createElement('dt'),detail=document.createElement('dd');term.textContent=label;detail.textContent=value||'Not supplied';if(emphasis)detail.className='fleet-roam-status';row.append(term,detail);facts.append(row);};
     const dropOffTime=m.roamHire.dropOffAt&&Number.isFinite(Date.parse(m.roamHire.dropOffAt))?new Date(m.roamHire.dropOffAt).toLocaleString('en-GB',{timeZone:'Europe/London'}):'Not supplied';
     addFact('Customer',m.roamHire.customer);addFact('Hire status',m.roamHire.status==='on_site'?'On hire':m.roamHire.status==='scheduled'?'Scheduled':'Collected',true);addFact('Driver',m.roamHire.driver);addFact('Site',m.roamHire.site);addFact('Drop-off',dropOffTime);addFact('Drop-off hours',m.roamHire.dropOffHours===null?'Not supplied':`${m.roamHire.dropOffHours.toLocaleString('en-GB')} h`);popup.append(facts);
     const locationNote=document.createElement('p');locationNote.className='fleet-roam-location-note';locationNote.textContent=`Recorded ${m.roamHire.locationType==='delivery'?'delivery':'site'} location · not live GPS · Hire ${m.roamHire.reference}`;popup.append(locationNote);
    }else{
     const time=document.createElement('p');time.textContent=`${old?'Not checked in — last known position. ':''}Last position: ${p.at?new Date(p.at).toLocaleString():'time unavailable'}`;popup.append(time);
    }
    const button=document.createElement('button');button.type='button';button.textContent='View machine';button.className='jcb-popup-button';button.onclick=()=>select.current(machineKey(m));const actions=document.createElement('div');actions.className='fleet-popup-actions';popup.append(actions);actions.append(button);
    if(m.roamHire){const a=document.createElement('a');a.href=`https://www.google.com/maps/dir/?${new URLSearchParams({api:'1',destination:`${p.latitude},${p.longitude}`})}`;a.textContent='Directions ↗';a.target='_blank';a.rel='noopener noreferrer';a.className='jcb-popup-button';actions.append(a);}
    else for(const view of locationViews(p)){const a=document.createElement('a');a.href=view.href;a.textContent=`${view.label} ↗`;a.target='_blank';a.rel='noopener noreferrer';a.className='jcb-popup-button';actions.append(a);}
    const href=partsRequestUrl(m);if(href){const a=document.createElement('a');a.href=href;a.textContent='Parts request';a.className='jcb-popup-button';actions.append(a);}
    if(m.roamHire&&m.roamHire.photoCount>0){const a=document.createElement('a');a.href=`/fleet/hires/${encodeURIComponent(m.roamHire.id)}#photos`;a.textContent=`View photos (${m.roamHire.photoCount})`;a.className='jcb-popup-button';actions.append(a);}
    const showCompactPopup=!sidePanel||!!m.roamHire;
    if(showCompactPopup)marker.bindPopup(popup,{autoPan:false,maxWidth:340,minWidth:260,className:m.roamHire?'fleet-roam-leaflet-popup':''});marker.on('click',()=>select.current(machineKey(m)));
    if(labels){const label=document.createElement('span');label.textContent=name;marker.bindTooltip(label,{permanent:true,direction:'top'});}
    if(showCompactPopup&&openSelection&&machineKey(m)===selectedPin){openSelection=false;marker.openPopup();}
   }
  }
  draw();instance.on('moveend zoomend',draw);return()=>{instance.off('moveend zoomend',draw);group.remove();};
 },[machines,selectedPin,labels,cluster,showYard,focusYard,sidePanel,flagged,expectedPositions]);
 useEffect(()=>{const instance=map.current;if(!instance||!expectedPositions.length)return;const group=L.layerGroup().addTo(instance);for(const position of expectedPositions){const icon=L.divIcon({className:'asset-expected-map-marker',html:'<span></span>',iconSize:[34,42],iconAnchor:[17,42]});const marker=L.marker([position.latitude,position.longitude],{icon,title:`Expected location · ${position.label}`,zIndexOffset:700}).addTo(group);const popup=document.createElement('div');popup.className='fleet-compact-popup';const title=document.createElement('strong');title.textContent='Expected Location';const detail=document.createElement('p');detail.textContent=position.label;popup.append(title,detail);marker.bindPopup(popup,{maxWidth:280,minWidth:200});}return()=>{group.remove();};},[expectedPositions]);
 useEffect(()=>{if(lastSelection.current===selectedPin)return;lastSelection.current=selectedPin;const m=machines.find(m=>machineKey(m)===selectedPin);if(!m?.position)return;const timer=window.setTimeout(()=>{setViewMode('selected');map.current?.setView([m.position!.latitude,m.position!.longitude],17);},0);return()=>window.clearTimeout(timer);},[selectedPin,machines]); // preserve the user's map position on refresh
 return <><div className="jcb-actions fleet-map-view-actions" aria-label="Map views"><button className="jcb-button" aria-pressed={viewMode==='fleet'&&!yardFiltered} onClick={fit}>Fleet Overview</button><button className="jcb-button" aria-pressed={yardFiltered||viewMode==='yard'} onClick={()=>{setViewMode('yard');onYardView?.();map.current?.fitBounds(L.latLngBounds(yard.geometry.coordinates[0].map(([lon,lat])=>[lat,lon] as [number,number])),{padding:[30,30],maxZoom:17});}}>MLP Yard</button><button className="jcb-button" aria-pressed={viewMode==='selected'} disabled={!selected?.position} onClick={()=>{if(selected?.position){setViewMode('selected');map.current?.setView([selected.position.latitude,selected.position.longitude],17);}}}>Selected Machine</button>{onClusterChange&&<button className="jcb-button fleet-map-cluster-toggle" aria-pressed={cluster} onClick={()=>onClusterChange(!cluster)}>Group Nearby Assets</button>}{(toolbarActions||onFullScreen)&&<div className="fleet-map-end-actions">{toolbarActions}{onFullScreen&&<button className="jcb-button fleet-map-expand" onClick={onFullScreen}>Full Screen</button>}</div>}{!sidePanel&&<button className="jcb-button" aria-pressed={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Standard Map':'Large Map'}</button>}</div>{!sidePanel&&selected?.position&&<LocationViews position={selected.position}/>}{tileError&&<p role="status">Map imagery could not load. Asset readings remain available in the list.</p>}<div ref={container} className={`jcb-map${expanded&&!sidePanel?' jcb-map-expanded':''}`} aria-label="Fleet map. Select a pin or group to view assets."/></>;
}
