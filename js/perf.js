// memory and CPU readings

//
// Memory is refreshed every 30 seconds while it is shown. The speedometer switches to a
// fast mode: a reading every 5 seconds, plus CPU. Regular Chrome does not tell an extension
// how much memory a tab's process takes, so each tab's memory is worked out from what the
// page holds: its script memory, its pictures, canvases and videos at their pixel size, its
// elements, and what every page process takes to begin with. One short visit per tab does it
// all. Tabs left alone for a while change little and are visited less often; sleeping tabs
// never. Nothing is measured while the panel is hidden, or when neither memory nor fast mode is on.

const SLOW_MS = 30000;
const FAST_MS = 5000;
const IDLE_MS = 5 * 60000;     // a tab not looked at for this long is an idle tab
const IDLE_EVERY_MS = 5 * 60000; // ...and its memory is read this often (every minute in fast mode)

const perf = {
  tabs: {},            // tabId -> { mem, cpu }
  sys: null,           // { cpu, used, total }
  cpuPrev: null,
  timer: null,
  busy: false,
  cores: navigator.hardwareConcurrency || 1
};

function fmtCpu(pct) {
  if (pct == null) return '';
  if (pct < 0.5) return '0%';
  return (pct < 1 ? '<1' : Math.round(pct)) + '%';
}

function tabIdsFor(kind, id) {
  if (!data) return [];
  if (kind === 't') return [id];
  if (kind === 'g') {
    const it = Object.values(data.items).find((x) => x.live && x.live.id === id);
    return it ? it.tabs.map((t) => t.id) : [];
  }
  const w = data.windows.find((x) => x.id === id);
  if (!w) return [];
  const ids = [];
  for (const e of w.seq) {
    if (e.type === 'tab') ids.push(e.tab.id);
    else if (data.items[e.uid]) ids.push(...data.items[e.uid].tabs.map((t) => t.id));
  }
  return ids;
}

function perfNums(kind, id) {
  let mem = 0, cpu = 0, memKnown = false, cpuKnown = false;
  for (const tid of tabIdsFor(kind, id)) {
    const p = perf.tabs[tid];
    if (!p) continue;
    if (p.mem != null) { mem += p.mem; memKnown = true; }
    if (p.cpu != null) { cpu += p.cpu; cpuKnown = true; }
  }
  return { mem: memKnown ? mem : null, cpu: cpuKnown ? cpu : null };
}

// a tab over the alert threshold, and anything holding such a tab
const alarmBytes = () => settings.memAlertMb * 1048576;
function tabAlarmed(id) {
  const p = perf.tabs[id];
  return !!(settings.memAlert && p && p.mem != null && p.mem >= alarmBytes());
}
function alarmed(kind, id) {
  if (!settings.memAlert) return false;
  if (tabIdsFor(kind, id).some(tabAlarmed)) return true;
  // a group also pulses for a heavy tab in a group nested inside it, so it can be found while folded
  if (kind !== 'g' || !data) return false;
  const it = Object.values(data.items).find((x) => x.live && x.live.id === id);
  return !!it && childGroupsOf(it.uid, it.live.windowId).some((uid) => {
    const child = data.items[uid];
    return child && child.live && alarmed('g', child.live.id);
  });
}

// memory ("0.12G"), plus CPU ("3%") in fast mode; the memory part pulses when over the alert,
// and shows even with memory switched off, so a heavy tab is never hidden
function perfParts(kind, id) {
  if (kind === 't' && data && data.tabById[id] && data.tabById[id].discarded) return [];
  const n = perfNums(kind, id);
  const alarm = alarmed(kind, id);
  const parts = [];
  if (n.mem != null && (settings.showMem || alarm)) {
    parts.push(alarm ? el('span', 'alarm', fmtMem(n.mem)) : fmtMem(n.mem));
  }
  // a single quiet tab gets no 0%, windows and groups always show it
  if (ui.perf && n.cpu != null && !(kind === 't' && n.cpu < 0.5)) parts.push(fmtCpu(n.cpu));
  return parts.flatMap((p, i) => (i ? [' ', p] : [p]));
}

// memory at the right edge of a tab row
function perfSpan(kind, id) {
  const sp = el('span', 'perfval');
  sp.dataset.pk = kind;
  sp.dataset.pid = String(id);
  sp.append(...perfParts(kind, id));
  return sp;
}

// the counter of a window or group, with memory appended: "16t/2g/0.3G"
function countSpan(kind, id, counts, extra = '') {
  const sp = el('span', 'rowcount perfcount');
  sp.dataset.pk = kind;
  sp.dataset.pid = String(id);
  sp.dataset.base = counterBase(counts);
  sp.dataset.extra = extra;
  fillCount(sp);
  return sp;
}
function fillCount(sp) {
  const parts = perfParts(sp.dataset.pk, Number(sp.dataset.pid));
  const base = sp.dataset.base;
  sp.replaceChildren(base, base && parts.length ? '/' : '', ...parts, sp.dataset.extra);
}

