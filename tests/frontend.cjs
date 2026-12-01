// Isolated DOM tests. See PERFORMANCE.md for the temporary jsdom setup.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {JSDOM} = require(process.env.JSDOM_PATH || 'jsdom');
const root = resolve(__dirname, '..');
const read = name => readFileSync(resolve(root, name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(width = 1280) {
    // No resources option: external scripts, images, styles and frames never load.
    const dom = new JSDOM(read('index.html'), {url: 'https://test.invalid/', runScripts: 'outside-only'});
    const w = dom.window, d = w.document;
    await new Promise(resolve => d.addEventListener('DOMContentLoaded', resolve, {once: true}));
    let hidden = false, id = 0;
    const timers = new Map(), frames = new Map(), requests = [], errors = [];
    Object.defineProperty(d, 'hidden', {get: () => hidden});
    Object.defineProperty(d.documentElement, 'clientWidth', {value: width});
    Object.defineProperty(d.documentElement, 'clientHeight', {value: 900});
    d.querySelectorAll('.window').forEach(el => { el.style.display = 'none'; });
    w.setTimeout = (fn, delay) => { timers.set(++id, {fn, delay}); return id; };
    w.clearTimeout = key => timers.delete(key);
    w.setInterval = () => { throw Error('Unexpected perpetual interval'); };
    w.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
    w.cancelAnimationFrame = key => frames.delete(key);
    w.AbortController = AbortController;
    w.AbortSignal = AbortSignal;
    w.fetch = async (url, options) => {
        requests.push({url, ...options});
        return {ok: true, json: async () => ({total: 10})};
    };
    w.console.error = (...args) => errors.push(args);
    w.addEventListener('error', e => { errors.push(e.error); e.preventDefault(); });
    w.SAY_HI_ENDPOINT = 'https://counter.invalid/';
    w.eval(read('scripts.js'));
    w.eval(read('hello.js'));
    d.dispatchEvent(new w.Event('DOMContentLoaded'));
    const click = selector => { const el = d.querySelector(selector); assert.ok(el, selector); el.click(); return el; };
    const visibility = async value => {
        hidden = value; d.dispatchEvent(new w.Event('visibilitychange')); await settle();
    };
    return {dom, w, d, timers, frames, requests, errors, click, visibility};
}

for (const width of [1280, 390]) test(`window lifecycle and navigation at ${width}px`, async () => {
    const f = await fixture(width);
    const {d, click, dom, errors} = f;
    try {
        click('.start-button'); assert.equal(d.querySelector('.start-menu').style.display, 'flex');
        click('.start-menu [data-window="projects"]');
        for (const name of ['readyProjects', 'installProjects']) {
            click(`#projectsWindow [data-window="${name}"]`);
            assert.equal(d.getElementById(`${name}Window`).style.display, 'block');
        }
        for (let i = 0; i < 15; i++) {
            click('.desktop [data-window="projects"]');
            const win = d.getElementById('projectsWindow');
            click('#projectsWindow .max-btn'); assert.ok(win.classList.contains('maximized'));
            click('#projectsWindow .max-btn'); assert.ok(!win.classList.contains('maximized'));
            click('#projectsWindow .min-btn'); assert.equal(win.style.display, 'none');
            click('.taskbar-button[data-window-id="projectsWindow"]'); assert.equal(win.style.display, 'block');
            assert.equal(d.querySelectorAll('.taskbar-button[data-window-id="projectsWindow"]').length, 1);
            click('#projectsWindow .close-btn');
        }
        click('.desktop [data-window="about"]');
        const tabs = d.querySelectorAll('#aboutWindow .window-body a[href^="#"]');
        tabs[0].dispatchEvent(new f.w.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
        assert.equal(d.activeElement, tabs[1]); assert.ok(tabs[1].classList.contains('active'));
        click('.desktop [data-window="social"]');
        click('#ieWindow .close-btn'); click('.desktop [data-window="social"]');
        assert.equal(d.querySelectorAll('#ieWindow').length, 1);
        assert.equal(d.querySelectorAll('.taskbar-button[data-window-id="ieWindow"]').length, 1);
        const frame = d.querySelector('#gameWindow iframe');
        assert.equal(frame.getAttribute('src'), null);
        click('.desktop [data-window="game"]');
        assert.equal(frame.getAttribute('src'), '/game/game.html');
        click('#gameWindow .close-btn'); click('.desktop [data-window="game"]');
        assert.equal(d.querySelector('#gameWindow iframe'), frame);
        assert.equal(frame.hasAttribute('data-src'), false);
        assert.deepEqual(errors, []);
    } finally { dom.window.close(); }
});

test('a [data-window] control added after setup still opens its window', async () => {
    // The open handler is delegated on document, so controls created later (and any
    // control left unbound by a setup failure) still work instead of doing nothing.
    const f = await fixture();
    const {d, w, errors} = f;
    try {
        const late = d.createElement('a');
        late.href = '#';
        late.setAttribute('data-window', 'projects');
        d.querySelector('.desktop').appendChild(late);
        let prevented = null;
        // Registered after the site's own document listener, so it observes the
        // default action after the site has had its say.
        d.addEventListener('click', e => { prevented = e.defaultPrevented; });
        late.click();
        assert.equal(d.getElementById('projectsWindow').style.display, 'block');
        assert.equal(prevented, true);
        assert.deepEqual(errors, []);
    } finally { w.close(); }
});

test('window stacking never climbs into the footer band', async () => {
    // The taskbar is z 1000 and the start menu z 999. Focus used to add one forever,
    // so a long session eventually painted a window over the start menu.
    const f = await fixture();
    const {d, w} = f;
    try {
        f.click('.desktop [data-window="about"]');
        d.getElementById('aboutWindow').style.zIndex = '1200';
        f.click('.desktop [data-window="projects"]');
        const projects = d.getElementById('projectsWindow');
        assert.equal(projects.style.display, 'block');
        assert.ok(Number(projects.style.zIndex) < 999, `projects z ${projects.style.zIndex}`);
        const all = [...d.querySelectorAll('.window')].map(el => Number(el.style.zIndex) || 0);
        assert.ok(Math.max(...all) < 999, `highest window z ${Math.max(...all)}`);
    } finally { w.close(); }
});

test('About listeners stay constant across reopen; minute clock stops when hidden', async () => {
    const f = await fixture();
    try {
        const tab = f.d.querySelector('#aboutWindow .window-body a');
        let added = 0;
        const add = tab.addEventListener.bind(tab);
        tab.addEventListener = (...args) => { added++; return add(...args); };
        for (let i = 0; i < 20; i++) { f.click('.desktop [data-window="about"]'); f.click('#aboutWindow .close-btn'); }
        assert.equal(added, 0);
        assert.equal(f.timers.size, 1);
        assert.ok([...f.timers.values()][0].delay <= 60000);
        await f.visibility(true); assert.equal(f.timers.size, 0);
        await f.visibility(false); assert.equal(f.timers.size, 1);
        assert.equal(f.requests.length, 0);
    } finally { f.dom.window.close(); }
});

test('drag events coalesce into one frame and release preserves final position', async () => {
    const f = await fixture();
    try {
        f.click('.desktop [data-window="about"]');
        const win = f.d.getElementById('aboutWindow');
        win.querySelector('.title-bar').dispatchEvent(new f.w.MouseEvent('mousedown', {bubbles: true, clientX: 10, clientY: 10}));
        for (let i = 0; i < 100; i++) f.d.dispatchEvent(new f.w.MouseEvent('mousemove', {bubbles: true, cancelable: true, clientX: i + 10, clientY: i + 10}));
        assert.equal(f.frames.size, 1);
        f.d.dispatchEvent(new f.w.MouseEvent('mouseup', {bubbles: true}));
        assert.equal(f.frames.size, 0);
        assert.equal(win.style.left, '99px'); assert.equal(win.style.top, '99px');
    } finally { f.dom.window.close(); }
});

test('counter has no hidden work, serializes reads/writes and never retries ambiguous writes', async () => {
    const f = await fixture();
    try {
        const {w, d, click, timers, requests} = f;
        assert.equal(requests.length, 0);
        let finishRead;
        w.fetch = (url, opts) => {
            requests.push({url, ...opts});
            return new Promise(resolve => { finishRead = () => resolve({ok: true, json: async () => ({total: 10})}); });
        };
        click('.desktop [data-window="hi"]'); await settle();
        click('#hiButton'); assert.equal(requests.length, 1);
        finishRead(); await settle();
        assert.equal(d.getElementById('hiTotal').textContent, '10');
        assert.equal(d.getElementById('hiStatus').textContent, '');
        assert.ok([...timers.values()].some(t => t.delay === 30000));
        let rejectWrite;
        w.fetch = (url, opts) => {
            requests.push({url, ...opts});
            return new Promise((_, reject) => { rejectWrite = reject; });
        };
        click('#hiButton'); click('#hiButton');
        assert.equal(requests.filter(r => r.method === 'POST').length, 1);
        rejectWrite(Error('Connection lost')); await settle();
        assert.ok(d.getElementById('hiButton').disabled);
        assert.match(d.getElementById('hiStatus').textContent, /could not be confirmed/);
        assert.equal(d.getElementById('hiTotal').textContent, '10');
        click('#hiWindow .close-btn'); await settle();
        assert.equal(timers.size, 1); // Only the visible-page clock remains.
        await f.visibility(true); assert.equal(timers.size, 0);
        assert.equal(requests.filter(r => r.method === 'POST').length, 1);
    } finally { f.dom.window.close(); }
});

test('hiding counter aborts pending GET and reopening reconnects', async () => {
    const f = await fixture();
    try {
        let signal;
        f.w.fetch = (_, options) => {
            signal = options.signal;
            return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('Aborted'))));
        };
        f.click('.desktop [data-window="hi"]'); await settle();
        f.click('#hiWindow .min-btn'); await settle();
        assert.equal(signal.aborted, true);
        f.w.fetch = async () => ({ok: true, json: async () => ({total: 12})});
        f.click('.taskbar-button[data-window-id="hiWindow"]'); await settle();
        assert.equal(f.d.getElementById('hiTotal').textContent, '12');
        assert.equal(f.d.getElementById('hiButton').disabled, false);
    } finally { f.dom.window.close(); }
});

