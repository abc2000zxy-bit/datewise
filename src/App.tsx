import { useEffect, useMemo, useState, type FormEvent, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Bell, CalendarDays, Check, ChevronRight, Clock3, ListChecks, Plus, Search, Settings2, Trash2, X, Pencil, Sparkles } from 'lucide-react';

type Category = 'Personal' | 'Academic' | 'Family' | 'Work' | 'Other';
type Todo = { id: string; text: string; done: boolean };
type Reminder = { id: string; title: string; date: string; time: string; category: Category; note: string; yearly: boolean; alarm: boolean; tone: string; todos: Todo[] };
const KEY = 'datewise-reminders-v1';
const TONES = [
  { id: '1', label: 'Classic beeps' },
  { id: '2', label: 'Rising tone' },
  { id: '3', label: 'Quick pulse' },
];
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const dateAtYear = (date: string, year: number) => { const [,m,d] = date.split('-').map(Number); const max = new Date(year,m,0).getDate(); return new Date(year,m-1,Math.min(d,max)); };
function nextDate(item: Reminder) { const [y,m,d] = item.date.split('-').map(Number); const now = new Date(); if (!item.yearly) return new Date(y,m-1,d); let next = dateAtYear(item.date, now.getFullYear()); if (next < new Date(now.getFullYear(),now.getMonth(),now.getDate())) next = dateAtYear(item.date, now.getFullYear()+1); return next; }
function daysUntil(date: Date) { const a = new Date(); a.setHours(0,0,0,0); const b = new Date(date); b.setHours(0,0,0,0); return Math.round((b.getTime()-a.getTime())/86400000); }
function formatDate(date: Date) { return date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}); }
function stableId(id: string) { let n=0; for (let i=0;i<id.length;i++) n=(n*31+id.charCodeAt(i))|0; return Math.abs(n % 2000000000)+1; }
function errorText(e: unknown) { const msg = (e as any)?.message || JSON.stringify(e); return String(msg).slice(0, 90); }
const blankForm = (): Reminder => ({id:'',title:'',date:todayISO(),time:'09:00',category:'Personal',note:'',yearly:false,alarm:true,tone:'1',todos:[]});
const channelFor = (tone: string) => `reminder-tone-${tone}`;
const soundFor = (tone: string) => `alarm_tone_${tone}`;

// Loads saved reminders, adding fields that older saves do not have.
function loadItems(): Reminder[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return raw.map((r: any) => ({ tone: '1', alarm: true, ...r, todos: Array.isArray(r.todos) ? r.todos : [] }));
  } catch {
    return [];
  }
}

// Next time this reminder should fire, or null if it has passed.
function alarmTime(item: Reminder): number | null {
  const [h, m] = item.time.split(':').map(Number);
  const now = Date.now();
  if (!item.yearly) {
    const at = new Date(`${item.date}T${item.time}:00`).getTime();
    return at > now ? at : null;
  }
  const thisYear = new Date().getFullYear();
  for (let y = thisYear; y <= thisYear + 1; y++) {
    const d = dateAtYear(item.date, y);
    d.setHours(h, m, 0, 0);
    if (d.getTime() > now) return d.getTime();
  }
  return null;
}

async function ensureChannels() {
  if (Capacitor.getPlatform() !== 'android') return;
  for (const t of TONES) {
    await LocalNotifications.createChannel({
      id: channelFor(t.id),
      name: `Reminders (${t.label})`,
      description: 'Reminders for important dates',
      importance: 5,
      visibility: 1,
      sound: soundFor(t.id),
      vibration: true,
    });
  }
}

function buildNotifications(items: Reminder[]) {
  return items.flatMap(i => {
    if (!i.alarm) return [];
    const at = alarmTime(i);
    if (!at) return [];
    const [hour, minute] = i.time.split(':').map(Number);
    const [, m, d] = i.date.split('-').map(Number);
    const tone = i.tone || '1';
    const schedule = i.yearly
      ? { on: { month: m, day: d, hour, minute }, allowWhileIdle: true }
      : { at: new Date(at), allowWhileIdle: true };
    return [{
      id: stableId(i.id),
      title: `⏰ ${i.title}`,
      body: i.note || 'Reminder for your important date',
      channelId: channelFor(tone),
      sound: soundFor(tone),
      schedule,
    }];
  });
}