// updates the numbers in place, so hovering or dragging is never interrupted
function paintPerf() {
  for (const sp of document.querySelectorAll('.perfval')) {
    const kind = sp.dataset.pk, id = Number(sp.dataset.pid);
    sp.replaceChildren(...perfParts(kind, id));
    const row = sp.closest('.tab');
    if (row && row.dataset.tip != null) {
      const n = perfNums(kind, id);
      const lines = [row.dataset.tip];
      const tab = data && data.tabById[id];
      if (tab && tab.discarded) lines.push('Sleeping, uses no memory');
      else if (n.mem != null) {
        lines.push('Memory ' + fmtMem(n.mem) + (ui.perf && n.cpu != null ? ' · CPU ' + fmtCpu(n.cpu) : '') +
          (tabAlarmed(id) ? ' · over the ' + fmtMem(alarmBytes()) + ' alert' : ''));
      }
      row.title = lines.join('\n');
    }
  }
  for (const sp of document.querySelectorAll('.perfcount')) fillCount(sp);

  paintFoot();
}

// ---- the line at the very bottom: counts, the computer's memory, the tabs' share of it, and,
// with the speedometer on, the load ----
const gb = (b) => { const g = b / 1073741824; return g < 10 ? String(Math.round(g * 10) / 10) : String(Math.round(g)); };
// the computer's memory is read now and then (at most every 30 s), only while the panel is open
async function freshRam() {
  if (perf.ramBusy || document.hidden || (perf.ram && Date.now() - perf.ram.at < 30000)) return;
  perf.ramBusy = true;
  try {
    const m = await chrome.system.memory.getInfo();
    perf.ram = { total: m.capacity, used: m.capacity - m.availableCapacity, at: Date.now() };
    paintFoot();
  } catch (e) { /* not available */ } finally { perf.ramBusy = false; }
}
function paintFoot() {
  const box = $('stats');
  if (!data) return;
  if (ui.bookmarks) {
    box.textContent = bm.tree ? 'Bookmarks ' + bmCount(bm.tree) : '';
    box.title = '';
    return;
  }
  if (ui.audio) {
    box.textContent = `Tabs with sound ${Object.keys(sound.found).length} · through the panel ${Object.values(sound.state.tabs).filter((x) => x.routed).length}`;
    box.title = '';
    return;
  }
  const liveN = Object.values(data.items).filter((x) => x.live).length;
  const tabsN = data.windows.reduce((n, w) => n + w.tabCount, 0);
  const parts = [`Windows ${data.windows.length}`, `Groups ${liveN}`, `Tabs ${tabsN}`];
  const tips = [];
  if (perf.ram) {
    parts.push(`RAM ${gb(perf.ram.used)} of ${gb(perf.ram.total)}G`);
    tips.push('RAM: memory in use on the whole computer, of all it has.');
    let tabMem = 0, known = false;
    for (const v of Object.values(perf.tabs)) if (v.mem != null) { tabMem += v.mem; known = true; }
    if (known) {
      parts.push(`tabs ${Math.round(tabMem / perf.ram.total * 100)}%`);
      tips.push('tabs: the share of that memory the open tabs take.');
    }
  }
  if (ui.perf && perf.sys) {
    let tabCpu = 0;
    for (const v of Object.values(perf.tabs)) tabCpu += v.cpu || 0;
    if (perf.sys.cpu != null) parts.push(`CPU ${Math.round(perf.sys.cpu)}%`);
    parts.push(`tabs CPU ${fmtCpu(tabCpu || 0)}`);
    tips.push('CPU: the load of the whole computer; tabs CPU: the part the open tabs take.');
  }
  box.textContent = parts.join(' · ');
  box.title = tips.join('\n');
  freshRam();
}

async function pollSystem() {
  try {
    const info = await chrome.system.cpu.getInfo();
    let busy = 0, total = 0;
    for (const p of info.processors) { busy += p.usage.total - p.usage.idle; total += p.usage.total; }
    const prev = perf.cpuPrev;
    perf.cpuPrev = { busy, total };
    const cpu = prev && total > prev.total ? ((busy - prev.busy) / (total - prev.total)) * 100 : null;
    const mem = await chrome.system.memory.getInfo();
    perf.sys = { cpu, total: mem.capacity, used: mem.capacity - mem.availableCapacity };
  } catch (e) { perf.sys = null; }
}

