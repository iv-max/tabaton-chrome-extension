// Scroll icons on hover, in the Settings window: with the pointer on Speed (or the speed being
// picked) the words "Scroll icons on hover" give way to a strip of icons from the open tabs (and
// the open groups' names) running at the chosen speed, so a change shows at once.

let iscDemoItems = null;
async function iscDemoPart() {
  if (!iscDemoItems) {
    const [tabs, groups] = await Promise.all([chrome.tabs.query({}).catch(() => []), chrome.tabGroups.query({}).catch(() => [])]);
    const seen = new Set();
    const icons = [];
    for (const t of tabs) {
      let host = '';
      try { host = new URL(t.url || '').hostname; } catch (e) { continue; }
      if (!host || seen.has(host)) continue;
      seen.add(host);
      icons.push({ url: t.url });
    }
    const named = groups.filter((g) => g.title).slice(0, 2).map((g) => ({ group: g }));
    iscDemoItems = [...icons.sort(() => Math.random() - 0.5).slice(0, 14), ...named].sort(() => Math.random() - 0.5);
  }
  const part = el('span', 'iscpart');
  // few sites open: they come round again, so there is always something to run
  let list = iscDemoItems;
  while (list.length && list.length < 16) list = list.concat(iscDemoItems);
  for (const it of list) {
    if (it.group) {
      const color = COLORS[it.group.color] || COLORS.grey;
      const pill = el('span', 'iscg' + (needsDarkText(color) ? ' dark' : ''), it.group.title);
      pill.style.background = color;
      part.append(pill);
      continue;
    }
    const img = el('img');
    img.src = chrome.runtime.getURL('/_favicon/') + '?size=16&pageUrl=' + encodeURIComponent(it.url);
    img.alt = '';
    part.append(img);
  }
  return part;
}

const iscSpeedSel = $('setIconScrollSpeed');
const iscWords = $('setIconScroll').closest('label').querySelector('span');
let iscOver = false;
let iscDemoOn = null;

async function iscDemo() {
  if (iscSpeedSel.disabled) return;
  if (!iscDemoOn) {
    const w = iscWords.offsetWidth;
    const strip = el('span', 'iscstrip iscdemo');
    strip.style.width = w + 'px';
    const track = el('span', 'isctrack');
    strip.append(track);
    iscWords.hidden = true;
    iscWords.after(strip);
    iscDemoOn = { strip, track, part: null };
    const part = await iscDemoPart();
    if (!iscDemoOn || iscDemoOn.strip !== strip) return;
    iscDemoOn.part = part;
    track.append(part);
  }
  if (iscDemoOn.part) iscRoll(iscDemoOn.strip, iscDemoOn.track, iscDemoOn.part, iscSpeedSel.value);
}
function iscDemoStop() {
  if (iscOver || document.activeElement === iscSpeedSel || !iscDemoOn) return;
  for (const a of iscDemoOn.track.getAnimations()) a.cancel();
  iscDemoOn.strip.remove();
  iscDemoOn = null;
  iscWords.hidden = false;
}

const iscSpeedBox = iscSpeedSel.closest('label');
iscSpeedBox.addEventListener('mouseenter', () => { iscOver = true; iscDemo(); });
iscSpeedBox.addEventListener('mouseleave', () => { iscOver = false; setTimeout(iscDemoStop, 0); });
iscSpeedSel.addEventListener('focus', iscDemo);
iscSpeedSel.addEventListener('blur', () => setTimeout(iscDemoStop, 0));
iscSpeedSel.addEventListener('change', iscDemo);
