import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import { Bell, CalendarDays, Check, ChevronRight, Clock3, Plus, Search, Settings2, Trash2, X, Pencil, Sparkles } from 'lucide-react';

type Category = 'Personal' | 'Academic' | 'Family' | 'Work' | 'Other';
type Reminder = { id: string; title: string; date: string; time: string; category: Category; note: string; yearly: boolean; alarm: boolean };
const KEY = 'datewise-reminders-v1';
const ALARM_CHANNEL = 'alarm-v1';
const ALARM_SOUND = 'alarm_tone';
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const dateAtYear = (date: string, year: number) => { const [,m,d] = date.split('-').map(Number); const max = new Date(year,m,0).getDate(); return new Date(year,m-1,Math.min(d,max)); };
function nextDate(item: Reminder) { const [y,m,d] = item.date.split('-').map(Number); const now = new Date(); if (!item.yearly) return new Date(y,m-1,d); let next = dateAtYear(item.date, now.getFullYear()); if (next < new Date(now.getFullYear(),now.getMonth(),now.getDate())) next = dateAtYear(item.date, now.getFullYear()+1); return next; }
function daysUntil(date: Date) { const a = new Date(); a.setHours(0,0,0,0); const b = new Date(date); b.setHours(0,0,0,0); return Math.round((b.getTime()-a.getTime())/86400000); }
function formatDate(date: Date) { return date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); }
function stableId(id: string) { let n=0; for (let i=0;i<id.length;i++) n=(n*31+id.charCodeAt(i))|0; return Math.abs(n % 2000000000)+1; }