const taskButton: CSSProperties = {
  marginTop: 8,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  maxWidth: '100%',
  background: '#6d68e81f',
  border: '1px solid #7774ff45',
  color: '#c4c1ff',
  borderRadius: 10,
  padding: '6px 10px',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

export default function App() {
  const [items,setItems] = useState<Reminder[]>(loadItems);
  const [showForm,setShowForm] = useState(false);
  const [editing,setEditing] = useState<Reminder|null>(null);
  const [folderId,setFolderId] = useState<string|null>(null);
  const [newTodo,setNewTodo] = useState('');
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('All');
  const [toast,setToast] = useState('');
  const [form,setForm] = useState<Reminder>(blankForm());

  const folder = items.find(x => x.id === folderId) || null;

  function showToast(text: string, ms = 2500) {
    setToast(text);
    setTimeout(()=>setToast(''), ms);
  }

  async function refreshReminders() {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        const asked = await LocalNotifications.requestPermissions();
        if (asked.display !== 'granted') { showToast('Allow notifications for DateWise in phone settings', 6000); return; }
      }
      await ensureChannels();
      const pending = (await LocalNotifications.getPending()).notifications;
      if (pending.length) await LocalNotifications.cancel({ notifications: pending });
      const list = buildNotifications(items);
      if (list.length) await LocalNotifications.schedule({ notifications: list });
    } catch (e) {
      showToast(`Reminder setup failed: ${errorText(e)}`, 8000);
    }
  }

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) { console.warn('Could not save reminders', e); }
    refreshReminders();
  },[items]);

  const sorted = useMemo(() => items.map(item=>({item,next:nextDate(item)})).filter(x=>x.item.title.toLowerCase().includes(query.toLowerCase()) && (filter==='All'||x.item.category===filter)).sort((a,b)=>a.next.getTime()-b.next.getTime()),[items,query,filter]);
  const upcoming = sorted.filter(x=>daysUntil(x.next)>=0);
  const todayCount = items.filter(x=>daysUntil(nextDate(x))===0).length;

  function openNew() { setEditing(null); setForm(blankForm()); setShowForm(true); }
  function openEdit(item:Reminder) { setEditing(item); setForm({...item, tone: item.tone || '1'}); setShowForm(true); }
  async function save(e:FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    const saved = {...form, title: form.title.trim(), id: editing?.id || crypto.randomUUID()};
    setItems(old => editing ? old.map(x => x.id === saved.id ? { ...saved, todos: x.todos } : x) : [...old, saved]);
    setShowForm(false);
    showToast(editing ? 'Reminder updated' : 'Date added');
  }
  async function remove(item:Reminder) { setItems(old=>old.filter(x=>x.id!==item.id)); if (folderId === item.id) setFolderId(null); showToast('Reminder deleted'); }

  function updateTodos(reminderId: string, change: (todos: Todo[]) => Todo[]) {
    setItems(old => old.map(x => x.id === reminderId ? { ...x, todos: change(x.todos) } : x));
  }
  function addTodo() {
    const text = newTodo.trim();
    if (!folder || !text) return;
    updateTodos(folder.id, todos => [...todos, { id: crypto.randomUUID(), text, done: false }]);
    setNewTodo('');
  }
  function toggleTodo(todoId: string) {
    if (!folder) return;
    updateTodos(folder.id, todos => todos.map(t => t.id === todoId ? { ...t, done: !t.done } : t));
  }
  function deleteTodo(todoId: string) {
    if (!folder) return;
    updateTodos(folder.id, todos => todos.filter(t => t.id !== todoId));
  }

  // Clock icon: schedules a test reminder 10 seconds away. Close the app to check it rings.
  async function testReminder() {
    if (!Capacitor.isNativePlatform()) { showToast('Install the Android app to test reminders'); return; }
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') { showToast('Notifications are not allowed for DateWise', 6000); return; }
      await ensureChannels();
      await LocalNotifications.schedule({ notifications: [{
        id: 987654,
        title: '⏰ Test reminder',
        body: 'DateWise is working',
        channelId: channelFor('1'),
        sound: soundFor('1'),
        schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true },
      }] });
      showToast('Test reminder in 10 seconds. Close the app, then wait.', 5000);
    } catch (e) {
      showToast(`Test failed: ${errorText(e)}`, 8000);
    }
  }

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-icon"><CalendarDays size={21}/></div><div><div className="brand-name">DateWise</div><div className="brand-sub">Make every date count</div></div></div><button className="icon-btn" onClick={testReminder} aria-label="Test reminder"><Clock3 size={19}/></button></header>
    <main>
      <section className="hero"><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-content"><div className="eyebrow"><Sparkles size={13}/> YOUR PERSONAL DATE TRACKER</div><h1>Never miss<br/><span>what matters.</span></h1><p>All your important moments, in one place.</p><div className="hero-stats"><div><strong>{items.length}</strong><small>Saved dates</small></div><div className="stat-divider"/><div><strong>{todayCount}</strong><small>Happening today</small></div></div></div><div className="hero-calendar"><div className="cal-top">{new Date().toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</div><div className="cal-day">{new Date().getDate()}</div><div className="cal-year">{new Date().getFullYear()}</div></div></section>
      <section className="section-head"><div><div className="section-kicker">YOUR CALENDAR</div><h2>Upcoming dates <span className="count-pill">{upcoming.length}</span></h2></div><button className="add-btn" onClick={openNew}><Plus size={18}/> Add date</button></section>
      <div className="search-wrap"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your important dates..."/><Settings2 size={17} className="search-end"/></div>
      <div className="filters">{['All','Personal','Academic','Family','Work','Other'].map(f=><button key={f} className={filter===f?'filter active':'filter'} onClick={()=>setFilter(f)}>{f}</button>)}</div>
      <section className="date-list">
        {sorted.length===0 ? <div className="empty"><div className="empty-icon"><CalendarDays size={27}/></div><h3>No dates yet</h3><p>Add a birthday, exam, anniversary or any date you want to remember.</p><button className="add-btn" onClick={openNew}><Plus size={17}/> Add your first date</button></div> : sorted.map(({item,next})=>{
          const days=daysUntil(next);
          const doneCount = item.todos.filter(t=>t.done).length;
          return <article className="date-card" key={item.id}>
            <div className={`date-tile ${item.category.toLowerCase()}`}><span>{next.toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</span><strong>{next.getDate()}</strong><small>{next.toLocaleDateString(undefined,{weekday:'short'}).toUpperCase()}</small></div>
            <div className="date-info">
              <div className="date-title-row"><h3>{item.title}</h3>{item.alarm&&<Bell size={14} className="bell-mini"/>}</div>
              <div className="date-meta"><span className="category-dot"/> {item.category} <span className="meta-sep">·</span> <Clock3 size={12}/> {item.time}</div>
              <div className="date-extra">{formatDate(next)} {item.yearly&&<span className="yearly-tag">↻ Every year</span>}</div>
              {item.note&&<div className="date-note">{item.note}</div>}
              <button type="button" style={taskButton} onClick={()=>{setFolderId(item.id); setNewTodo('');}}><ListChecks size={14}/> {item.title} · {doneCount}/{item.todos.length}</button>
            </div>
            <div className="date-actions"><div className={`countdown ${days===0?'today':days<0?'past':days<=7?'soon':''}`}>{days===0?'TODAY':days===1?'1 DAY':days<0?(days===-1?'1 DAY AGO':`${-days} DAYS AGO`):`${days} DAYS`}</div><div className="action-row"><button onClick={()=>openEdit(item)} aria-label="Edit"><Pencil size={15}/></button><button onClick={()=>remove(item)} aria-label="Delete"><Trash2 size={15}/></button></div></div>
          </article>;
        })}
      </section>
      <div className="bottom-tip"><div className="tip-icon"><Check size={17}/></div><div><strong>Your dates and tasks stay on your phone</strong><p>Works offline. Yearly reminders roll forward automatically.</p></div><ChevronRight size={17}/></div>
    </main>
    <footer>DATEWISE <span>·</span> A LITTLE REMINDER FOR BIG MOMENTS</footer>

    {folder&&<div className="modal-backdrop" onClick={()=>setFolderId(null)}><div className="modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><div><div className="section-kicker">TASKS FOR THIS DATE</div><h2>{folder.title}</h2><div style={{fontSize:11,color:'#8d96b3',marginTop:4}}>{formatDate(nextDate(folder))} · {folder.time}</div></div><button className="icon-btn close-btn" onClick={()=>setFolderId(null)} aria-label="Close"><X size={19}/></button></div>
      {folder.todos.length===0 && <p style={{color:'#8e98b5',fontSize:12,margin:'0 0 8px'}}>No tasks yet. Add one below.</p>}
      {folder.todos.map(t=><div key={t.id} className="toggle-row" style={{alignItems:'center'}}>
        <label style={{flexDirection:'row',alignItems:'center',gap:10,flex:1,cursor:'pointer'}}>
          <input type="checkbox" checked={t.done} onChange={()=>toggleTodo(t.id)} style={{width:18,height:18,padding:0,accentColor:'#6d68e8',flexShrink:0}}/>
          <span style={{fontSize:13,color:t.done?'#6f7895':'#e4e7f3',textDecoration:t.done?'line-through':'none'}}>{t.text}</span>
        </label>
        <button type="button" onClick={()=>deleteTodo(t.id)} aria-label="Delete task" style={{background:'none',border:0,color:'#828ca9',padding:6}}><Trash2 size={15}/></button>
      </div>)}
      <div style={{display:'flex',gap:8,marginTop:14}}>
        <input value={newTodo} onChange={e=>setNewTodo(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addTodo();}}} placeholder="Add a task..." maxLength={120} style={{flex:1}}/>
        <button type="button" className="add-btn" onClick={addTodo}><Plus size={16}/> Add</button>
      </div>
    </div></div>}

    {showForm&&<div className="modal-backdrop" onClick={()=>setShowForm(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="section-kicker">MAKE IT MATTER</div><h2>{editing?'Edit date':'Add important date'}</h2></div><button className="icon-btn close-btn" onClick={()=>setShowForm(false)}><X size={19}/></button></div><form onSubmit={save}><label>What should we remember?<input required autoFocus maxLength={70} placeholder="e.g. Mum's birthday" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><div className="form-grid"><label>Date<input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><label>Reminder time<input required type="time" value={form.time} onChange={e=>setForm({...form,time:e.target.value})}/></label></div><label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value as Category})}>{['Personal','Academic','Family','Work','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label>Notification sound<select value={form.tone} onChange={e=>setForm({...form,tone:e.target.value})}>{TONES.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label><label>Note <span className="optional">(optional)</span><textarea rows={2} maxLength={160} placeholder="Add a little detail..." value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label><div className="toggle-row"><div><strong>Repeat every year</strong><small>Automatically rolls over to the next year</small></div><button type="button" className={`toggle ${form.yearly?'on':''}`} onClick={()=>setForm({...form,yearly:!form.yearly})}><span/></button></div><div className="toggle-row"><div><strong>Reminder notification</strong><small>Notify at the selected time</small></div><button type="button" className={`toggle ${form.alarm?'on':''}`} onClick={()=>setForm({...form,alarm:!form.alarm})}><span/></button></div><button className="save-btn" type="submit">{editing?'Save changes':'Save important date'} <ChevronRight size={17}/></button></form></div></div>}
    {toast&&<div className="toast"><Check size={16}/>{toast}</div>}
  </div>;
}
