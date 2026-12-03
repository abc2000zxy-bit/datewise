import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Heart, ListChecks, Pencil, Pin, Plus, Search, Settings2, ShoppingCart, Sparkles, Trash2, User, X, Briefcase } from 'lucide-react';

type Repeat_ = 'Once' | 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';
type Category = 'Personal' | 'Work' | 'Health' | 'Shopping' | 'Other';
type Todo = { id: string; text: string; done: boolean };
type Reminder = { id: string; title: string; date: string; time: string; category: Category; note: string; repeat: Repeat_; alarm: boolean; tone: string; todos: Todo[] };

const KEY = 'datewise-reminders-v1';
const REPEATS: Repeat_[] = ['Once', 'Daily', 'Weekly', 'Monthly', 'Yearly'];
const CATEGORIES: { id: Category; icon: typeof User; color: string }[] = [
  { id: 'Personal', icon: User, color: '#8b7cff' },
  { id: 'Work', icon: Briefcase, color: '#5b8cff' },
  { id: 'Health', icon: Heart, color: '#2fd0c0' },
  { id: 'Shopping', icon: ShoppingCart, color: '#f0ae29' },
  { id: 'Other', icon: Pin, color: '#b23fd6' },
];
const FILTERS: ('All' | Category)[] = ['All', 'Personal', 'Work', 'Health', 'Shopping', 'Other'];
const TONES = [
  { id: '1', label: 'Classic beeps' },
  { id: '2', label: 'Rising tone' },
  { id: '3', label: 'Quick pulse' },
];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const REPEAT_EVERY: Record<Repeat_, 'day' | 'week' | 'month' | 'year' | null> = { Once: null, Daily: 'day', Weekly: 'week', Monthly: 'month', Yearly: 'year' };

const catOf = (id: Category) => CATEGORIES.find(c => c.id === id) || CATEGORIES[0];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const todayISO = () => isoOf(new Date());
const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
function formatDate(date: Date) { return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
function daysUntil(date: Date) { const a = startOfDay(new Date()); const b = startOfDay(date); return Math.round((b.getTime() - a.getTime()) / 86400000); }
function stableId(id: string) { let n = 0; for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) | 0; return Math.abs(n % 2000000000) + 1; }
function errorText(e: unknown) { const msg = (e as any)?.message || JSON.stringify(e); return String(msg).slice(0, 90); }
const blankForm = (): Reminder => ({ id: '', title: '', date: todayISO(), time: '09:00', category: 'Personal', note: '', repeat: 'Once', alarm: true, tone: '1', todos: [] });
const channelFor = (tone: string) => `reminder-tone-${tone}`;
const soundFor = (tone: string) => `alarm_tone_${tone}`;

// Loads saved reminders and fills in fields that older saves do not have.
function loadItems(): Reminder[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return raw.map((r: any): Reminder => ({
      id: r.id,
      title: r.title,
      date: r.date,
      time: r.time || '09:00',
      category: CATEGORIES.some(c => c.id === r.category) ? r.category : (r.category === 'Family' ? 'Personal' : 'Other'),
      note: r.note || '',
      repeat: REPEATS.includes(r.repeat) ? r.repeat : (r.yearly ? 'Yearly' : 'Once'),
      alarm: r.alarm !== false,
      tone: r.tone || '1',
      todos: Array.isArray(r.todos) ? r.todos : [],
    }));
  } catch {
    return [];
  }
}

// Does this reminder fire on the given day?
function occursOn(item: Reminder, day: Date): boolean {
  const start = parseISO(item.date);
  const d = startOfDay(day);
  if (d.getTime() < start.getTime()) return false;
  switch (item.repeat) {
    case 'Daily': return true;
    case 'Weekly': return d.getDay() === start.getDay();
    case 'Monthly': return d.getDate() === Math.min(start.getDate(), daysInMonth(d.getFullYear(), d.getMonth()));
    case 'Yearly': return d.getMonth() === start.getMonth() && d.getDate() === Math.min(start.getDate(), daysInMonth(d.getFullYear(), d.getMonth()));
    default: return d.getTime() === start.getTime();
  }
}

function atTime(day: Date, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
}

