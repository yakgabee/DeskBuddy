// Calendar tab: upcoming events from iCloud (or calendar links), via server.py.
(() => {
  const $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ERRORS = {
    not_set_up: 'Connect your iCloud calendar: run <code>./setup-pi.sh</code>. It asks for your Apple ID and an app-specific password.',
    not_installed: 'Calendar support isn\'t installed yet. Run <code>./setup-pi.sh</code>.',
    auth: 'iCloud didn\'t accept the login. Check your Apple ID and app-specific password with <code>./setup-pi.sh</code>.',
    unreachable: 'Can\'t reach your calendar right now. Trying again soon.',
    no_server: 'Start DeskBuddy with <code>kiosk.sh</code> to see your calendar.',
  };
  let events = [];
  let error = null;

  const at = s => new Date(s);                       // "2026-11-12T09:00" = local time
  const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const time = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });


  // ---------- Two parts: a calendar grid (left) and the chosen day's events (right) ----------
  let selected = null;   // dayKey of the day being shown (today by default)
  const WEEKS = 3;       // this week and the next two (the calendar covers the next 14 days)

  function onDay(e, d) {   // does the event happen on day d? (all-day and multi-day events too)
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()), end = new Date(start.getTime() + 864e5);
    return at(e.start) < end && (e.allDay ? at(e.end) > start : at(e.end) > start || dayKey(at(e.start)) === dayKey(d));
  }

  function grid(upcoming, now) {
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());   // Sunday
    const days = Array.from({ length: WEEKS * 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
    const months = [...new Set(days.map(d => d.toLocaleDateString('en-US', { month: 'long' })))];
    const head = `${months.join(' / ')} <span>${days[days.length - 1].getFullYear()}</span>`;
    const cells = days.map(d => {
      const key = dayKey(d), past = d < new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const evs = past ? [] : upcoming.filter(e => onDay(e, d));
      const dots = evs.slice(0, 3).map(e => `<i style="background:${esc(e.color || '#fff')}"></i>`).join('') + (evs.length > 3 ? '<i class="more"></i>' : '');
      return `<button class="cal-day ${key === dayKey(now) ? 'today' : ''} ${key === selected ? 'sel' : ''} ${past ? 'past' : ''} ${evs.length ? 'has' : ''}"
        data-day="${key}" data-date="${d.toISOString()}" ${past ? 'disabled' : ''}>
        <span class="num">${d.getDate()}</span><span class="dots">${dots}</span></button>`;
    }).join('');
    return `<div class="card cal-grid">
      <div class="cal-month">${head}</div>
      <div class="cal-week">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-days">${cells}</div>
    </div>`;
  }

  function dayList(upcoming, now) {
    const day = selectedDate || now;
    const evs = upcoming.filter(e => onDay(e, day));
    const title = dayKey(day) === dayKey(now) ? 'Today'
      : dayKey(day) === dayKey(new Date(Date.now() + 864e5)) ? 'Tomorrow'
      : day.toLocaleDateString('en-US', { weekday: 'long' });
    const items = evs.map(e => {
      const s = at(e.start), en = at(e.end), live = !e.allDay && s <= now && en > now;
      const when = e.allDay ? 'All day' : `${time(s)} – ${time(en)}`;
      return `<div class="cal-ev ${live ? 'now' : ''}" style="--ev-color:${esc(e.color || '#ffffff')}">
        <span class="cal-ev-bar"></span>
        <span class="cal-ev-main">
          <b>${esc(e.title)}</b>
          <small>${esc(when)}${e.location ? ` · ${esc(e.location)}` : ''}</small>
        </span>
        ${live ? '<span class="cal-now">Now</span>' : `<span class="cal-ev-cal">${esc(e.calendar || '')}</span>`}
      </div>`;
    }).join('');
    return `<div class="cal-dayview">
      <div class="cal-dayhead"><b>${title}</b><span>${day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</span>
        <em>${evs.length ? `${evs.length} event${evs.length === 1 ? '' : 's'}` : ''}</em></div>
      <div class="cal-evs">${items || '<p class="cal-free">Nothing planned.</p>'}</div>
    </div>`;
  }

  let selectedDate = null;
  function render() {
    const now = new Date();
    if (error) {
      $('agenda').innerHTML = `<p class="ts-empty card">${ERRORS[error] || ERRORS.unreachable}</p>`;
      $('cal-meta').textContent = '';
      $('tab-calendar').textContent = '';
      announce(null);
      return;
    }
    if (!selected || (selectedDate && selectedDate < new Date(now.getFullYear(), now.getMonth(), now.getDate()))) {
      selected = dayKey(now); selectedDate = null;           // back to today (also after midnight)
    }
    const upcoming = events.filter(e => e.allDay ? at(e.end) > now || dayKey(at(e.start)) === dayKey(now) : at(e.end) > now);
    $('agenda').innerHTML = `<div class="cal-layout">${grid(upcoming, now)}${dayList(upcoming, now)}</div>`;
    const todayLeft = upcoming.filter(e => onDay(e, now)).length;
    $('tab-calendar').textContent = todayLeft || '';
    $('cal-meta').textContent = todayLeft ? `${todayLeft} today` : 'Nothing else today';
    // Next thing for the home screen: what's on now, or the next timed event today/tomorrow.
    const next = upcoming.find(e => !e.allDay && at(e.end) > now && at(e.start) - now < 36 * 3600e3)
      || upcoming.find(e => e.allDay && dayKey(at(e.start)) === dayKey(now));
    announce(next ? {
      title: next.title,
      when: next.allDay ? 'Today' : at(next.start) <= now ? 'Now'
        : dayKey(at(next.start)) === dayKey(now) ? time(at(next.start)) : `Tomorrow ${time(at(next.start))}`,
    } : null);
  }

  $('agenda').addEventListener('click', e => {
    const b = e.target.closest('.cal-day');
    if (!b || b.disabled) return;
    selected = b.dataset.day;
    selectedDate = new Date(b.dataset.date);
    render();
  });
  // Coming back to the tab starts on today again.
  window.addEventListener('deskbuddy:tab', e => { if (e.detail === 'calendar') { selected = null; selectedDate = null; render(); } });

  let announced = '';
  function announce(info) {
    const key = JSON.stringify(info);
    if (key === announced) return;
    announced = key;
    window.dispatchEvent(new CustomEvent('deskbuddy:nextevent', { detail: info }));
  }

  async function load(force) {
    try {
      const r = await fetch('/api/calendar' + (force ? '?refresh=1' : ''), { cache: 'no-store' });
      if (r.status === 404) { error = 'no_server'; return render(); }
      const d = await r.json();
      if (d.error) {
        // Keep showing the events we have if it's just a connection blip.
        if (!(d.error === 'unreachable' && events.length)) { error = d.error; events = []; }
      } else {
        error = null;
        events = d.events || [];
      }
    } catch (e) {
      if (!events.length) error = 'no_server';
    }
    render();
  }

  $('cal-refresh').onclick = async () => {
    $('cal-refresh').disabled = true;
    $('cal-refresh').textContent = 'Refreshing…';
    await load(true);
    $('cal-refresh').textContent = 'Updated ✓';
    setTimeout(() => { $('cal-refresh').disabled = false; $('cal-refresh').textContent = 'Refresh'; }, 1500);
  };
  load();
  setInterval(load, 5 * 60 * 1000);
  setInterval(render, 60 * 1000); // keep "Now" and the next event current
})();