test('counter validates totals and only confirms a successful write', async () => {
    const f = await fixture();
    try {
        f.click('.desktop [data-window="hi"]'); await settle();
        f.w.fetch = async () => ({ok: true, json: async () => ({total: 11})});
        f.click('#hiButton'); await settle();
        assert.equal(f.d.getElementById('hiTotal').textContent, '11');
        assert.match(f.d.getElementById('hiStatus').textContent, /Hello received/);
        f.w.fetch = async () => ({ok: true, json: async () => ({total: -1})});
        const poll = [...f.timers].find(([, t]) => t.delay === 30000);
        f.timers.delete(poll[0]); poll[1].fn(); await settle();
        assert.equal(f.d.getElementById('hiTotal').textContent, '11');
        assert.equal(f.d.getElementById('hiButton').disabled, true);
        assert.match(f.d.getElementById('hiStatus').textContent, /Cannot connect/);
        await f.visibility(true);
        assert.equal(f.timers.size, 0);
    } finally { f.dom.window.close(); }
});

test('crypto requests deduplicate and failed requests release their timeout', async () => {
    const f = await fixture();
    try {
        let reject, calls = 0;
        f.w.fetch = () => { calls++; return new Promise((_, fail) => { reject = fail; }); };
        f.w.fetchCryptoPrices(); f.w.fetchCryptoPrices(); f.w.fetchCryptoPrices();
        assert.equal(calls, 1);
        reject(Error('Offline')); await settle();
        assert.equal(f.timers.size, 1); // Only clock.
        assert.match(f.d.getElementById('cryptoPrices').textContent, /Offline/);
        f.w.fetch = async () => ({ok: true, json: async () => ([
            {symbol: 'btc', name: 'Bitcoin', current_price: 123, price_change_percentage_24h: 2}
        ])});
        await f.w.fetchCryptoPrices();
        assert.match(f.d.getElementById('cryptoPrices').textContent, /Bitcoin/);
    } finally { f.dom.window.close(); }
});