export default function App() {
  const [items,setItems] = useState<Reminder[]>(() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } });
  const [showForm,setShowForm] = useState(false);
  const [editing,setEditing] = useState<Reminder|null>(null);
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('All');
  const [toast,setToast] = useState('');
  const [alarmPermission,setAlarmPermission] = useState('');
  const [form,setForm] = useState<Reminder>({id:'',title:'',date:todayISO(),time:'09:00',category:'Personal',note:'',yearly:false,alarm:true});

  useEffect(() => { try { localStorage.setItem(KEY,JSON.stringify(items)); } catch (e) { console.warn('Could not save reminders',e); } refreshNotifications(); },[items]);
  const sorted = useMemo(() => items.map(item=>({item,next:nextDate(item)})).filter(x=>x.item.title.toLowerCase().includes(query.toLowerCase()) && (filter==='All'||x.item.category===filter)).sort((a,b)=>a.next.getTime()-b.next.getTime()),[items,query,filter]);
  const upcoming = sorted.filter(x=>daysUntil(x.next)>=0);
  const todayCount = items.filter(x=>daysUntil(nextDate(x))===0).length;

  async function ensureAlarmChannel() {
    if (Capacitor.getPlatform() !== 'android') return;
    await LocalNotifications.createChannel({
      id: ALARM_CHANNEL,
      name: 'Date alarms',
      description: 'Alarm notifications for important dates',
      importance: 5,
      visibility: 1,
      sound: ALARM_SOUND,
      vibration: true,
    });
  }

  async function refreshNotifications() {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const p = await LocalNotifications.checkPermissions();
      if (p.display !== 'granted') { const asked = await LocalNotifications.requestPermissions(); if (asked.display !== 'granted') { setAlarmPermission('Notifications are disabled. Enable them in Android settings to receive reminders.'); return; } }
      const exact = await LocalNotifications.checkExactNotificationSetting();
      if (exact.exact_alarm !== 'granted') setAlarmPermission('For the most accurate alarm time, allow “Alarms & reminders” in Android settings.');
      await ensureAlarmChannel();
      const pending = (await LocalNotifications.getPending()).notifications;
      if (pending.length) await LocalNotifications.cancel({notifications: pending});
      const notifications:any[]=[];
      for (const item of items) {
        if (!item.alarm) continue;
        const [hour,minute]=item.time.split(':').map(Number);
        const id=stableId(item.id);
        if (item.yearly) {
          notifications.push({id,channelId:ALARM_CHANNEL,title:item.title,body:item.note||`${item.title} is today.`,sound:ALARM_SOUND,schedule:{on:{month:Number(item.date.slice(5,7)),day:Number(item.date.slice(8,10)),hour,minute},allowWhileIdle:true},extra:{reminderId:item.id}});
        } else {
          const at=new Date(`${item.date}T${item.time}:00`);
          if (at.getTime()>Date.now()) notifications.push({id,channelId:ALARM_CHANNEL,title:item.title,body:item.note||'Your important date is here.',sound:ALARM_SOUND,schedule:{at,allowWhileIdle:true},extra:{reminderId:item.id}});
        }
      }
      if (notifications.length) await LocalNotifications.schedule({notifications});
    } catch(e) { console.warn('Notification setup failed',e); }
  }
  function openNew() { setEditing(null); setForm({id:'',title:'',date:todayISO(),time:'09:00',category:'Personal',note:'',yearly:false,alarm:true}); setShowForm(true); }
  function openEdit(item:Reminder) { setEditing(item); setForm({...item}); setShowForm(true); }
  async function save(e:FormEvent) { e.preventDefault(); if (!form.title.trim()) return; const saved={...form,title:form.title.trim(),id:editing?.id||crypto.randomUUID()}; setItems(old=>editing?old.map(x=>x.id===saved.id?saved:x):[...old,saved]); setShowForm(false); setToast(editing?'Reminder updated':'Date added'); setTimeout(()=>setToast(''),2500); }
  async function remove(item:Reminder) { setItems(old=>old.filter(x=>x.id!==item.id)); setToast('Reminder deleted'); setTimeout(()=>setToast(''),2500); }
  async function testAlarm() { if (!Capacitor.isNativePlatform()) { setToast('Install the Android app to test alarms'); setTimeout(()=>setToast(''),2500); return; } try { await LocalNotifications.requestPermissions(); await ensureAlarmChannel(); await LocalNotifications.schedule({notifications:[{id:987654,channelId:ALARM_CHANNEL,title:'DateWise test alarm',body:'Your reminders are ready to go.',sound:ALARM_SOUND,schedule:{at:new Date(Date.now()+7000),allowWhileIdle:true}}]}); setToast('Test alarm set for 7 seconds from now'); } catch { setToast('Please enable notification permissions'); } setTimeout(()=>setToast(''),3000); }

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-icon"><CalendarDays size={21}/></div><div><div className="brand-name">DateWise</div><div className="brand-sub">Make every date count</div></div></div><button className="icon-btn" onClick={testAlarm} aria-label="Test alarm"><Bell size={19}/></button></header>
    <main>
      <section className="hero"><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-content"><div className="eyebrow"><Sparkles size={13}/> YOUR PERSONAL DATE TRACKER</div><h1>Never miss<br/><span>what matters.</span></h1><p>All your important moments, in one place.</p><div className="hero-stats"><div><strong>{items.length}</strong><small>Saved dates</small></div><div className="stat-divider"/><div><strong>{todayCount}</strong><small>Happening today</small></div></div></div><div className="hero-calendar"><div className="cal-top">{new Date().toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</div><div className="cal-day">{new Date().getDate()}</div><div className="cal-year">{new Date().getFullYear()}</div></div></section>
      {alarmPermission && <div className="permission-note"><Bell size={16}/><span>{alarmPermission}</span><button onClick={()=>setAlarmPermission('')}><X size={15}/></button></div>}
      <section className="section-head"><div><div className="section-kicker">YOUR CALENDAR</div><h2>Upcoming dates <span className="count-pill">{upcoming.length}</span></h2></div><button className="add-btn" onClick={openNew}><Plus size={18}/> Add date</button></section>
      <div className="search-wrap"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your important dates..."/><Settings2 size={17} className="search-end"/></div>
      <div className="filters">{['All','Personal','Academic','Family','Work','Other'].map(f=><button key={f} className={filter===f?'filter active':'filter'} onClick={()=>setFilter(f)}>{f}</button>)}</div>
      <section className="date-list">
        {sorted.length===0 ? <div className="empty"><div className="empty-icon"><CalendarDays size={27}/></div><h3>No dates yet</h3><p>Add a birthday, exam, anniversary or any date you want to remember.</p><button className="add-btn" onClick={openNew}><Plus size={17}/> Add your first date</button></div> : sorted.map(({item,next})=>{const days=daysUntil(next);return <article className="date-card" key={item.id}><div className={`date-tile ${item.category.toLowerCase()}`}><span>{next.toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</span><strong>{next.getDate()}</strong><small>{next.toLocaleDateString(undefined,{weekday:'short'}).toUpperCase()}</small></div><div className="date-info"><div className="date-title-row"><h3>{item.title}</h3>{item.alarm&&<Bell size={14} className="bell-mini"/>}</div><div className="date-meta"><span className="category-dot"/> {item.category} <span className="meta-sep">·</span> <Clock3 size={12}/> {item.time}</div><div className="date-extra">{formatDate(next)} {item.yearly&&<span className="yearly-tag">↻ Every year</span>}</div>{item.note&&<div className="date-note">{item.note}</div>}</div><div className="date-actions"><div className={`countdown ${days===0?'today':days<0?'past':days<=7?'soon':''}`}>{days===0?'TODAY':days===1?'1 DAY':days<0?(days===-1?'1 DAY AGO':`${-days} DAYS AGO`):`${days} DAYS`}</div><div className="action-row"><button onClick={()=>openEdit(item)} aria-label="Edit"><Pencil size={15}/></button><button onClick={()=>remove(item)} aria-label="Delete"><Trash2 size={15}/></button></div></div></article>})}
      </section>
      <div className="bottom-tip"><div className="tip-icon"><Check size={17}/></div><div><strong>Your dates stay on your phone</strong><p>Works offline. Yearly reminders roll forward automatically.</p></div><ChevronRight size={17}/></div>
    </main>
    <footer>DATEWISE <span>·</span> A LITTLE REMINDER FOR BIG MOMENTS</footer>
    {showForm&&<div className="modal-backdrop" onClick={()=>setShowForm(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="section-kicker">MAKE IT MATTER</div><h2>{editing?'Edit date':'Add important date'}</h2></div><button className="icon-btn close-btn" onClick={()=>setShowForm(false)}><X size={19}/></button></div><form onSubmit={save}><label>What should we remember?<input required autoFocus maxLength={70} placeholder="e.g. Mum's birthday" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><div className="form-grid"><label>Date<input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><label>Alarm time<input required type="time" value={form.time} onChange={e=>setForm({...form,time:e.target.value})}/></label></div><label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value as Category})}>{['Personal','Academic','Family','Work','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label>Note <span className="optional">(optional)</span><textarea rows={2} maxLength={160} placeholder="Add a little detail..." value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label><div className="toggle-row"><div><strong>Repeat every year</strong><small>Automatically rolls over to the next year</small></div><button type="button" className={`toggle ${form.yearly?'on':''}`} onClick={()=>setForm({...form,yearly:!form.yearly})}><span/></button></div><div className="toggle-row"><div><strong>Alarm notification</strong><small>Send a notification at the selected time</small></div><button type="button" className={`toggle ${form.alarm?'on':''}`} onClick={()=>setForm({...form,alarm:!form.alarm})}><span/></button></div><button className="save-btn" type="submit">{editing?'Save changes':'Save important date'} <ChevronRight size={17}/></button></form></div></div>}
    {toast&&<div className="toast"><Check size={16}/>{toast}</div>}
  </div>;
}
