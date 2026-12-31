// All status requests use the founder's session. Only the current tab can opt
// into desktop notifications. No third-party service or persistent token.
const labels = {
  normal: 'Below warning level',
  warning: 'Storage warning · 300 MB reached',
  critical: 'Storage critical · 400 MB reached',
  unknown: 'Storage status unavailable'
};
const instructions = {
  normal: '',
  warning: 'Check that the next archive sync frees space.',
  critical: 'Check archive transfers now. Uploads may pause at 450 MB.',
  unknown: 'Refresh Reports to check your session and the image buffer.'
};
const mb = bytes => (bytes / 1e6).toLocaleString('en-US', {maximumFractionDigits: 6});
export function storageView(data) {
  const known = Number.isSafeInteger(data?.used) && data.used >= 0 &&
    Number.isSafeInteger(data.cap) && data.cap > 0 &&
    ['normal','warning','critical'].includes(data.level);
  const level = known ? data.level : 'unknown';
  const amount = known ? mb(data.used) + ' / ' + mb(data.cap) + ' MB' : '';
  return {level, amount, title: labels[level], advice: instructions[level]};
}

export function watchStorage(api) {
  const banner = document.createElement('aside');
  banner.id = 'storage-alert';
  banner.hidden = true;
  banner.setAttribute('role','alert');
  document.querySelector('main').before(banner);
  let stopped = false, sequence = 0, desktop = false, previous = 'normal';
  let activeNotice;
  function show(data) {
    const {level, amount, title, advice} = storageView(data);
    const message = [title,amount,advice].filter(Boolean).join(' · ');
    if (banner.dataset.message !== message) {
      banner.dataset.message = message;
      banner.dataset.level = level;
      banner.hidden = level === 'normal';
      banner.replaceChildren();
      if (!banner.hidden) {
        const link = document.createElement('a');
        link.href = '#reports';
        link.textContent = 'View reports';
        const heading = document.createElement('strong');
        heading.textContent = title;
        banner.append(heading, ' ', amount, ' ', advice, ' ', link);
      }
    }
    const panel = document.querySelector('#storage-panel');
    if (panel) {
      panel.dataset.level = level;
      panel.querySelector('output').textContent = [title, amount].filter(Boolean).join(' · ');
      const bar = panel.querySelector('progress');
      bar.hidden = !amount;
      if (amount) { bar.max = data.cap; bar.value = data.used; }
    }
    if (level === 'unknown') return;
    if (level !== previous) {
      activeNotice?.close();
      if (desktop && (level === 'critical' || (level === 'warning' && previous === 'normal'))) {
        try {
          activeNotice = new Notification('NMR · ' + title, {body: advice, tag:'nmr-storage'});
        } catch {
          desktop = false;
          const button = panel?.querySelector('button');
          if (button) unavailable(button, panel);
        }
      }
      previous = level;
    }
  }
  function updateButton(button) {
    button.textContent = desktop ? 'Turn off tab notifications' : 'Enable tab notifications';
    button.setAttribute('aria-pressed', String(desktop));
  }
  function unavailable(button, panel) {
    button.hidden = true;
    panel.querySelector('small').textContent = 'Device notifications unavailable. The on-page alert stays active.';
  }
  function mount(panel, data) {
    if (stopped) return;
    ++sequence;
    show(data);
    const button = panel.querySelector('button');
    button.hidden = !window.Notification || Notification.permission === 'denied';
    updateButton(button);
    button.onclick = async () => {
      if (desktop) {
        desktop = false;
        activeNotice?.close();
      } else {
        try {
          const permission = await Notification.requestPermission();
          if (stopped) return;
          desktop = permission === 'granted';
        } catch { desktop = false; }
        if (!desktop) {
          unavailable(button, panel);
        } else {
          previous = 'normal';
          refresh();
        }
      }
      updateButton(button);
    };
  }
  async function refresh() {
    if (stopped || (document.hidden && !desktop)) return;
    const ticket = ++sequence;
    let data;
    try { data = await api('admin/storage?usage=only'); } catch { data = null; }
    if (!stopped && ticket === sequence) show(data);
  }
  function onVisible() { if (!document.hidden) refresh(); }
  const timer = setInterval(refresh, 60_000);
  document.addEventListener('visibilitychange', onVisible);
  if (location.hash !== '#reports') refresh();
  return {mount, stop() {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    activeNotice?.close();
    banner.remove();
  }};
}