// runs inside the page: an estimate of the whole tab's memory, plus how long the main thread
// was busy with long tasks. Pictures are counted from the sizes the browser already knows
// (nothing is decoded or drawn); the count of a page is kept and only redone when its number
// of pictures or elements changed.
function readPageLoad() {
  const st = (window.__tgpLoad ||= { busy: 0, last: performance.now(), on: false });
  if (!st.on) {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) st.busy += e.duration;
      }).observe({ type: 'longtask', buffered: false });
      st.on = true;
    } catch (e) { /* long task timing not available here */ }
  }
  const now = performance.now();
  const span = now - st.last;
  const busy = st.busy;
  st.busy = 0;
  st.last = now;
  const m = performance.memory;
  const heap = m ? m.totalJSHeapSize : 0;
  const nodes = document.getElementsByTagName('*').length;
  const imgs = document.images.length;
  const canv = document.getElementsByTagName('canvas').length;
  const vids = document.getElementsByTagName('video').length;
  const c = window.__tgpMem;
  let media;
  if (c && c.nodes === nodes && c.imgs === imgs && c.canv === canv && c.vids === vids && !vids && now - c.at < 600000) media = c.media;
  else {
    media = 0;
    const seen = new Set();
    for (const i of document.images) {
      if (!i.naturalWidth || seen.has(i.currentSrc || i.src)) continue;
      seen.add(i.currentSrc || i.src);
      media += i.naturalWidth * i.naturalHeight * 4;
    }
    for (const cv of document.getElementsByTagName('canvas')) media += cv.width * cv.height * 4;
    // a playing video keeps a few decoded frames
    for (const v of document.getElementsByTagName('video')) media += v.videoWidth * v.videoHeight * 12;
    window.__tgpMem = { nodes, imgs, canv, vids, media, at: now };
  }
  // what a page process takes before any page, plus about a kilobyte for each element
  const BASE = 32 * 1048576;
  const mem = m ? BASE + heap + media + nodes * 1024 : null;
  return { heap: mem, busy, span, observing: st.on };
}

async function pollTabs() {
  if (perf.busy) return;
  perf.busy = true;
  try {
    const tabs = await chrome.tabs.query({});
    const next = {};
    for (const t of tabs) if (t.discarded) next[t.id] = { mem: 0, cpu: null };
    const now = Date.now();
    // a tab left alone (not looked at, not playing) is read now and then; until then it keeps
    // its last reading
    const idle = (t) => !t.active && !t.audible && t.lastAccessed && now - t.lastAccessed > IDLE_MS;
    const live = tabs.filter((t) => {
      if (t.discarded || !/^https?:/.test(t.url || '')) return false;
      const was = perf.tabs[t.id];
      if (was && was.at && idle(t) && now - was.at < (ui.perf ? 60000 : IDLE_EVERY_MS)) { next[t.id] = was; return false; }
      return true;
    });
    for (let i = 0; i < live.length; i += 6) {
      if (document.hidden) return;
      await Promise.all(live.slice(i, i + 6).map(async (t) => {
        try {
          const [r] = await visitPage({ tabId: t.id }, readPageLoad);
          const v = r && r.result;
          if (!v) return;
          // a page's scripts run on one core, so the busy share is divided by the core count
          const cpu = v.observing && v.span > 1000 && perf.tabs[t.id] !== undefined
            ? Math.min(100, (v.busy / v.span) * 100) / perf.cores
            : null;
          next[t.id] = { mem: v.heap, cpu, at: Date.now() };
        } catch (e) { /* protected or busy page */ }
      }));
    }
    perf.tabs = next;
  } finally {
    perf.busy = false;
  }
}

async function perfTick() {
  if (document.hidden) return;
  if (ui.perf) await pollSystem();
  await pollTabs();
  paintPerf();
}

// readings run only while something needs them: shown memory, the alert, or fast mode
const measuring = () => settings.showMem || settings.memAlert || ui.perf;

function startPerf() {
  stopPerf();
  if (document.hidden || !measuring()) return;
  perfTick();
  perf.timer = setInterval(perfTick, ui.perf ? FAST_MS : SLOW_MS);
}

function stopPerf() {
  clearInterval(perf.timer);
  perf.timer = null;
}

// the speedometer: fast readings and CPU on, or back to the slow memory readings
async function setPerf(on, save = true) {
  ui.perf = on;
  $('perfBtn').setAttribute('aria-pressed', String(on));
  $('perfBtn').title = on ? 'The load is shown, read every 5 s: press to hide it' : 'Show the load: CPU of the computer and of the tabs, every 5 s';
  if (!on) { perf.sys = null; perf.cpuPrev = null; }
  if (save) await chrome.storage.local.set({ perf: on });
  startPerf();
  paintPerf();
}

$('perfBtn').onclick = () => setPerf(!ui.perf);
