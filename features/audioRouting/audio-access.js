// asks once for the microphone, only so Chrome lists output devices by name, then closes
chrome.storage.local.get('zoom').then(({ zoom }) => { if (zoom) document.documentElement.style.fontSize = zoom + 'px'; });
document.getElementById('allow').onclick = async () => {
  const msg = document.getElementById('msg');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of s.getTracks()) t.stop();
    // the panel reads the devices again at once, names and all
    chrome.runtime.sendMessage({ type: 'devicesAllowed' }).catch(() => {});
    msg.textContent = 'Done. The device list in the panel now shows names. This window closes by itself.';
    setTimeout(() => window.close(), 1500);
  } catch (e) {
    msg.textContent = 'Not allowed. On a Mac, Chrome may also need the microphone in System Settings › Privacy & Security.';
  }
};