test('markets window lists five coins and five stocks, and switches between them', async () => {
    // CoinGecko's market-cap list over-fetches, then drops stablecoins: USDT and USDC
    // sitting at $1.00 would otherwise take two of the five rows.
    const f = await fixture();
    try {
        const coins = [
            {symbol: 'usdt', name: 'Tether', current_price: 0.9994, price_change_percentage_24h: -0.04},
            {symbol: 'btc', name: 'Bitcoin', current_price: 59038, price_change_percentage_24h: -0.36},
            {symbol: 'usdc', name: 'USDC', current_price: 0.9995, price_change_percentage_24h: -0.02},
            {symbol: 'eth', name: 'Ethereum', current_price: 1654.8, price_change_percentage_24h: 1.34},
            {symbol: 'bnb', name: 'BNB', current_price: 552.45, price_change_percentage_24h: 0.79},
            {symbol: 'sol', name: 'Solana', current_price: 78.2, price_change_percentage_24h: 2.1},
            {symbol: 'xrp', name: 'XRP', current_price: 1.02, price_change_percentage_24h: -1.2},
            {symbol: 'doge', name: 'Dogecoin', current_price: 0.0001234, price_change_percentage_24h: 0.5}
        ];
        const stocks = Object.fromEntries(['AAPL', 'AMZN', 'GOOGL', 'MSFT', 'NVDA']
            .map((symbol, index) => [symbol, {symbol, close: String(100 + index), percent_change: String(index)}]));
        // The keyless scanner replies out of order, as {s: 'NASDAQ:NVDA', d: [price, change]}.
        const scanner = {data: ['GOOGL', 'NVDA', 'AAPL', 'MSFT', 'AMZN']
            .map((symbol, index) => ({s: `NASDAQ:${symbol}`, d: [200 + index, index - 2]}))};
        f.w.fetch = async (url, options = {}) => {
            f.requests.push({url, ...options});
            if (url.includes('coingecko')) return {ok: true, json: async () => coins};
            if (url.includes('scanner.tradingview.com')) return {ok: true, json: async () => scanner};
            return {ok: true, json: async () => stocks};
        };

        f.click('.desktop [data-window="crypto"]'); await settle();
        const rowsIn = id => [...f.d.querySelectorAll(`#${id} .quote-row`)];
        assert.equal(rowsIn('cryptoPrices').length, 5);
        assert.deepEqual(rowsIn('cryptoPrices').map(r => r.querySelector('strong').textContent),
            ['BTC', 'ETH', 'BNB', 'SOL', 'XRP']);
        assert.equal(rowsIn('cryptoPrices')[0].querySelector('.quote-price').textContent, '$59,038');
        assert.match(rowsIn('cryptoPrices')[0].querySelector('.price-down').textContent, /-0.36% 24h/);
        assert.match(f.requests[0].url, /coins\/markets.*order=market_cap_desc/);

        f.click('#cryptoWindow .market-tabs a[href="#stocksPanel"]'); await settle();
        assert.equal(f.d.getElementById('stocksPanel').hidden, false);
        assert.equal(f.d.getElementById('cryptoPanel').hidden, true);
        assert.equal(f.d.querySelector('#cryptoWindow [aria-controls="stocksPanel"]').getAttribute('aria-selected'), 'true');
        // No key configured: the keyless scanner still fills the tab, in configured order.
        assert.deepEqual(rowsIn('stockPrices').map(r => r.querySelector('strong').textContent),
            ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL']);
        assert.equal(rowsIn('stockPrices')[0].querySelector('.quote-price').textContent, '$201.00');
        assert.match(rowsIn('stockPrices')[0].querySelector('.price-down').textContent, /-1.00% today/);
        const scannerRequest = f.requests.find(request => request.url.includes('scanner.tradingview.com'));
        assert.equal(scannerRequest.method, 'POST');
        assert.match(scannerRequest.body, /NASDAQ:NVDA/);
        assert.match(f.d.getElementById('marketStatus').textContent, /TradingView/);
        // The reminder to upgrade to the documented feed lives under the list.
        assert.match(f.d.querySelector('#stocksPanel .market-note-stocks').textContent, /Twelve Data/);

        // A configured key switches the same five symbols to Twelve Data.
        f.w.STOCK_API_KEY = 'test-key';
        f.w.localStorage.removeItem('lastFetchTime:stocks');
        await settle();
        await f.w.fetchStockPrices();
        assert.deepEqual(rowsIn('stockPrices').map(r => r.querySelector('strong').textContent),
            ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL']);
        assert.match(f.requests.at(-1).url, /quote\?symbol=NVDA,MSFT,AAPL,AMZN,GOOGL&apikey=test-key/);
        assert.match(f.d.getElementById('marketStatus').textContent, /Twelve Data/);

        f.click('#cryptoWindow .market-tabs a[href="#cryptoPanel"]');
        assert.equal(f.d.getElementById('cryptoPanel').hidden, false);
        // Prices already on screen survive a tab round-trip.
        assert.equal(rowsIn('cryptoPrices').length, 5);

        // Nothing re-requests prices that are already on screen: not a tab switch, not a
        // second click on the desktop icon (which only raises the open window).
        const loaded = f.requests.length;
        f.click('#cryptoWindow .market-tabs a[href="#stocksPanel"]');
        f.click('#cryptoWindow .market-tabs a[href="#cryptoPanel"]');
        f.click('.desktop [data-window="crypto"]');
        await settle();
        assert.equal(f.requests.length, loaded, 'tab switches and icon re-clicks reuse the prices on screen');

        // Refresh inside the cooldown reports the wait without a "Refreshing..." flash.
        f.w.localStorage.setItem('lastFetchTime:crypto', String(Date.now()));
        const status = f.d.getElementById('marketStatus');
        const seen = [];
        const watcher = new f.w.MutationObserver(() => seen.push(status.textContent));
        watcher.observe(status, {childList: true, characterData: true, subtree: true});
        f.click('#cryptoWindow .refresh-btn');
        await settle();
        watcher.disconnect();
        assert.equal(f.requests.length, loaded, 'the cooldown refuses the request');
        assert.match(status.textContent, /try again in \d+s/);
        assert.ok(!seen.includes('Refreshing...'), 'no Refreshing... flash when the cooldown refuses');
    } finally { f.dom.window.close(); }
});

test('start menu keeps every shortcut in one two-column grid above Shut Down', async () => {
    const f = await fixture();
    try {
        const menu = f.d.querySelector('.start-menu');
        const columns = menu.querySelector('.start-menu-columns');
        assert.ok(columns, 'shortcut grid');
        assert.equal(columns.querySelectorAll('a').length, 17);
        // Shut Down is a full-width footer, not a grid cell competing for a column.
        const footer = menu.querySelector('.start-menu-footer');
        assert.equal(footer.parentElement, menu);
        assert.equal(columns.contains(footer), false);
        const targets = [...columns.querySelectorAll('[data-window]')].map(link => link.dataset.window);
        assert.equal(new Set(targets).size, targets.length, 'no duplicate window targets');
        f.click('.start-button');
        assert.equal(menu.style.display, 'flex');
        f.click('.start-menu [data-window="crypto"]');
        assert.equal(f.d.getElementById('cryptoWindow').style.display, 'block');
        assert.equal(menu.style.display, 'none');
        // Let the window's on-demand crypto request settle before the DOM goes away.
        await settle(); await settle();
    } finally { f.dom.window.close(); }
});

test('contact submission is intercepted and sends only to a mock', async () => {
    const f = await fixture();
    try {
        f.w.fetch = async (url, options) => {
            assert.equal(url, f.d.getElementById('contactForm').action);
            assert.equal(options.method, 'POST');
            return {ok: true};
        };
        const event = new f.w.Event('submit', {bubbles: true, cancelable: true});
        f.d.getElementById('contactForm').dispatchEvent(event);
        await settle(); assert.equal(event.defaultPrevented, true);
        assert.match(f.d.getElementById('formStatus').textContent, /successfully/);
    } finally { f.dom.window.close(); }
});

test('social content loads locally and the game remains playable', async () => {
    const f = await fixture();
    try {
        f.click('.desktop [data-window="social"]');
        const load = [...f.timers].find(([, t]) => t.delay === 1500);
        f.timers.delete(load[0]); load[1].fn();
        assert.match(f.d.querySelector('#ieWindow .ie-content').textContent, /Current Favorites/);
        assert.ok(f.d.querySelector('#ieWindow .last-updated-time').textContent.length > 1);
        const game = new JSDOM(read('game/game.html'), {runScripts: 'outside-only'});
        try {
            game.window.eval(read('game/game.js'));
            const d = game.window.document;
            d.getElementById('button1').click(); // Store.
            d.getElementById('button1').click(); // Buy health.
            assert.equal(String(d.getElementById('healthText').innerText), '110');
            assert.equal(String(d.getElementById('goldText').innerText), '40');
            d.getElementById('button3').click(); // Town square.
            d.getElementById('button2').click(); // Cave.
            d.getElementById('button1').click(); // Fight slime.
            assert.equal(d.getElementById('monsterStats').style.display, 'block');
        } finally { game.window.close(); }
    } finally { f.dom.window.close(); }
});
