// Installed only in the Android client's main SleepIsle document.
({ home, running }) => {
  if (window !== top || location.origin + location.pathname !== home) return;
  const update = () => {
    const ball = document.getElementById('appBall');
    const label = running ? '关闭悬浮球' : '开启悬浮球';
    ball.setAttribute('aria-label', label);
    ball.title = label;
    ball.dataset.active = String(running);
  };
  if (document.getElementById('appBall')) return update();
  const nav = document.querySelector('.shell > .site-nav');
  const brand = document.querySelector('.brand-row > .brand');
  const appearance = document.getElementById('appearanceToggle');
  if (!nav || !brand || !appearance || !document.getElementById('accountTools')) return;

  const style = document.createElement('style');
  style.textContent = `
    #mealResult .meal-head {gap:8px}
    #appMealWindow {display:inline-flex;align-items:center;justify-content:center;flex:none;
      text-decoration:none;color:var(--isle-green);min-height:44px;padding:0 12px;margin-left:auto;
      font-size:14px;border-radius:10px;background:var(--sleep-mint)}
    #appHeader {display:flex;align-items:center;justify-content:space-between;gap:4px;
      position:relative;min-height:60px;padding:6px 0 2px}
    #appHeader .brand {padding:0;gap:10px;min-width:0}
    #appHeader .brand img {width:36px;height:36px;flex:none}
    #appHeader .brand p {display:none}
    #appHeader .brand h1 {font-size:20px;line-height:1.3;white-space:nowrap;margin:0;letter-spacing:.01em}
    #appActions {display:flex;align-items:center;gap:0;flex:none;margin-right:-9px}
    #appActions > :is(a,button) {display:grid;place-items:center;width:44px;height:44px;
      background:transparent;color:var(--ink);border:0;border-radius:14px;padding:0;
      text-decoration:none;-webkit-tap-highlight-color:transparent;position:relative}
    #appActions > :is(a,button):active,#appActions [aria-expanded=true] {background:var(--surface)}
    #appActions svg {width:22px;height:22px}
    #appBall[data-active=true] svg {color:#388264}
    #appBall[data-active=true]::after {content:'';position:absolute;width:8px;height:8px;right:7px;
      top:7px;border-radius:50%;background:#36a36e;box-shadow:0 0 0 2px var(--paper)}
    #appMenu {position:absolute;right:0;top:calc(100% - 2px);z-index:60;min-height:0;width:178px;
      display:flex;align-items:stretch;flex-direction:column;gap:0;padding:6px;
      border-radius:16px;border:1px solid var(--line);background:var(--paper);box-shadow:0 8px 28px #14291e20}
    #appMenu .site-tools {display:contents}
    #appMenu .appearance {width:auto;order:-1}
    #appMenu :is(.back-blog,.appearance-toggle,.site-admin-link) {width:100%;display:flex;
      align-items:center;justify-content:flex-start;letter-spacing:0;gap:10px;min-height:44px;
      color:var(--ink);font-size:14px;padding:0 12px;border-radius:10px}
    #appMenu .site-admin-options {position:static;box-shadow:none;border:0;padding:0 0 0 12px;min-width:0}
    #appMenu :is(a,button,summary) {-webkit-tap-highlight-color:transparent}
    #appMenu :is(a,button,summary):active {background:var(--surface)}
    #appMenu .site-admin-link::after {margin-left:auto}
    #appMenu #appearanceToggle::after {content:'跟随系统'}
    :root[data-color-mode=light] #appMenu #appearanceToggle::after {content:'浅色模式'}
    :root[data-color-mode=dark] #appMenu #appearanceToggle::after {content:'深色模式'}
    #appHeader + .brand-row {display:block;padding:0 0 8px}
    #appHeader + .brand-row #accountTools {justify-content:flex-start}
    #appHeader + .brand-row #archiveStatus {flex:1}
    @media(max-width:350px){
      #appHeader .brand {gap:7px}
      #appHeader .brand img {width:32px;height:32px}
      #appHeader .brand h1 {font-size:18px}
    }
  `;
  const header = document.createElement('header');
  header.id = 'appHeader';
  const actions = document.createElement('div');
  actions.id = 'appActions';
  actions.innerHTML = `
    <a href="${home}.android-action/import" title="截图导入" aria-label="截图导入">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12.5 4H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-5M3.5 17l4-4a2 2 0 0 1 3 0l2.5 2.5 1.6-1.6a2 2 0 0 1 2.8 0l3.4 3.4M18.5 2.5v6m-3-3h6"/>
        <circle cx="8.4" cy="8.8" r="1.35" fill="currentColor" stroke="none"/>
      </svg>
    </a>
    <a id="appBall" href="${home}.android-action/ball">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.6" fill="currentColor" stroke="none"/>
      </svg>
    </a>
    <button type="button" aria-label="更多" aria-controls="appMenu" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>
      </svg>
    </button>`;
  document.head.append(style);
  const content = document.getElementById('content');
  const addMealWindow = () => {
    const bag = content?.querySelector('#mealResult .update-bag');
    if (!bag || document.getElementById('appMealWindow') ||
        !content.querySelector('#mealResult .meal-items tbody tr td:nth-child(5)')) return;
    const pin = document.createElement('a');
    pin.href = home + '.android-action/meal';
    pin.id = 'appMealWindow';
    pin.textContent = '浮窗';
    pin.setAttribute('aria-label', '打开配餐浮窗');
    bag.before(pin);
  };
  if (content) {
    new MutationObserver(addMealWindow).observe(content, {childList:true});
    addMealWindow();
  }
  nav.before(header);
  nav.id = 'appMenu';
  nav.hidden = true;
  nav.querySelector('.back-blog svg path')?.setAttribute('d','M5 12v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5M10 14l9-9M12 5h7v7');
  header.append(brand, actions, nav);
  const toggle = actions.querySelector('button');
  function show(open) {
    nav.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) nav.querySelectorAll('details').forEach(item => { item.open = false; });
  }
  toggle.onclick = () => show(nav.hidden);
  document.addEventListener('click', event => {
    if (!nav.hidden && !toggle.contains(event.target) &&
        (!nav.contains(event.target) || event.target.closest('a, #manageCalendar'))) show(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !nav.hidden) { show(false); toggle.focus(); }
  });
  update();
}