// The next moment this reminder fires, or null if it never fires again.
function nextOccurrence(item: Reminder, now = new Date()): Date | null {
  const today = startOfDay(now);
  for (let i = 0; i < 1500; i++) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    if (occursOn(item, day)) {
      const at = atTime(day, item.time);
      if (at.getTime() > now.getTime()) return at;
    }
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

// Each reminder is scheduled once, and Android repeats it natively when it has a repeat.
function buildNotifications(items: Reminder[]): any[] {
  const out: any[] = [];
  for (const i of items) {
    if (!i.alarm) continue;
    const at = nextOccurrence(i);
    if (!at) continue;
    const tone = i.tone || '1';
    const every = REPEAT_EVERY[i.repeat];
    out.push({
      id: stableId(i.id),
      title: `⏰ ${i.title}`,
      body: i.note || 'Reminder for your important date',
      channelId: channelFor(tone),
      sound: soundFor(tone),
      schedule: every ? { at, repeats: true, every, allowWhileIdle: true } : { at, allowWhileIdle: true },
    });
  }
  return out;
}

export default function App() {
  const [items, setItems] = useState<Reminder[]>(loadItems);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [newTodo, setNewTodo] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | Category>('All');
  const [toast, setToast] = useState('');
  const [form, setForm] = useState<Reminder>(blankForm());
  const [viewYear, setViewYear] = useState(new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(new Date().getMonth());
  const [selected, setSelected] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  const folder = items.find(x => x.id === folderId) || null;

  // Centre the selected month tab, so the current month is visible when the app opens.
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const active = el.querySelector('.month-tab.on') as HTMLElement | null;
    if (active) el.scrollLeft = active.offsetLeft - el.clientWidth / 2 + active.clientWidth / 2;
  }, [viewMonth]);

  function showToast(text: string, ms = 2500) {
    setToast(text);
    setTimeout(() => setToast(''), ms);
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
  }, [items]);

  const today = startOfDay(new Date());
  const todayCount = items.filter(i => occursOn(i, today)).length;
  const upcomingCount = items.filter(i => nextOccurrence(i) !== null).length;

  const dim = daysInMonth(viewYear, viewMonth);
  const firstDow = new Date(viewYear, viewMonth, 1).getDay();
  const cells: (Date | null)[] = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: dim }, (_, i) => new Date(viewYear, viewMonth, i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const dotDays = useMemo(() => {
    const set = new Set<string>();
    for (let d = 1; d <= dim; d++) {
      const day = new Date(viewYear, viewMonth, d);
      if (items.some(i => occursOn(i, day))) set.add(isoOf(day));
    }
    return set;
  }, [items, viewYear, viewMonth, dim]);

  const rows = useMemo(() => {
    const sel = selected ? parseISO(selected) : null;
    return items
      .map(item => {
        const when = sel ? (occursOn(item, sel) ? atTime(sel, item.time) : null) : nextOccurrence(item);
        return { item, when, shown: when ?? parseISO(item.date) };
      })
      .filter(r => r.item.title.toLowerCase().includes(query.toLowerCase()))
      .filter(r => filter === 'All' || r.item.category === filter)
      .filter(r => !selected || r.when !== null)
      .sort((a, b) => a.shown.getTime() - b.shown.getTime());
  }, [items, query, filter, selected]);

  function shiftYear(delta: number) { setViewYear(y => y + delta); setSelected(null); }
  function pickMonth(m: number) { setViewMonth(m); setSelected(null); }
  function pickDay(day: Date) { const iso = isoOf(day); setSelected(prev => (prev === iso ? null : iso)); }

  function openNew() { setEditing(null); setForm(blankForm()); setShowForm(true); }
  function openEdit(item: Reminder) { setEditing(item); setForm({ ...item }); setShowForm(true); }
  function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    const id = editing?.id || crypto.randomUUID();
    const saved: Reminder = { ...form, title: form.title.trim(), id };
    setItems(old => editing ? old.map(x => x.id === id ? { ...saved, todos: x.todos } : x) : [...old, saved]);
    setShowForm(false);
    showToast(editing ? 'Reminder updated' : 'Reminder created');
  }
  function remove(item: Reminder) {
    setItems(old => old.filter(x => x.id !== item.id));
    if (folderId === item.id) setFolderId(null);
    showToast('Reminder deleted');
  }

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

  const emptyTitle = selected
    ? 'Nothing on this day'
    : filter !== 'All'
      ? `Nothing in ${filter} yet`
      : 'No dates yet';
  const emptyText = selected
    ? 'No reminders fall on this day.'
    : filter !== 'All'
      ? `Reminders in ${filter} will appear here.`
      : 'Add a birthday, exam, anniversary or any date you want to remember.';

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-icon"><CalendarDays size={21}/></div><div><div className="brand-name">DateWise</div><div className="brand-sub">Make every date count</div></div></div><button className="icon-btn" onClick={testReminder} aria-label="Test reminder"><Clock3 size={19}/></button></header>
    <main>
      <section className="hero"><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-content"><div className="eyebrow"><Sparkles size={13}/> YOUR PERSONAL DATE TRACKER</div><h1>Never miss<br/><span>what matters.</span></h1><p>All your important moments, in one place.</p><div className="hero-stats"><div><strong>{items.length}</strong><small>Saved dates</small></div><div className="stat-divider"/><div><strong>{todayCount}</strong><small>Happening today</small></div></div></div><div className="hero-calendar"><div className="cal-top">{new Date().toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</div><div className="cal-day">{new Date().getDate()}</div><div className="cal-year">{new Date().getFullYear()}</div></div></section>

      <section className="cal-card">
        <div className="cal-nav"><button type="button" onClick={()=>shiftYear(-1)} aria-label="Previous year"><ChevronLeft size={16}/></button><strong>{MONTH_NAMES[viewMonth]} {viewYear}</strong><button type="button" onClick={()=>shiftYear(1)} aria-label="Next year"><ChevronRight size={16}/></button></div>
        <div className="month-tabs" ref={tabsRef}>{MONTHS.map((m, idx) => <button key={m} type="button" className={`month-tab ${idx === viewMonth ? 'on' : ''}`} onClick={()=>pickMonth(idx)}>{m}</button>)}</div>
        <div className="cal-grid">
          {WEEK.map((w, idx) => <div key={idx} className="cal-dow">{w}</div>)}
          {cells.map((day, idx) => {
            if (!day) return <div key={`blank-${idx}`} className="cal-cell blank"/>;
            const iso = isoOf(day);
            const cls = ['cal-cell', iso === isoOf(today) ? 'today' : '', selected === iso ? 'on' : '', dotDays.has(iso) ? 'dot' : ''].filter(Boolean).join(' ');
            return <button key={iso} type="button" className={cls} onClick={()=>pickDay(day)}>{day.getDate()}</button>;
          })}
        </div>
      </section>

      <section className="section-head"><div><div className="section-kicker">{selected ? 'ON THIS DAY' : 'UPCOMING SCHEDULES'}</div><h2>{selected ? formatDate(parseISO(selected)) : 'Upcoming dates'} <span className="count-pill">{selected ? rows.length : upcomingCount}</span></h2></div><button className="add-btn" onClick={openNew}><Plus size={18}/> Add date</button></section>
      <div className="search-wrap"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your important dates..."/><Settings2 size={17} className="search-end"/></div>
      <div className="filters">{FILTERS.map(f => <button key={f} className={filter === f ? 'filter active' : 'filter'} onClick={()=>setFilter(f)}>{f}</button>)}</div>

      <section className="date-list">
        {rows.length === 0 ? <div className="empty"><div className="empty-icon"><CalendarDays size={27}/></div><h3>{emptyTitle}</h3><p>{emptyText}</p><button className="add-btn" onClick={openNew}><Plus size={17}/> {items.length === 0 ? 'Add your first date' : 'Add date'}</button></div> : rows.map(({ item, shown }) => {
          const days = daysUntil(shown);
          const featured = days >= 0 && days <= 7;
          const doneCount = item.todos.filter(t => t.done).length;
          const c = catOf(item.category);
          const CatIcon = c.icon;
          return <article className={`date-card${featured ? ' featured' : ''}`} key={item.id}>
            <div className="date-tile" style={featured ? undefined : { background: `${c.color}26`, border: `1px solid ${c.color}66`, color: c.color }}><span>{shown.toLocaleDateString(undefined,{month:'short'}).toUpperCase()}</span><strong>{shown.getDate()}</strong><small>{shown.toLocaleDateString(undefined,{weekday:'short'}).toUpperCase()}</small></div>
            <div className="date-info">
              <div className="date-title-row"><h3>{item.title}</h3>{item.alarm && <Bell size={14} className="bell-mini"/>}</div>
              <div className="date-meta"><CatIcon size={12} color={featured ? '#0b2b28' : c.color}/> {item.category} <span className="meta-sep">·</span> <Clock3 size={12}/> {item.time}</div>
              <div className="date-extra">{formatDate(shown)} {item.repeat !== 'Once' && <span className="yearly-tag">↻ {item.repeat}</span>}</div>
              {item.note && <div className="date-note">{item.note}</div>}
              <button type="button" className="task-btn" onClick={()=>{setFolderId(item.id); setNewTodo('');}}><ListChecks size={14}/> {item.title} · {doneCount}/{item.todos.length}</button>
            </div>
            <div className="date-actions"><div className={`countdown ${days===0?'today':days<0?'past':days<=7?'soon':''}`}>{days===0?'TODAY':days===1?'1 DAY':days<0?(days===-1?'1 DAY AGO':`${-days} DAYS AGO`):`${days} DAYS`}</div><div className="action-row"><button onClick={()=>openEdit(item)} aria-label="Edit"><Pencil size={15}/></button><button onClick={()=>remove(item)} aria-label="Delete"><Trash2 size={15}/></button></div></div>
          </article>;
        })}
      </section>
      <div className="bottom-tip"><div className="tip-icon"><Check size={17}/></div><div><strong>Your dates and tasks stay on your phone</strong><p>Works offline. Repeating reminders keep firing without opening the app.</p></div><ChevronRight size={17}/></div>
    </main>
    <footer>DATEWISE <span>·</span> A LITTLE REMINDER FOR BIG MOMENTS</footer>

    {folder && <div className="modal-backdrop" onClick={()=>setFolderId(null)}><div className="modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><div><div className="section-kicker">TASKS FOR THIS DATE</div><h2>{folder.title}</h2><div style={{fontSize:11,color:'#8d96b3',marginTop:4}}>{formatDate(parseISO(folder.date))} · {folder.time} · {folder.repeat}</div></div><button className="icon-btn close-btn" onClick={()=>setFolderId(null)} aria-label="Close"><X size={19}/></button></div>
      {folder.todos.length === 0 && <p style={{color:'#8e98b5',fontSize:12,margin:'0 0 8px'}}>No tasks yet. Add one below.</p>}
      {folder.todos.map(t => <div key={t.id} className="toggle-row" style={{alignItems:'center'}}>
        <label style={{flexDirection:'row',alignItems:'center',gap:10,flex:1,cursor:'pointer'}}>
          <input type="checkbox" checked={t.done} onChange={()=>toggleTodo(t.id)} style={{width:18,height:18,padding:0,accentColor:'#6f6af0',flexShrink:0}}/>
          <span style={{fontSize:13,color:t.done?'#6f7895':'#e4e7f3',textDecoration:t.done?'line-through':'none'}}>{t.text}</span>
        </label>
        <button type="button" onClick={()=>deleteTodo(t.id)} aria-label="Delete task" style={{background:'none',border:0,color:'#828ca9',padding:6}}><Trash2 size={15}/></button>
      </div>)}
      <div style={{display:'flex',gap:8,marginTop:14}}>
        <input value={newTodo} onChange={e=>setNewTodo(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addTodo();}}} placeholder="Add a task..." maxLength={120} style={{flex:1}}/>
        <button type="button" className="add-btn" onClick={addTodo}><Plus size={16}/> Add</button>
      </div>
    </div></div>}

    {showForm && <div className="modal-backdrop" onClick={()=>setShowForm(false)}><div className="modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><div><div className="section-kicker">MAKE IT MATTER</div><h2>{editing ? 'Edit reminder' : 'Add reminder'}</h2></div><button className="icon-btn close-btn" onClick={()=>setShowForm(false)} aria-label="Close"><X size={19}/></button></div>
      <form onSubmit={save}>
        <label>Title<input required autoFocus maxLength={70} placeholder="e.g. Mum's birthday" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
        <div className="pick-grid">
          <label className="pick-tile"><CalendarDays size={22}/>Date<input required type="date" aria-label="Date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
          <label className="pick-tile"><Clock3 size={22}/>Time<input required type="time" aria-label="Time" value={form.time} onChange={e=>setForm({...form,time:e.target.value})}/></label>
        </div>
        <div>
          <div className="section-kicker" style={{marginBottom:8}}>CATEGORY</div>
          <div className="cat-grid">{CATEGORIES.map(c => { const Icon = c.icon; const on = form.category === c.id; return <button key={c.id} type="button" className={`cat-chip ${on ? 'on' : ''}`} style={on ? { background: c.color } : undefined} onClick={()=>setForm({...form,category:c.id})}><Icon size={16} color={on ? '#ffffff' : c.color}/> {c.id}</button>; })}</div>
        </div>
        <label>Repeat<select value={form.repeat} onChange={e=>setForm({...form,repeat:e.target.value as Repeat_})}>{REPEATS.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
        <label>Notification sound<select value={form.tone} onChange={e=>setForm({...form,tone:e.target.value})}>{TONES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label>Note <span className="optional">(optional)</span><textarea rows={2} maxLength={160} placeholder="Add a little detail..." value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
        <div className="toggle-row"><div><strong>Reminder notification</strong><small>Notify at the selected time</small></div><button type="button" className={`toggle ${form.alarm?'on':''}`} onClick={()=>setForm({...form,alarm:!form.alarm})}><span/></button></div>
        <button className="create-btn" type="submit">{editing ? 'Save changes' : 'Create reminder'}</button>
      </form>
    </div></div>}
    {toast && <div className="toast"><Check size={16}/>{toast}</div>}
  </div>;
}
