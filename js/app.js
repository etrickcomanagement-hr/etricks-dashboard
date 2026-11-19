/* Landing page, portal sign-in, application shell and router. */
(() => {
  'use strict';
  const E = window.Etricks;
  const { html } = E;
  const app = document.getElementById('app');
  const loadedScripts = new Set();
  // Marketplaces that have a logo in /img/depts/<slug>.svg; any other department keeps the coloured dot.
  const LOGOS = new Set(['ebay', 'tiktok', 'etsy', 'walmart', 'shopify', 'amazon']);
  let routeHandler = null;

  // The page carries a version (changes with every deploy) so cached files are never stale.
  const V = document.documentElement.dataset.v || 'dev';
  // Scripts added this way download at the same time but run in the order they were added (async = false).
  const loadScript = (src, moduleId) => new Promise((resolve) => {
    if (loadedScripts.has(src)) return resolve();
    const s = document.createElement('script');
    s.src = `${src}?v=${V}`;
    s.async = false;
    if (moduleId) s.dataset.module = moduleId;
    s.onload = () => { loadedScripts.add(src); resolve(); };
    s.onerror = () => resolve(); // a module without screens
    document.head.append(s);
  });

  // ---------------- the website access password ----------------
  function showGate() {
    document.title = E.settings.companyName || 'eTricks';
    E.mount(app, html`<div class="landing"><main><div class="hero gate">${E.logo(true)}
      <h1>This website is private</h1>
      <p class="muted">Enter the access password to continue.</p>
      <form id="gateForm" class="gatebox"><input type="password" name="password" placeholder="Access password" autocomplete="current-password" required autofocus>
        <button class="btn primary">Continue</button><div class="gateerr" id="gateErr" hidden></div></form></div></main></div>`);
    const form = E.$('#gateForm', app);
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = E.$('button', form); const err = E.$('#gateErr', app);
      btn.disabled = true; err.hidden = true;
      try { await E.post('/api/gate', { password: form.elements.password.value }); boot(); } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; form.elements.password.select(); }
    };
  }

  // ---------------- landing ----------------
  async function showLanding() {
    document.title = `${E.settings.companyName || 'eTricks'} Hub`;
    const depts = await (showLanding.prefetch || E.get('/api/public/departments'));
    showLanding.prefetch = null;
    E.mount(app, html`<div class="landing">
      <header><span></span><span class="row" style="gap:8px"><button class="btn" data-portal="ops">Operations portal</button><button class="btn" data-portal="admin">Admin portal</button></span></header>
      <main>
        <div class="hero">${E.logo(true)}
          <h1>Welcome to the ${E.settings.companyName || 'eTricks'} Hub</h1>
          <p>Choose your department and portal to continue. Every department has a head, team leaders with their own teams, and team members. Everybody checks in and out; each person sees only what belongs to their team.</p>
        </div>
        <div class="dept-grid">${depts.map((d) => html`<div class="dept-card" style="--c:${d.color}">
          <h3>${LOGOS.has(d.slug) ? html`<span class="dept-logo"><img src="/img/depts/${d.slug}.svg" alt=""></span>` : html`<span class="dot"></span>`}<span>${d.name}</span></h3>
          <div class="btns">
            <button class="btn primary" data-portal="hod" data-dept="${d.id}"><span>Head of Department Portal</span><span>→</span></button>
            <button class="btn" data-portal="leader" data-dept="${d.id}"><span>Team Leader Portal</span><span>→</span></button>
            <button class="btn" data-portal="member" data-dept="${d.id}"><span>Team Member Portal</span><span>→</span></button>
            <button class="btn client-btn" data-portal="client" data-dept="${d.id}"><span>Client Portal</span><span>→</span></button>
          </div></div>`)}</div>
      </main>
      <footer>${E.settings.companyName || 'eTricks'} internal system. Authorised staff only. All activity is logged.</footer></div>`);
    E.actions(app, {});
    app.onclick = (e) => {
      const btn = e.target.closest('[data-portal]');
      if (!btn) return;
      openLogin(btn.dataset.portal, depts.find((d) => String(d.id) === btn.dataset.dept));
    };
  }

  function openLogin(portal, dept) {
    const titles = { client: `Client Portal - ${dept?.name}`, admin: 'Admin portal', ops: 'Operations portal', hod: `Head of Department Portal - ${dept?.name}`, leader: `Team Leader Portal - ${dept?.name}`, member: `Team Member Portal - ${dept?.name}` };
    const who = { hod: 'Your password was set by the admin.', leader: 'Your password was set by your head of department.', ops: 'The password of the Operations portal is set by the admin.' };
    const finish = async (close) => { close(); await boot(); };

    if (portal === 'client') {
      E.modal({
        title: titles.client, submit: 'Sign in',
        body: html`<div class="form">${E.field({ name: 'username', label: 'Client ID', required: true, full: true, attrs: 'autocomplete="username" autocapitalize="off" spellcheck="false"', help: 'The ID and password you received from eTricks.' })}
          ${E.field({ name: 'password', label: 'Password', type: 'password', required: true, full: true, attrs: 'autocomplete="current-password"' })}</div>`,
        onSubmit: async (v, { close }) => {
          await E.post('/api/auth/login', { portal: 'client', departmentId: dept.id, username: v.username, password: v.password });
          await finish(close);
        },
      });
      return;
    }

    if (portal !== 'member') {
      E.modal({
        title: titles[portal], submit: 'Sign in',
        body: html`<div class="form">${E.field({ name: 'password', label: 'Password', type: 'password', required: true, full: true, help: who[portal] || '', attrs: 'autocomplete="current-password"' })}</div>`,
        onSubmit: async (v, { close }) => {
          await E.post('/api/auth/login', { portal, departmentId: dept?.id, password: v.password });
          await finish(close);
        },
      });
      return;
    }

    // Member: step 1 department password -> step 2 pick name + personal PIN (same modal, two steps)
    let password = '';
    let step = 1;
    E.modal({
      title: titles.member, submit: 'Continue',
      body: html`<div class="form">${E.field({ name: 'password', label: 'Team password', type: 'password', required: true, full: true, help: 'The password of your team. Ask your team leader if you do not have it.' })}</div>`,
      onSubmit: async (v, { form, close }) => {
        if (step === 1) {
          const found = await E.post('/api/auth/members', { departmentId: dept.id, password: v.password });
          password = v.password;
          step = 2;
          E.$('h3', form).textContent = `${found.team.name} - ${dept.name}`;
          E.mount(E.$('.mbody', form), html`<div class="form">${E.field({ name: 'employeeId', label: 'Your name', type: 'select', required: true, full: true,
            options: [{ value: '', label: 'Select your name…' }, ...found.members.map((n) => ({ value: n.id, label: `${n.name} (${n.empCode})` }))] })}
            ${E.field({ name: 'pin', label: 'Your personal PIN', type: 'password', required: true, full: true, attrs: 'inputmode="numeric" autocomplete="off"', help: 'The 6-digit PIN your team leader gave you (the PIN is yours alone).' })}</div>`);
          E.$('.btn.primary', form).textContent = 'Sign in';
          E.$('select', form).focus();
          return;
        }
        await E.post('/api/auth/login', { portal: 'member', departmentId: dept.id, password, employeeId: Number(v.employeeId), pin: v.pin });
        await finish(close);
      },
    });
  }

  // ---------------- shell ----------------
  const GROUP_ORDER = ['', 'My work', 'People', 'Operations', 'Clients', 'Insights', 'Administration'];
  const ROLE_NAME = { admin: 'Admin', hod: 'Head of Department', leader: 'Team Leader', member: 'Team Member', client: 'Client' };
  // A page's group may depend on who is looking (personal pages are 'My work' for leaders and heads, ungrouped for members).
  const groupOf = (p) => (typeof p.group === 'function' ? p.group(E.user.role) : p.group);

  // ---------------- notifications (bell) ----------------
  let notifTimer = null;
  let notifLastId = null;
  let notifItems = [];
  // ---------------- full backup: the admin is reminded on every page until it is downloaded ----------------
  let backupTimer = null;
  async function pollBackupBar() {
    const el = E.$('#backupBar');
    if (!el) return;
    try {
      if (!E.user || E.user.role !== 'admin') { el.hidden = true; el.innerHTML = ''; return; }
      const a = (await E.get('/api/backups/summary')).alert;
      if (!a) { el.hidden = true; el.innerHTML = ''; return; }
      const days = `${a.daysLeft} day${a.daysLeft === 1 ? '' : 's'}`;
      const what = a.count > 1 ? `${a.count} full backups are waiting to be downloaded` : 'Your full backup is ready';
      el.hidden = false;
      E.mount(el, html`<div class="backupbar ${a.daysLeft <= 1 ? 'urgent' : ''}"><span>💾 <b>${what}.</b> Download ${a.count > 1 ? 'them' : 'it'} before ${E.fmt.date(a.expiresAt)} (${days} left). If you do not, ${a.count > 1 ? 'they are' : 'it is'} deleted automatically.</span><a class="btn sm primary" href="#/settings">Download now</a></div>`);
    } catch { /* offline or signed out: try again */ }
  }
  E.refreshBackupBar = pollBackupBar;
  const startBackupBar = () => { clearInterval(backupTimer); backupTimer = null; if (E.user && E.user.role === 'admin') { pollBackupBar(); backupTimer = setInterval(pollBackupBar, 10 * 60e3); } };

  const stopNotifications = () => { clearInterval(notifTimer); notifTimer = null; notifLastId = null; notifItems = []; stopAlerts(); clearInterval(backupTimer); backupTimer = null; };

  const ago = (iso) => {
    const s = Math.max(1, Math.round((Date.now() - new Date(iso)) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return E.fmt.date(new Date(iso).toLocaleDateString('en-CA'));
  };

  function paintBell(unread) {
    for (const el of E.$$('.bell-count')) { el.textContent = unread > 99 ? '99+' : unread; el.hidden = !unread; }
    document.title = document.title.replace(/^\(\d+\+?\) /, '');
    if (unread) document.title = `(${unread}) ${document.title}`;
  }

  async function pollNotifications() {
    if (document.hidden && notifLastId !== null) return;
    if (!E.shouldPoll()) return;
    try {
      const d = await E.get('/api/notifications?limit=30');
      const fresh = notifLastId === null ? [] : d.items.filter((n) => n.id > notifLastId && !n.readAt);
      for (const n of fresh.slice(0, 3).reverse()) E.toast(`🔔 ${n.title}`);
      if (fresh.length) {
        if (!document.hidden) beep();
        // Without server push (e.g. plain http), still show a system pop-up while the tab is open in the background.
        if (document.hidden && !push.active && 'Notification' in window && Notification.permission === 'granted') {
          for (const n of fresh.slice(0, 3)) {
            try { const p = new Notification(n.title, { body: n.body || '', icon: '/img/icon-192.png', tag: `etricks-${n.id}` }); p.onclick = () => { window.focus(); goLink(n.link); p.close(); }; } catch { /* not supported here */ }
          }
        }
      }
      notifLastId = Math.max(notifLastId ?? 0, d.items[0]?.id ?? 0);
      notifItems = d.items;
      paintBell(d.unread);
    } catch { /* offline or signed out: try again next time */ }
  }


  // ---------------- push: system pop-ups on this phone / computer ----------------
  const push = { active: false };
  const goLink = (link) => { if (!link) return; if (location.hash === link) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = link; };
  const pushSupported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const keyToBytes = (b64) => { const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  const bytesToKey = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

  async function swRegistration() {
    if (!window.isSecureContext || !('serviceWorker' in navigator)) return null;
    await navigator.serviceWorker.register('/sw.js');
    return navigator.serviceWorker.ready;
  }

  // Makes sure this browser is subscribed and that the server knows who it belongs to.
  async function syncPush() {
    push.active = false;
    if (!pushSupported() || Notification.permission !== 'granted') return false;
    try {
      const reg = await swRegistration();
      const { key } = await E.get('/api/push/key');
      let sub = await reg.pushManager.getSubscription();
      if (sub && sub.options.applicationServerKey && bytesToKey(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) });
      await E.post('/api/push/subscribe', { subscription: sub.toJSON() });
      push.active = true;
    } catch (e) { console.warn('[push]', e.message); }
    return push.active;
  }

  // On sign-out the device stops receiving this person's notifications (important on shared computers).
  async function dropPushFromServer() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) await E.post('/api/push/unsubscribe', { endpoint: sub.endpoint });
    } catch { /* nothing to remove */ }
    push.active = false;
  }

  async function enablePush() {
    if (!pushSupported()) throw new Error('This browser or address cannot show pop-up notifications');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings, then try again.');
    if (!(await syncPush())) throw new Error('Could not turn on notifications on this device');
  }

  async function disablePush() {
    await dropPushFromServer();
    const reg = await navigator.serviceWorker?.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  }

  function pushState() {
    if (!window.isSecureContext) return 'insecure';
    if (!pushSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    return push.active ? 'on' : 'off';
  }

  // urgent = three higher, louder beeps (a client alert); otherwise one soft beep
  function beep(urgent = false) {
    try {
      const ctx = (beep.ctx ||= new (window.AudioContext || window.webkitAudioContext)());
      const pulses = urgent === true ? 3 : 1;
      for (let i = 0; i < pulses; i++) {
        const t0 = ctx.currentTime + i * 0.42;
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = urgent === true ? 'square' : 'sine'; o.frequency.value = urgent === true ? 1040 : 880;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(urgent === true ? 0.22 : 0.15, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
        o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.4);
      }
    } catch { /* sound is optional */ }
  }
  E.beep = beep;

  // ---------------- client alerts: a loud, always-visible warning ----------------
  // Staff: a client is waiting for an answer. Client: eTricks sent an urgent alert. Checked every few seconds.
  let alertTimer = null;
  let alertSeen = '';
  const onPage = (id) => location.hash === `#/${id}`;
  function renderAlertBar(info) {
    const el = E.$('#alertBar');
    if (!el) return;
    document.title = document.title.replace(/^🚨 /, '');
    if (!info) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    E.mount(el, html`<div class="alertbar"><span>🚨 <b>${info.text}</b></span><a class="btn sm primary" href="${info.link}">${info.cta}</a></div>`);
    document.title = `🚨 ${document.title}`;
  }
  function setNavBadge(page, n) {
    const a = E.$(`.nav a[data-page="${page}"]`);
    if (!a) return;
    let b = E.$('.navbadge', a);
    if (!n) { b?.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'navbadge'; a.append(b); }
    b.textContent = n;
  }
  async function pollAlerts() {
    try {
      if (!E.user || !E.shouldPoll()) return;
      if (E.user.role === 'client') {
        const s = await E.get('/api/portal/summary');
        setNavBadge('portal-alerts', s.alert); setNavBadge('portal-chat', s.inquiry);
        renderAlertBar(s.alert ? { text: 'eTricks sent you an urgent alert. Please open it now.', link: '#/portal-alerts', cta: 'Open the alert' } : null);
        const sig = `c${s.alert}`;
        if (s.alert && sig !== alertSeen && !onPage('portal-alerts')) beep(true);
        alertSeen = sig;
        return;
      }
      const s = await E.get('/api/client-alerts/summary');
      setNavBadge('client-alerts', s.alerts); setNavBadge('client-chat', s.inquiries);
      const names = s.items.map((i) => i.username).join(', ');
      renderAlertBar(s.alerts ? { text: `${s.alerts} client alert${s.alerts === 1 ? '' : 's'} waiting for an immediate reply: ${names}`, link: '#/client-alerts', cta: 'Answer now' } : null);
      const sig = s.items.map((i) => `${i.clientId}:${i.since}`).join('|');
      if (s.alerts && sig !== alertSeen) { beep(true); E.toast(`🚨 Client alert: ${names}`, 'bad'); }
      alertSeen = sig;
    } catch { /* offline or signed out: try again */ }
  }
  let alertTick = 0;
  const startAlerts = () => { clearInterval(alertTimer); alertSeen = ''; if (E.enabled.has('clients')) { pollAlerts(); alertTimer = setInterval(() => { if (!document.hidden || ++alertTick % 4 === 0) pollAlerts(); }, 6000); } };
  const stopAlerts = () => { clearInterval(alertTimer); alertTimer = null; alertSeen = ''; renderAlertBar(null); };

  function pushStatusHtml() {
    const s = pushState();
    const text = {
      on: 'Pop-up notifications are ON for this device, even when eTricks is closed.',
      off: 'Turn on pop-ups to get notified on this device, like a messaging app, even when eTricks is closed.',
      blocked: 'Notifications are blocked for this site. Allow them in your browser settings (lock icon next to the address), then come back here.',
      insecure: 'Pop-ups on a phone need a secure (https) address. Ask your admin to set up HTTPS. On this computer you can use http://localhost:3000.',
      unsupported: 'This browser cannot show pop-ups. On iPhone: tap Share, then "Add to Home Screen", and open eTricks from the new icon.',
    }[s];
    return html`<div class="pushbox ${s}"><span>${text}</span>
      <div class="row">${s === 'off' ? html`<button type="button" class="btn sm primary" data-act="push-on">Turn on</button>` : ''}
      ${s === 'on' ? html`<button type="button" class="btn sm" data-act="push-test">Send test</button><button type="button" class="btn sm" data-act="push-off">Turn off</button>` : ''}</div></div>`;
  }

  function renderPushBanner() {
    const el = E.$('#pushBanner');
    if (!el) return;
    const show = pushState() === 'off' && Notification.permission === 'default' && !lsGet('etx-push-dismissed');
    if (!show) { el.innerHTML = ''; return; }
    E.mount(el, html`<div class="push-banner"><span>🔔 Get pop-up alerts on this device, even when eTricks is closed.</span>
      <span class="row"><button class="btn sm primary" id="pushOn">Turn on</button><button class="btn sm" id="pushLater">Not now</button></span></div>`);
    E.$('#pushOn').onclick = async () => { try { await enablePush(); E.toast('Notifications are on'); } catch (ex) { E.toast(ex.message, 'bad'); } renderPushBanner(); };
    E.$('#pushLater').onclick = () => { lsSet('etx-push-dismissed', '1'); renderPushBanner(); };
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'push' && notifTimer) pollNotifications();
      if (e.data?.type === 'open') goLink(e.data.link);
    });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && notifTimer) pollNotifications(); });

  function openNotifications() {
    const body = () => html`${pushStatusHtml()}${list()}`;
    const list = () => (notifItems.length
      ? html`<div class="notifs">${notifItems.map((n, i) => html`<button type="button" class="notif ${n.readAt ? '' : 'unread'}" data-act="open" data-id="${i}">
          <b>${n.title}</b>${n.body ? html`<span>${n.body}</span>` : ''}<small>${ago(n.createdAt)}</small></button>`)}</div>`
      : html`<div class="empty">No notifications yet.</div>`);
    const { form, close } = E.modal({ title: 'Notifications', cancel: 'Close', body: body() });
    const markAll = document.createElement('button');
    markAll.type = 'button'; markAll.className = 'btn'; markAll.textContent = 'Mark all as read';
    markAll.onclick = async () => { await E.post('/api/notifications/read', { all: true }); await pollNotifications(); E.mount(E.$('.mbody', form), body()); };
    E.$('.foot', form).prepend(markAll);
    const redraw = () => { E.mount(E.$('.mbody', form), body()); renderPushBanner(); };
    E.actions(form, {
      'push-on': async () => { try { await enablePush(); E.toast('Notifications are on'); } catch (ex) { E.toast(ex.message, 'bad'); } redraw(); },
      'push-off': async () => { await disablePush(); E.toast('Notifications are off for this device'); redraw(); },
      'push-test': async () => { await E.post('/api/push/test'); E.toast('Test sent. It should pop up in a moment.'); setTimeout(pollNotifications, 1500); },
      open: async (i) => {
        const n = notifItems[Number(i)];
        if (!n.readAt) { await E.post('/api/notifications/read', { ids: [n.id] }); pollNotifications(); }
        close();
        goLink(n.link);
      },
    });
  }

  function visiblePages() {
    return E.pages
      .filter((p) => p.roles.includes(E.user.role) && (!p.module || E.enabled.has(p.module)))
      .map((p) => ({ ...p, group: groupOf(p) }))
      .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.order - b.order);
  }

  function showShell() {
    const pages = visiblePages();
    const u = E.user;
    const place = [u.departmentName, u.role === 'member' || u.role === 'leader' ? u.teamName : null].filter(Boolean).join(' · ');
    let lastGroup = null;
    const nav = pages.map((p) => {
      const head = p.group && p.group !== lastGroup ? html`<div class="grp">${p.group}</div>` : '';
      lastGroup = p.group;
      return html`${head}<a href="#/${p.id}" data-page="${p.id}"><span class="ico">${p.icon}</span>${p.title}</a>`;
    });
    E.mount(app, html`<div class="shell">
      <aside class="side" id="side">
        ${E.logo()}
        <div class="who ${u.role === 'admin' && !u.ops ? 'has-photo' : ''}">${u.role === 'admin' && !u.ops ? html`<img class="avatar" src="/img/admin.jpg" alt="">` : ''}<div><span class="muted">${u.ops ? 'Admin powers' : ROLE_NAME[u.role]}${place ? ` · ${place}` : ''}</span><b>${u.role === 'client' ? u.username : u.name || u.label}</b></div></div>
        <button class="btn bell" id="bell" type="button">🔔 Notifications <span class="bell-count" hidden></span></button>
        <nav class="nav">${nav}</nav>
        <div class="spacer"></div>
        <button class="btn" id="logout">Sign out</button>
      </aside>
      <div>
        <div class="topbar"><button class="btn sm" id="burger" aria-label="Menu">☰</button>${E.logo()}<button class="btn sm bell" id="bell2" type="button" aria-label="Notifications">🔔<span class="bell-count" hidden></span></button></div>
        <div id="netBar" hidden></div>
        <div id="alertBar" hidden></div>
        <div id="backupBar" hidden></div>
        <div id="pushBanner"></div>
        <main class="main" id="view"></main>
      </div></div>`);
    E.$('#logout').onclick = async () => { await dropPushFromServer(); await E.post('/api/auth/logout').catch(() => {}); E.user = null; location.hash = ''; boot(); };
    E.$('#burger').onclick = () => E.$('#side').classList.toggle('open');
    E.$('#bell').onclick = openNotifications;
    E.$('#bell2').onclick = openNotifications;
    E.net.listeners = [(poor) => { const el = E.$('#netBar'); if (!el) return; el.hidden = !poor; if (poor) E.mount(el, html`<div class="netbar">⚠ The connection is weak or the server is busy. Retrying by itself…</div>`); }];
    stopNotifications();
    pollNotifications();
    swRegistration().then(syncPush).catch(() => {}).finally(renderPushBanner);
    notifTimer = setInterval(pollNotifications, 30000);
    startAlerts();
    startBackupBar();
    E.$('#side').onclick = (e) => { if (e.target.closest('a')) E.$('#side').classList.remove('open'); };

    const go = async () => {
      const id = location.hash.replace(/^#\//, '').split('?')[0] || pages[0]?.id;
      const page = pages.find((p) => p.id === id) || pages[0];
      if (!page) { E.mount(E.$('#view'), html`<div class="empty">No pages are available for your role.</div>`); return; }
      E.$$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page.id));
      document.title = `${page.title} - ${E.settings.companyName || 'eTricks'}`;
      const view = E.$('#view');
      view._acts = {}; // drop click handlers from the previous page
      E.mount(view, E.skeleton());
      try { await page.render(view); } catch (ex) {
        if (!ex.network) E.report(ex.message, `page ${page.id}`);
        E.mount(view, html`<div class="error"><b>${ex.network ? 'The connection was lost.' : 'This screen could not be shown.'}</b> ${ex.message}<div style="margin-top:10px"><button class="btn primary" id="retryPage">Try again</button></div></div>`);
        const b = E.$('#retryPage'); if (b) b.onclick = () => go();
      }
    };
    if (routeHandler) window.removeEventListener('hashchange', routeHandler);
    routeHandler = go;
    window.addEventListener('hashchange', go);
    go();
  }

  // ---------------- boot ----------------
  async function boot() {
    try {
      showLanding.prefetch = E.get('/api/public/departments').catch(() => null); // started now, used only if nobody is signed in
      const me = await E.get('/api/auth/me');
      const user = me.user;
      E.user = user;
      if (me.companyName !== undefined) E.settings.companyName = me.companyName;
      else E.settings.companyName = (await E.get('/api/public/settings')).companyName; // older server
      if (!user && me.gate && me.gate.required && !me.gate.passed) { stopNotifications(); app.onclick = null; showLanding.prefetch = null; showGate(); return; }
      if (!user) { stopNotifications(); app.onclick = null; if (!(await showLanding.prefetch)) showLanding.prefetch = null; await showLanding(); return; }

      const [mods, settings] = me.modules && me.settings ? [me.modules, me.settings] : await Promise.all([E.get('/api/modules'), E.get('/api/settings')]);
      Object.assign(E.settings, settings);
      E.enabled = new Set(mods.filter((m) => m.enabled).map((m) => m.id));
      E.modules = mods;
      await Promise.all(mods.filter((x) => x.enabled && x.ui).map((m) => loadScript(m.ui, m.id)));
      app.onclick = null;
      showShell();
    } catch (ex) {
      const unreachable = ex.network || [502, 503, 504].includes(ex.status) || /Failed to fetch|NetworkError|Load failed/i.test(ex.message);
      if (!unreachable) E.report(ex.message, 'start-up');
      E.mount(app, html`<div class="boot"><div class="card" style="max-width:520px;margin:16px">
        <h3>${unreachable ? 'Cannot reach the server' : 'Something went wrong'}</h3>
        <p>${unreachable ? 'The website is running, but the server behind it did not answer. Please try again in a minute.' : ex.message}</p>
        ${unreachable ? html`<p class="muted small">For the administrator: check that the backend service is running (its /api/health page answers) and that the backend address in vercel.json is correct. (${ex.message})</p>` : ''}
        <button class="btn primary" id="retry">Try again</button></div></div>`);
      E.$('#retry').onclick = () => location.reload();
    }
  }
  E.boot = boot;
  boot();
})();
