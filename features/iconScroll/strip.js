// Scroll icons on hover, the part the panel and the Settings window share: the speeds and the
// strip that runs. A strip holds one part; when the part does not fit, a copy follows it and the
// two run left, round and round, by a transform alone.

const ISC_SPEED = [5, 9, 16, 28]; // letters (em) a second; Settings › Speed 1–4, 2 is normal

// returns the running animation (none when all of it fits and it stays still); it runs at the
// chosen speed, and its playback rate can slow it down from there
function iscRoll(strip, track, part, speed) {
  for (const a of track.getAnimations()) a.cancel();
  while (track.children.length > 1) track.lastChild.remove();
  part.classList.remove('loop');
  strip.classList.remove('run');
  // all of it fits: it stays still
  if (part.offsetWidth <= strip.clientWidth) return null;
  // running: both ends fade, and the first icon starts just past the fade
  strip.classList.add('run');
  part.classList.add('loop');
  track.append(part.cloneNode(true));
  const dist = part.offsetWidth;
  const v = ISC_SPEED[(Number(speed) || 2) - 1] || ISC_SPEED[1];
  const px = v * parseFloat(getComputedStyle(strip).fontSize);
  return track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dist}px)` }],
    { duration: (dist / px) * 1000, iterations: Infinity });
}
