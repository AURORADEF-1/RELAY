'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {date} from './workspace';
import {assetRequest} from './request';
import './workspace.css';
type AlertNote={id:string;event_id:string;note:string;author_name:string;created_at:string};
type Item={id:string;machine_id:string;kind:string;title:string;detail:string;occurred_at:string;read_at:string|null;acknowledged_at:string|null;machine?:{machine_number:string;make:string;model:string};notes?:AlertNote[]};
const kindLabels:Record<string,string>={sign_watch:'Sign Watch',movement:'Movement',yard_arrival:'Returned',yard_departure:'Departure',fault:'Fault',not_checked_in:'Tracking',data_unavailable:'Data'};
export function AssetInbox(){const router=useRouter(),[assetQuery,setAssetQuery]=useState(''),[kind,setKind]=useState(''),[sort,setSort]=useState('newest'),[unread,setUnread]=useState(true),[rows,setRows]=useState<Item[]>([]),[unreadTotal,setUnreadTotal]=useState<number|null>(null),[next,setNext]=useState<number|null>(null),[before,setBefore]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[version,setVersion]=useState(0),[enabled,setEnabled]=useState(true),[offset,setOffset]=useState(0),[saving,setSaving]=useState<string|null>(null),[noteFor,setNoteFor]=useState<string|null>(null),[noteText,setNoteText]=useState('');
 const displayedRows=useMemo(()=>[...rows].sort((a,b)=>sort==='oldest'?Date.parse(a.occurred_at)-Date.parse(b.occurred_at):sort==='category'?(kindLabels[a.kind]??a.kind).localeCompare(kindLabels[b.kind]??b.kind)||Date.parse(b.occurred_at)-Date.parse(a.occurred_at):sort==='asset'?(a.machine?.machine_number??'').localeCompare(b.machine?.machine_number??'',undefined,{numeric:true})||Date.parse(b.occurred_at)-Date.parse(a.occurred_at):Date.parse(b.occurred_at)-Date.parse(a.occurred_at)),[rows,sort]);
 useEffect(()=>{if(new URLSearchParams(window.location.search).get('kind')==='sign_watch')setKind('sign_watch');},[]);
 useEffect(()=>{const c=new AbortController();setBusy(true);setError('');if(offset===0)setRows([]);const params=new URLSearchParams({unread:String(unread),offset:String(offset)});if(kind)params.set('kind',kind);if(offset&&before)params.set('before',before);void assetRequest<{rows:Item[];next:number|null;before:string;enabled:boolean;unread:number}>(`/api/assets/inbox?${params}`,c.signal).then(d=>{if(c.signal.aborted)return;setRows(old=>offset?[...old,...d.rows]:d.rows);setUnreadTotal(d.unread);setNext(d.next);if(offset===0)setBefore(d.before);setEnabled(d.enabled);}).catch(e=>{if(!c.signal.aborted)setError(e.message);}).finally(()=>{if(!c.signal.aborted)setBusy(false);});return()=>c.abort();
 // The first page freezes the time boundary; subsequent pages retain it.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[kind,unread,version,offset]);
 async function act(id:string,action:string){setSaving(id);setError('');try{await assetRequest('/api/assets/inbox',undefined,{id,action});window.dispatchEvent(new Event('asset-inbox-changed'));setRows(old=>unread?old.filter(r=>r.id!==id):old.map(r=>r.id===id?{...r,read_at:new Date().toISOString(),acknowledged_at:action==='acknowledge'?new Date().toISOString():r.acknowledged_at}:r));if(unread){setOffset(0);setVersion(v=>v+1);}}catch(e){setError(e instanceof Error?e.message:'Unable to update item');}finally{setSaving(null);}}
 async function acknowledgeAll(){if(!window.confirm(`Acknowledge all ${unreadTotal??''} current asset alerts?`))return;setSaving('all');setError('');try{await assetRequest('/api/assets/inbox',undefined,{action:'acknowledge_all'});setUnreadTotal(0);if(unread)setRows([]);window.dispatchEvent(new Event('asset-inbox-changed'));setOffset(0);setVersion(v=>v+1);}catch(e){setError(e instanceof Error?e.message:'Unable to acknowledge all alerts');}finally{setSaving(null);}}
 async function addNote(id:string){const note=noteText.trim();if(!note)return;setSaving(`note:${id}`);setError('');try{const added=await assetRequest<{note:AlertNote}>('/api/assets/inbox',undefined,{id,action:'add_note',note});setRows(old=>old.map(row=>row.id===id?{...row,notes:[...(row.notes??[]),added.note]}:row));setNoteFor(null);setNoteText('');}catch(e){setError(e instanceof Error?e.message:'Unable to add note');}finally{setSaving(null);}}
 return <section className="asset-workspace asset-inbox-workspace">
  <header className="asset-inbox-hero">
   <div><p className="asset-eyebrow">AssetCare+ · Fleet Intelligence</p><h1>Asset Alerts</h1><p>One place for fleet movements, reported faults and tracking exceptions.</p></div>
   <form className="asset-inbox-search" role="search" onSubmit={e=>{e.preventDefault();const query=assetQuery.trim();if(query.length>=2)router.push(`/assets?q=${encodeURIComponent(query)}`);}}><label className="sr-only" htmlFor="alert-asset-search">Search assets</label><input id="alert-asset-search" type="search" value={assetQuery} onChange={e=>setAssetQuery(e.target.value)} placeholder="Search assets…" maxLength={100}/><button disabled={assetQuery.trim().length<2}>Search</button></form>
  </header>
  <div className="asset-inbox-toolbar">
   <div className="asset-inbox-count"><strong>{unreadTotal??'—'}</strong><span>total unread</span></div>
   <div className="asset-filters">
    <label><span>Update Type</span><select value={kind} onChange={e=>{setKind(e.target.value);setOffset(0);}}><option value="">All updates</option><option value="sign_watch">Sign Watch</option><option value="movement">Movements</option><option value="yard_arrival">Returned to Yard</option><option value="yard_departure">Yard departures</option><option value="fault">Fault codes</option><option value="not_checked_in">Not checked in</option><option value="data_unavailable">Data unavailable</option></select></label>
    <label><span>Sort By</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="category">Update category</option><option value="asset">Asset A–Z</option></select></label>
    <label className="asset-inbox-check"><input type="checkbox" checked={unread} onChange={e=>{setUnread(e.target.checked);setOffset(0);}}/><span>Unread Only</span></label>
    <button disabled={busy} onClick={()=>{setOffset(0);setVersion(v=>v+1);}}>{busy?'Refreshing…':'Refresh'}</button>
    <button className="asset-acknowledge-all" disabled={busy||saving==='all'||unreadTotal===0} onClick={()=>void acknowledgeAll()}>{saving==='all'?'Acknowledging…':'Acknowledge All'}</button>
   </div>
  </div>
  {!enabled&&<p role="status" className="asset-inbox-notice">Automatic inbox collection is awaiting activation.</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="asset-inbox-guidance"><strong>How This Works</strong><span>Each machine and fault code shows its latest report. Read and acknowledged states are personal to you; acknowledging a fault does not mark it repaired.</span></div>
  <p role="status" className="asset-inbox-status">{busy?'Loading AssetCare+ fleet updates…':`${rows.length} ${rows.length===1?'item':'items'} shown`}</p>
  {!busy&&!error&&!rows.length&&<article className="asset-card asset-inbox-empty"><h2>No {unread?'unread ':''}updates</h2><p>New events will appear after scheduled fleet collection.</p></article>}
  <div className="asset-inbox-feed">{displayedRows.map(r=><article className={`asset-inbox-item asset-inbox-${r.kind} ${r.read_at?'':'asset-unread'}`} key={r.id}>
   <div className="asset-inbox-card-head"><span className="asset-inbox-kind">{kindLabels[r.kind]??'Update'}</span>{!r.read_at&&<span className="asset-inbox-new">New</span>}<time>{date(r.occurred_at)}</time></div>
   <div className="asset-inbox-card-body"><div><h2>{r.kind==='sign_watch'?'Test':r.machine?.machine_number||'Machine'} <span>·</span> {r.kind==='yard_arrival'?'Returned to Yard':r.title}</h2><p>{r.detail}</p><small>{[r.machine?.make,r.machine?.model].filter(Boolean).join(' ')||'Asset details unavailable'}</small>{r.acknowledged_at&&<small className="asset-inbox-ack">Acknowledged {date(r.acknowledged_at)}</small>}</div>
    <div className="asset-actions"><Link className="asset-action-primary" href={r.kind==='sign_watch'?'/fleet/map#signwatch:sign-watch-test':`/assets/${r.machine_id}`} target={r.kind==='sign_watch'?undefined:'_blank'} rel={r.kind==='sign_watch'?undefined:'noopener noreferrer'}>{r.kind==='sign_watch'?'View On Map':'View Asset'}</Link>{r.kind!=='sign_watch'&&<Link href={`/submit?machineReference=${encodeURIComponent(r.machine?.machine_number??'')}&asset=${encodeURIComponent(r.machine_id)}`}>Raise Parts Request</Link>}<button onClick={()=>{setNoteFor(noteFor===r.id?null:r.id);setNoteText('');}}>Add Note</button>{!r.read_at&&<button disabled={saving===r.id} onClick={()=>void act(r.id,'read')}>Mark Read</button>}{!r.acknowledged_at&&<button disabled={saving===r.id} onClick={()=>void act(r.id,'acknowledge')}>Acknowledge</button>}</div>
   </div>
   {((r.notes?.length??0)>0||noteFor===r.id)&&<div className="asset-alert-notes">{r.notes?.map(n=><div className="asset-alert-note" key={n.id}><p>{n.note}</p><small>{n.author_name} · {date(n.created_at)}</small></div>)}{noteFor===r.id&&<form onSubmit={e=>{e.preventDefault();void addNote(r.id);}}><label htmlFor={`alert-note-${r.id}`}>Add Note</label><textarea id={`alert-note-${r.id}`} value={noteText} onChange={e=>setNoteText(e.target.value)} maxLength={1000} rows={3} placeholder="Add an operational note…" autoFocus/><div><span>{noteText.length}/1000</span><button type="button" onClick={()=>{setNoteFor(null);setNoteText('');}}>Cancel</button><button disabled={!noteText.trim()||saving===`note:${r.id}`}>{saving===`note:${r.id}`?'Saving…':'Save Note'}</button></div></form>}</div>}
  </article>)}</div>
  {next!==null&&<button className="asset-inbox-more" disabled={busy} onClick={()=>setOffset(next)}>Load More Updates</button>}
 </section>;
}
