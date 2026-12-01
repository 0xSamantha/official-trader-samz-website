document.addEventListener('DOMContentLoaded', () => {
    // core UI elements
    const startButton = document.querySelector('.start-button');
    const startMenu = document.querySelector('.start-menu');
    const desktop = document.querySelector('.desktop');
    const windows = document.querySelectorAll('.window');
    let currentEra = 'windows95';
    let isDragging = false;
    let currentWindow = null;
    let initialX, initialY, initialLeft, initialTop;
    let dragFrame = null, dragPosition = null, dragMaxX, dragMaxY;

    // start menu handling
    function handleStartMenu(e) {
        if (e.target.closest('.start-button')) {
            startMenu.style.display = startMenu.style.display === 'flex' ? 'none' : 'flex';
        } else if (!e.target.closest('.start-menu')) {
            startMenu.style.display = 'none';
        }
    }

    // window management
    function handleWindowClick(e) {
        // A [data-window] control opens and raises its own target. Letting the same
        // click bubble on would re-raise the window that contains the control, which
        // stacks it back above the window it just opened (Projects chooser covering
        // Installable Projects, for example).
        if (e.target.closest('[data-window]')) return;
        const window = e.target.closest('.window');
        if (window) {
            window.style.zIndex = nextZIndex();
            setActiveButton(window);
        }
    }

    // [data-window] controls open Desktop windows. Delegated instead of bound per
    // element, and registered before the rest of the setup below, so a click still
    // opens its window even if a later setup step throws on someone's browser.
    document.addEventListener('click', (e) => {
        const control = e.target.closest('[data-window]');
        if (!control) return;
        e.preventDefault();
        const windowId = control.getAttribute('data-window');
        if (!windowId) return;
        openWindow(windowId);
        if (startMenu) startMenu.style.display = 'none';
    });

    function handleCloseButton(e) {
        const closeButton = e.target.closest('.close-btn, .close-subwindow');
        if (!closeButton) return;
    
        e.preventDefault();
        e.stopPropagation();
        
        const window = closeButton.closest('.window');
        if (window) {
            window.style.display = 'none';
            window.classList.remove('maximized');
            const btn = getTaskbarButton(window);
            if (btn) btn.remove();
        }
    }

    // dragging functionality
    function startDragging(e) {
        if (!e.target.closest('.title-bar') || e.target.closest('button') || document.documentElement.clientWidth <= 768) return;
        
        isDragging = true;
        currentWindow = e.target.closest('.window');
        initialX = e.type === 'touchstart' ? e.touches[0].clientX : e.clientX;
        initialY = e.type === 'touchstart' ? e.touches[0].clientY : e.clientY;
        
        const viewportWidth = document.documentElement.clientWidth;
        
        // if the window is centered (transform applied)
        if (currentWindow.style.transform && currentWindow.style.transform.includes('translate')) {
            currentWindow.style.transform = 'none';
            currentWindow.style.left = `${viewportWidth / 2 - currentWindow.offsetWidth / 2}px`;
            currentWindow.style.top = `${window.innerHeight / 2 - currentWindow.offsetHeight / 2}px`;
        }
        
        initialLeft = currentWindow.offsetLeft;
        initialTop = currentWindow.offsetTop;
        // Read geometry once per gesture, before the frame's style writes.
        // Keep the taskbar clear: a window parked at the bottom of the viewport used to
        // sit on top of the Start button, the dock and the clock.
        const taskbarHeight = document.querySelector('.taskbar')?.offsetHeight || 0;
        dragMaxX = Math.max(0, viewportWidth - currentWindow.offsetWidth);
        dragMaxY = Math.max(0, document.documentElement.clientHeight - currentWindow.offsetHeight - taskbarHeight);
        
        currentWindow.style.zIndex = nextZIndex();
        document.body.style.cursor = 'move';
    }
    
    function drag(e) {
        if (!isDragging) return;
        
        e.preventDefault();
        const clientX = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
        const clientY = e.type === 'touchmove' ? e.touches[0].clientY : e.clientY;
        
        const dx = clientX - initialX;
        const dy = clientY - initialY;
        
        const newLeft = initialLeft + dx;
        const newTop = initialTop + dy;
        
        dragPosition = {left: Math.max(0, Math.min(newLeft, dragMaxX)), top: Math.max(0, Math.min(newTop, dragMaxY))};
        if (dragFrame === null) dragFrame = requestAnimationFrame(renderDrag);
    }

    function renderDrag() {
        dragFrame = null;
        if (!currentWindow || !dragPosition) return;
        currentWindow.style.left = `${dragPosition.left}px`;
        currentWindow.style.top = `${dragPosition.top}px`;
        dragPosition = null;
    }
    
    function stopDragging() {
        if (dragFrame !== null) cancelAnimationFrame(dragFrame);
        renderDrag(); // Keep the last pointer position, even on a quick release.
        isDragging = false;
        currentWindow = null;
        document.body.style.cursor = 'default';
    }

    // Window Opening
    function openWindow(windowId) {
        if (windowId === 'social') {
            openSocialWindow();
        } else if (windowId === 'game') {
            openGameWindow();
        } else if (windowId === 'crypto') {
            openCryptoWindow();
        } else if (windowId === 'aiCamera') {
            openRegularWindow('aiCamera');
        } else {
            openRegularWindow(windowId);
        }
    }
    
    
    function openGameWindow() {
        const gameWindow = document.getElementById('gameWindow');
        if (gameWindow) {
            const frame = gameWindow.querySelector('iframe[data-src]');
            if (frame) {
                frame.src = frame.dataset.src;
                frame.removeAttribute('data-src'); // Retain the game and progress on reopen.
            }
            gameWindow.style.display = 'block';
            gameWindow.style.zIndex = nextZIndex();
            
            if (document.documentElement.clientWidth <= 768) {
                gameWindow.style.position = 'fixed';
                gameWindow.style.top = '50%';
                gameWindow.style.left = '50%';
                gameWindow.style.transform = 'translate(-50%, -50%)';
            }
            ensureTaskbarButton(gameWindow);
            setActiveButton(gameWindow);
        }
    }

    function openSocialWindow() {
        let ieWindow = document.getElementById('ieWindow');
        if (!ieWindow) {
            ieWindow = createIEWindow();
            const viewportWidth = document.documentElement.clientWidth;
            
            if (viewportWidth <= 768) {
                // Center on mobile
                ieWindow.style.left = '50%';
                ieWindow.style.top = '50%';
                ieWindow.style.transform = 'translate(-50%, -50%)';
            } else {
                // Position on desktop
                ieWindow.style.left = `${50 + Math.random() * 100}px`;
                ieWindow.style.top = `${50 + Math.random() * 100}px`;
            }
            
            document.body.appendChild(ieWindow);
            loadFriendsterContent(ieWindow);
        }
        ieWindow.style.display = 'block';
        ieWindow.style.zIndex = nextZIndex();
        ensureTaskbarButton(ieWindow);
        setActiveButton(ieWindow);
    }

    function createIEWindow() {
        const template = document.getElementById('ieWindowTemplate');
        if (!template) return null;
        const ieWindow = template.firstElementChild.cloneNode(true);
        ieWindow.id = 'ieWindow';
        return ieWindow;
    }

    function openRegularWindow(windowId) {
        const window = document.getElementById(windowId + 'Window');
        if (window) {
            if (getComputedStyle(window).display !== 'none') { focusWindow(window); return; }
            window.style.display = 'block';
            window.style.zIndex = nextZIndex();
            
            if (document.documentElement.clientWidth <= 768) {
                window.style.position = 'fixed';
                window.style.top = '50%';
                window.style.left = '50%';
                window.style.transform = 'translate(-50%, -50%)';
            }
            
            if (windowId === 'about') {
                setupSystemTabs();
            }
            ensureTaskbarButton(window);
            setActiveButton(window);
            window.querySelector('.close-btn')?.focus({preventScroll: true});
        }
    }

    // crypto loading 
    document.body.addEventListener('click', function(e) {
        if (e.target.matches('.refresh-btn')) {
            refreshPrices();
        }
    });

    // content loading
    function loadFriendsterContent(ieWindow) {
        if (!ieWindow) return;
        const contentDiv = ieWindow.querySelector('.ie-content');
        if (!contentDiv) return;
        
        contentDiv.innerHTML = '<div class="loading-animation">Loading MySpace...</div>';
        setTimeout(() => {
            const friendsterContent = document.getElementById('friendsterContent');
            if (!friendsterContent) {
                console.error('Social content not found');
                return;
            }
            contentDiv.innerHTML = friendsterContent.innerHTML;
            renderLastUpdated(contentDiv);
        }, 1500);
    }

    // Show the "last updated" time in each visitor's own timezone.
    window.renderLastUpdated = renderLastUpdated;
    function renderLastUpdated(contentDiv) {
        if (!contentDiv) return;
        // The visible page is a clone of #favoritesPage, so that id exists twice in the
        // document; select the timestamp's own attribute instead of the shared id.
        const page = contentDiv.querySelector('[data-updated]');
        const target = contentDiv.querySelector('.last-updated-time');
        if (!page || !target) return;

        const updated = new Date(page.getAttribute('data-updated'));
        if (isNaN(updated)) return;

        target.textContent = updated.toLocaleString(undefined, {
            year: 'numeric', month: 'long', day: 'numeric',
            hour: 'numeric', minute: '2-digit'
        });
    }

    function setupSystemTabs() {
        const aboutWindow = document.getElementById('aboutWindow');
        if (!aboutWindow) return;

        const tabList = aboutWindow.querySelector('.window-body');
        if (!tabList) return;
        if (tabList.dataset.tabsInitialized) return;
        tabList.dataset.tabsInitialized = 'true';
    
        const tabs = Array.from(tabList.querySelectorAll('a[href^="#"]'));
        const panels = Array.from(aboutWindow.querySelectorAll('[role="tabpanel"]'));
    
        // Exit if no tabs or panels found
        if (tabs.length === 0 || panels.length === 0) return;
    
        // Hide all panels initially except the first one
        panels.forEach((panel, index) => {
            panel.style.display = index === 0 ? 'block' : 'none';
        });
    
        // set first tab as selected initially
        tabs[0].classList.add('active');
    
        // handle tab clicks
        tabs.forEach((tab, index) => {
            tab.addEventListener('click', e => {
                e.preventDefault();
                
                // get the target panel id from href
                const targetId = tab.getAttribute('href').substring(1);
                const targetPanel = document.getElementById(targetId);
                
                if (!targetPanel) return;
                
                // deactivated all tabs and hide all panels
                tabs.forEach(t => t.classList.remove('active'));
                panels.forEach(p => p.style.display = 'none');
                
                // activated clicked tab and its panel
                tab.classList.add('active');
                targetPanel.style.display = 'block';
            });

            // keyboard navigation
            tab.addEventListener('keydown', e => {
                let newTab;
                const currentIndex = tabs.indexOf(tab);
                
                switch(e.key) {
                    case 'ArrowRight':
                    case 'ArrowDown':
                        newTab = tabs[currentIndex + 1] || tabs[0];
                        break;
                    case 'ArrowLeft':
                    case 'ArrowUp':
                        newTab = tabs[currentIndex - 1] || tabs[tabs.length - 1];
                        break;
                    default:
                        return;
                }
                
                e.preventDefault();
                newTab.click();
                newTab.focus();
            });
        });
    }
    
    // clock update
    function updateClock() {
        const clockElement = document.getElementById('clock');
        if (!clockElement) return;
        
        const now = new Date();
        let hours = now.getHours() % 12 || 12;
        const minutes = now.getMinutes().toString().padStart(2, '0');
        const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
        clockElement.textContent = `${hours}:${minutes} ${ampm}`;
    }

    // utility functions
    // Windows stack below the taskbar (z 1000) and start menu (z 999) bands so the
    // footer can never be painted over. Z-index climbs by one per focus, so renumber
    // the open windows from their current order once the ladder reaches the ceiling,
    // instead of letting it grow without bound until a window jumps the footer.
    const WINDOW_Z_CEILING = 900;
    function nextZIndex() {
        let highest = getHighestZIndex();
        if (highest >= WINDOW_Z_CEILING) {
            const ordered = Array.from(document.querySelectorAll('.window'))
                .map(el => ({el, z: parseFloat(window.getComputedStyle(el).zIndex) || 0}))
                .sort((a, b) => a.z - b.z);
            ordered.forEach((entry, i) => { entry.el.style.zIndex = String(i + 1); });
            highest = ordered.length;
        }
        return highest + 1;
    }

    function getHighestZIndex() {
        return Math.max(
            ...Array.from(document.querySelectorAll('.window'))
                .map(el => parseFloat(window.getComputedStyle(el).zIndex))
                .filter(zIndex => !isNaN(zIndex)),
            0
        );
    }

    // ---- Window manager: minimize / maximize / restore + taskbar ----
    const dock = document.querySelector('.dock');
    const prevGeometry = new WeakMap();

    function getWindowTitle(win) {
        const t = win.querySelector('.title-bar-text');
        return t ? t.textContent.trim() : 'Window';
    }

    function getTaskbarButton(win) {
        if (!dock || !win.id) return null;
        return dock.querySelector(`.taskbar-button[data-window-id="${win.id}"]`);
    }

    function setActiveButton(win) {
        if (!dock) return;
        dock.querySelectorAll('.taskbar-button').forEach(b => b.classList.remove('active'));
        const btn = getTaskbarButton(win);
        if (btn) btn.classList.add('active');
    }

    function ensureTaskbarButton(win) {
        if (!dock || !win.id) return null;
        let btn = getTaskbarButton(win);
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'taskbar-button';
            btn.setAttribute('data-window-id', win.id);
            const label = document.createElement('span');
            label.textContent = getWindowTitle(win);
            btn.appendChild(label);
            btn.addEventListener('click', () => toggleFromTaskbar(win));
            dock.appendChild(btn);
        }
        return btn;
    }

    function isWindowHidden(win) {
        return win.style.display === 'none' || getComputedStyle(win).display === 'none';
    }

    function focusWindow(win) {
        win.style.display = win.classList.contains('maximized') ? 'flex' : 'block';
        win.style.zIndex = nextZIndex();
        setActiveButton(win);
    }

    function minimizeWindow(win) {
        win.style.display = 'none';
        const btn = getTaskbarButton(win);
        if (btn) btn.classList.remove('active');
    }

    function toggleFromTaskbar(win) {
        const btn = getTaskbarButton(win);
        if (isWindowHidden(win)) {
            focusWindow(win);
        } else if (btn && btn.classList.contains('active')) {
            // clicking the active window's button minimizes it (Windows behavior)
            minimizeWindow(win);
        } else {
            focusWindow(win);
        }
    }

    function maximizeWindow(win) {
        if (win.classList.contains('maximized')) {
            win.classList.remove('maximized');
            const geo = prevGeometry.get(win);
            if (geo) {
                win.style.left = geo.left;
                win.style.top = geo.top;
                win.style.width = geo.width;
                win.style.height = geo.height;
                win.style.transform = geo.transform;
            }
            win.style.display = 'block';
        } else {
            prevGeometry.set(win, {
                left: win.style.left,
                top: win.style.top,
                width: win.style.width,
                height: win.style.height,
                transform: win.style.transform
            });
            win.classList.add('maximized');
            win.style.display = 'flex';
        }
        win.style.zIndex = nextZIndex();
        setActiveButton(win);
    }

    function handleMinMaxButton(e) {
        const minBtn = e.target.closest('.min-btn');
        const maxBtn = e.target.closest('.max-btn');
        if (!minBtn && !maxBtn) return;
        const win = (minBtn || maxBtn).closest('.window');
        if (!win) return;
        e.preventDefault();
        e.stopPropagation();
        if (minBtn) minimizeWindow(win);
        else maximizeWindow(win);
    }

    // expose registration so out-of-closure open functions (e.g. crypto) can use it
    window.wmRegister = function (win) {
        if (!win) return;
        ensureTaskbarButton(win);
        focusWindow(win);
    };

    function setupSubWindowListeners() {
        // opening subwindows
        document.querySelectorAll('.icon[data-subwindow]').forEach(icon => {
            icon.addEventListener('click', () => {
                const subwindowId = icon.getAttribute('data-subwindow');
                const subwindow = document.getElementById(`${subwindowId}-subwindow`);
                if (subwindow) {
                    subwindow.style.display = 'block';
                    subwindow.style.zIndex = nextZIndex();
                }
            });
        });
    
        // closing subwindows
        document.querySelectorAll('.close-subwindow').forEach(button => {
            button.addEventListener('click', () => {
                const subwindow = button.closest('.subwindow');
                if (subwindow) {
                    subwindow.style.display = 'none';
                }
            });
        });
    }

    // Shut Down Dialog Setup
    const shutDownOption = document.querySelector('.shut-down-option');
    const shutDownDialog = document.getElementById('shut-down-dialog');

    if (shutDownOption && shutDownDialog) {
        shutDownOption.addEventListener('click', (e) => {
            e.preventDefault();
            shutDownDialog.style.display = 'block';
            startMenu.style.display = 'none';
        });

        const closeBtn = shutDownDialog.querySelector('.close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                shutDownDialog.style.display = 'none';
            });
        }

        const shutDownBtn = document.getElementById('shut-down-btn');
        if (shutDownBtn) {
            shutDownBtn.addEventListener('click', () => {
                alert('shutting down... (not really, but i love you!)');
                shutDownDialog.style.display = 'none';
            });
        }

        const cancelBtn = document.getElementById('cancel-btn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                shutDownDialog.style.display = 'none';
            });
        }
    }

    // Add this to your scripts.js


    // Event Listeners
    document.addEventListener('click', handleStartMenu);
    document.addEventListener('click', handleWindowClick);
    document.addEventListener('click', handleCloseButton);
    document.addEventListener('click', handleMinMaxButton);
    
    document.addEventListener('mousedown', startDragging);
    document.addEventListener('touchstart', startDragging);
    
    document.addEventListener('mousemove', drag);
    document.addEventListener('touchmove', drag, { passive: false });
    
    document.addEventListener('mouseup', stopDragging);
    document.addEventListener('touchend', stopDragging);
    document.addEventListener('touchcancel', stopDragging);
    window.addEventListener('resize', stopDragging);
    
    document.addEventListener('selectstart', e => isDragging && e.preventDefault());
    document.addEventListener('dragstart', e => isDragging && e.preventDefault());

    let clockTimer;
    function syncClock() {
        clearTimeout(clockTimer);
        if (document.hidden) { stopDragging(); return; }
        updateClock();
        // The clock displays minutes. Align with the next minute boundary.
        clockTimer = setTimeout(syncClock, 60000 - Date.now() % 60000);
    }
    document.addEventListener('visibilitychange', syncClock);
    syncClock();

    // setup subwindow listeners
    setupSubWindowListeners();

    // Document-owned listeners are collected with the page; retaining them also
    // lets the browser restore this desktop from its back/forward cache.

    // initialize layout
    if (typeof updateLayoutForEra === 'function') {
        updateLayoutForEra();
    }
    setupSystemTabs();
});

// market data: crypto from CoinGecko, stocks from TradingView's keyless scanner.
// TODO(markets): paste a free Twelve Data key below to move the Stocks tab from the
// unofficial scanner to Twelve Data's documented quote endpoint (800 credits a day,
// all five symbols in one request): https://twelvedata.com/pricing
const STOCK_API_KEY = '';
const SCANNER_URL = 'https://scanner.tradingview.com/america/scan';
const MARKET_COOLDOWN_MS = 10000;
const MARKET_TIMEOUT_MS = 5000;
const CRYPTO_CANDIDATE_COUNT = 12; // over-fetch so stablecoins can be dropped
const STABLE_COINS = ['usdt', 'usdc', 'usde', 'usds', 'dai', 'fdusd', 'tusd', 'busd', 'usdd', 'pyusd'];
const STOCK_SYMBOLS = ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL'];
const STOCK_NAMES = {NVDA: 'NVIDIA', MSFT: 'Microsoft', AAPL: 'Apple', AMZN: 'Amazon', GOOGL: 'Alphabet'};

function marketStatus(text) {
    const status = document.getElementById('marketStatus');
    if (status) status.textContent = text;
}

// Milliseconds left on a list's cooldown. Refresh reports this wait itself, so a click
// the cooldown is about to refuse never flashes "Refreshing..." first.
function marketCooldownRemaining(cooldownKey) {
    const lastFetch = Number(localStorage.getItem(cooldownKey)) || 0;
    return lastFetch ? Math.max(0, MARKET_COOLDOWN_MS - (Date.now() - lastFetch)) : 0;
}

// Small prices need more decimals than large ones, or they all read "$0.00".
function formatUsd(value) {
    const size = Math.abs(value);
    const digits = size >= 1000 ? 0 : size >= 1 ? 2 : size >= 0.01 ? 4 : 6;
    return '$' + value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
    });
}

function showMarketMessage(list, text) {
    if (!list) return;
    list.textContent = '';
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    list.appendChild(paragraph);
}

function quoteRow(quote, suffix) {
    const row = document.createElement('div');
    row.className = 'quote-row';

    const head = document.createElement('div');
    head.className = 'quote-head';
    const ticker = document.createElement('strong');
    ticker.textContent = quote.symbol;
    const name = document.createElement('span');
    name.className = 'quote-name';
    name.textContent = quote.name;
    head.append(ticker, name);

    const value = document.createElement('div');
    value.className = 'quote-value';
    const price = document.createElement('span');
    price.className = 'quote-price';
    price.textContent = formatUsd(quote.price);
    const change = document.createElement('span');
    change.className = quote.change >= 0 ? 'price-up' : 'price-down';
    change.textContent = `${quote.change >= 0 ? '+' : ''}${quote.change.toFixed(2)}%${suffix}`;
    value.append(price, change);

    row.append(head, value);
    return row;
}

function renderQuotes(list, quotes, suffix) {
    if (!list) return;
    list.textContent = '';
    if (!quotes.length) {
        showMarketMessage(list, 'No quotes came back just now. Try refreshing in a few seconds.');
        return;
    }
    quotes.forEach(quote => list.appendChild(quoteRow(quote, suffix)));
}


// One pending request per list, the ten-second cooldown, and a five-second abort that
// is cleared on success and on failure.
async function runMarketLoad(listId, cooldownKey, load, render) {
    const list = document.getElementById(listId);
    if (!list) return;

    let timeoutId;
    const wait = Math.ceil(marketCooldownRemaining(cooldownKey) / 1000);
    if (wait > 0) {
        // A refused request leaves prices and the status line alone; only say something
        // when there is nothing on screen to look at.
        if (!list.querySelector('.quote-row')) showMarketMessage(list, `Please wait ${wait}s before refreshing again.`);
        return;
    }

    try {
        if (!list.querySelector('.quote-row')) list.textContent = 'Loading prices...';
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), MARKET_TIMEOUT_MS);
        const quotes = await load(controller.signal);
        clearTimeout(timeoutId);
        localStorage.setItem(cooldownKey, String(Date.now()));
        render(quotes);
    } catch (error) {
        clearTimeout(timeoutId);
        const message = error && error.name === 'AbortError'
            ? 'The price request timed out. Please try again.'
            : (error && error.message) || 'Error loading prices. Please try again.';
        showMarketMessage(list, message);
        console.error('Price fetch error:', error);
    } finally {
        clearTimeout(timeoutId);
    }
}

let cryptoRequest;
function fetchCryptoPrices() {
    if (cryptoRequest) return cryptoRequest;
    cryptoRequest = runMarketLoad('cryptoPrices', 'lastFetchTime:crypto', loadCryptoQuotes, quotes => {
        renderQuotes(document.getElementById('cryptoPrices'), quotes, ' 24h');
        marketStatus('CoinGecko · updated just now');
    });
    return cryptoRequest.finally(() => { cryptoRequest = null; });
}

async function loadCryptoQuotes(signal) {
    const response = await fetch(
        `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${CRYPTO_CANDIDATE_COUNT}&page=1&price_change_percentage=24h`,
        { signal }
    );
    if (!response.ok) throw new Error('CoinGecko request failed');
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('Unexpected CoinGecko response');
    return data
        .filter(coin => coin && typeof coin.current_price === 'number'
            && !STABLE_COINS.includes(String(coin.symbol || '').toLowerCase()))
        .slice(0, 5)
        .map(coin => ({
            symbol: String(coin.symbol || '').toUpperCase(),
            name: coin.name || '',
            price: coin.current_price,
            change: Number(coin.price_change_percentage_24h) || 0
        }));
}

let stockRequest;
function fetchStockPrices() {
    if (stockRequest) return stockRequest;
    const list = document.getElementById('stockPrices');
    // window.STOCK_API_KEY lets the test suite try the keyed path without a key.
    const key = window.STOCK_API_KEY || STOCK_API_KEY;
    stockRequest = runMarketLoad('stockPrices', 'lastFetchTime:stocks',
        signal => key ? loadStockQuotes(key, signal) : loadDelayedStockQuotes(signal),
        quotes => {
            renderQuotes(list, quotes, ' today');
            marketStatus(key ? 'Twelve Data · updated just now' : 'TradingView · delayed');
        });
    return stockRequest.finally(() => { stockRequest = null; });
}

// The keyless scanner keeps the tab useful before any key exists; the note under the
// list and the TODO beside STOCK_API_KEY track the swap to a documented feed.
async function loadDelayedStockQuotes(signal) {
    const response = await fetch(SCANNER_URL, {
        method: 'POST',
        // A text/plain body keeps this a CORS "simple" request: the scanner's preflight
        // allows only Referer and Accept, but it parses the JSON body either way.
        headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: JSON.stringify({
            symbols: {tickers: STOCK_SYMBOLS.map(symbol => `NASDAQ:${symbol}`), query: {types: []}},
            columns: ['close', 'change']
        }),
        signal
    });
    if (!response.ok) throw new Error('TradingView request failed');
    return parseScannerQuotes(await response.json());
}

// Rows arrive as {s: 'NASDAQ:NVDA', d: [price, percentChange]} in no guaranteed order.
function parseScannerQuotes(data) {
    const rows = data && Array.isArray(data.data) ? data.data : [];
    const quotes = rows.map(row => {
        const values = Array.isArray(row && row.d) ? row.d : [];
        const price = values[0];
        if (typeof price !== 'number' || !Number.isFinite(price)) return null;
        const symbol = String((row && row.s) || '').split(':').pop().toUpperCase();
        return {
            symbol,
            name: STOCK_NAMES[symbol] || symbol,
            price,
            change: Number(values[1]) || 0
        };
    }).filter(Boolean);
    // Keep the configured order whatever order the scanner replies in.
    return STOCK_SYMBOLS.map(symbol => quotes.find(quote => quote.symbol === symbol)).filter(Boolean);
}

async function loadStockQuotes(key, signal) {
    const response = await fetch(
        `https://api.twelvedata.com/quote?symbol=${STOCK_SYMBOLS.join(',')}&apikey=${encodeURIComponent(key)}`,
        { signal }
    );
    if (!response.ok) throw new Error('Twelve Data request failed');
    return parseStockQuotes(await response.json());
}

// Twelve Data answers with one object per symbol (or a single object for one symbol),
// and with {code, message, status: "error"} when the key is rejected.
function parseStockQuotes(data) {
    if (!data || typeof data !== 'object') throw new Error('Unexpected stock response');
    if (data.status === 'error' || data.code) throw new Error(data.message || 'Stock quote request failed');
    const items = Array.isArray(data)
        ? data
        : Object.values(data).filter(item => item && typeof item === 'object' && item.symbol);
    const quotes = items.map(item => {
        const price = Number(item.close ?? item.price ?? item.last);
        if (!Number.isFinite(price)) return null;
        const symbol = String(item.symbol).toUpperCase();
        return {
            symbol,
            name: STOCK_NAMES[symbol] || item.name || symbol,
            price,
            change: Number(item.percent_change ?? item.change_percent ?? 0) || 0
        };
    }).filter(Boolean);
    // Keep the configured order whatever order the API replies in.
    return STOCK_SYMBOLS.map(symbol => quotes.find(quote => quote.symbol === symbol)).filter(Boolean);
}

// The refresh button re-requests whichever tab is showing.
function refreshPrices() {
    try {
        const button = document.querySelector('#cryptoWindow .refresh-btn');
        const selected = document.querySelector('#cryptoWindow [role="tab"][aria-selected="true"]');
        const stocks = selected && selected.getAttribute('aria-controls') === 'stocksPanel';
        const wait = Math.ceil(marketCooldownRemaining(stocks ? 'lastFetchTime:stocks' : 'lastFetchTime:crypto') / 1000);
        // Say the wait up front rather than flashing "Refreshing..." for a request the
        // cooldown is about to refuse.
        if (wait > 0) {
            marketStatus(`Refreshed a moment ago — try again in ${wait}s`);
            return;
        }
        marketStatus('Refreshing...');
        const request = stocks ? fetchStockPrices() : fetchCryptoPrices();
        // Disabled only while a request is in flight; the cooldown was reported above.
        if (button) {
            const release = () => { button.disabled = false; };
            button.disabled = true;
            request.then(release, release);
        }
        request.catch(error => {
            console.error('Refresh error:', error);
        });
    } catch (error) {
        console.error('Unexpected error:', error);
    }
}

function selectMarketTab(panelId) {
    const tabList = document.querySelector('#cryptoWindow .market-tabs');
    if (!tabList) return;
    tabList.querySelectorAll('[role="tab"]').forEach(tab => {
        const selected = tab.getAttribute('aria-controls') === panelId;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        const link = tab.querySelector('a');
        if (link) link.classList.toggle('active', selected);
        const panel = document.getElementById(tab.getAttribute('aria-controls'));
        if (panel) panel.hidden = !selected;
    });
}

// Each list fetches once, when it is first shown, and after that only the Refresh
// button asks for new prices.
function openMarketPanel(panelId) {
    const stocks = panelId === 'stocksPanel';
    const list = document.getElementById(stocks ? 'stockPrices' : 'cryptoPrices');
    // Prices already on screen stay put: switching tabs or re-opening the window must not
    // fire another request.
    if (!list || list.querySelector('.quote-row')) return;
    const request = stocks ? fetchStockPrices() : fetchCryptoPrices();
    // A closing window or a dead document must not surface as an unhandled rejection.
    request.catch(error => console.error('Market load error:', error));
}

function setupMarketTabs() {
    const tabList = document.querySelector('#cryptoWindow .market-tabs');
    if (!tabList || tabList.dataset.tabsInitialized) return;
    tabList.dataset.tabsInitialized = 'true';

    const tabs = Array.from(tabList.querySelectorAll('[role="tab"] a'));

    tabList.addEventListener('click', event => {
        const link = event.target.closest('a');
        const tab = link && link.closest('[role="tab"]');
        if (!tab) return;
        event.preventDefault();
        selectMarketTab(tab.getAttribute('aria-controls'));
        openMarketPanel(tab.getAttribute('aria-controls'));
    });

    tabList.addEventListener('keydown', event => {
        const link = event.target.closest('a');
        if (!link) return;
        const index = tabs.indexOf(link);
        let next;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = tabs[(index + 1) % tabs.length];
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = tabs[(index - 1 + tabs.length) % tabs.length];
        else return;
        event.preventDefault();
        next.click();
        next.focus();
    });
}

function openCryptoWindow() {
    const cryptoWindow = document.getElementById('cryptoWindow');
    if (!cryptoWindow) return;
    // Like the other windows, a second click only raises the open window; the panel
    // loads once, on first open, instead of re-requesting prices on every click.
    const alreadyOpen = getComputedStyle(cryptoWindow).display !== 'none';
    cryptoWindow.style.display = 'block';
    if (typeof window.wmRegister === 'function') {
        window.wmRegister(cryptoWindow);
    }
    setupMarketTabs();
    if (alreadyOpen) return;
    const selected = cryptoWindow.querySelector('[role="tab"][aria-selected="true"]');
    openMarketPanel(selected && selected.getAttribute('aria-controls'));
}

    // contact form handling
const subjectButtons = document.querySelectorAll('.subject-btn');
const reasonInput = document.getElementById('reason');
const contactForm = document.getElementById('contactForm');
const formStatus = document.getElementById('formStatus');

// subject button handling
if (reasonInput) {
    subjectButtons.forEach(button => {
        button.addEventListener('click', function() {
            subjectButtons.forEach(btn => btn.classList.remove('active'));
            this.classList.add('active');
            reasonInput.value = this.dataset.reason;
        });
    });
}

// form submission handling
if (contactForm) {
    contactForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const submitBtn = this.querySelector('button[type="submit"]');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Sending...';
        }
        
        try {
            const response = await fetch(this.action, {
                method: 'POST',
                body: new FormData(this),
                headers: {
                    'Accept': 'application/json'
                }
            });
            
            if (response.ok) {
                formStatus.textContent = 'Message sent successfully!';
                formStatus.className = 'form-status success';
                this.reset();
                
                // reset subject buttons
                subjectButtons.forEach(btn => btn.classList.remove('active'));
                
                // hide success message after 5 seconds
                setTimeout(() => {
                    formStatus.textContent = '';
                    formStatus.className = 'form-status';
                }, 5000);
            } else {
                throw new Error('Failed to send message');
            }
        } catch (error) {
            console.error('Submission error:', error);
            formStatus.textContent = 'Error sending message. Please try again.';
            formStatus.className = 'form-status error';
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Send';
            }
        }
    });
}

async function startCameraProcess() {
    const video = document.getElementById('cameraPreview');
    const status = document.getElementById('cameraStatus');

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        video.srcObject = stream;
        video.style.display = 'block';
        status.textContent = "Camera access granted. Capturing image...";

        // After 2 seconds, capture frame
        setTimeout(() => {
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            canvas.getContext('2d').drawImage(video, 0, 0);

            const imageData = canvas.toDataURL('image/jpeg');

            // Send to your Python model (backend)
            fetch('/run-model', {
                method: 'POST',
                body: JSON.stringify({ image: imageData }),
                headers: {
                    'Content-Type': 'application/json'
                }
            })
            .then(res => res.json())
            .then(data => {
                status.textContent = `Result: ${data.result}`;
            })
            .catch(err => {
                console.error(err);
                status.textContent = 'Error running model.';
            });

            // Stop camera
            stream.getTracks().forEach(track => track.stop());
            video.style.display = 'none';
        }, 2000);
    } catch (err) {
        status.textContent = 'Camera access denied.';
    }
}


// global functions needed for HTML onclick handlers
window.refreshFriendster = function() {
    const ieWindow = document.getElementById('ieWindow');
    if (ieWindow) {
        const contentDiv = ieWindow.querySelector('.ie-content');
        contentDiv.innerHTML = '<div class="loading-animation">Loading MySpace...</div>';
        setTimeout(() => {
            const friendsterContent = document.getElementById('friendsterContent');
            if (friendsterContent) {
                contentDiv.innerHTML = friendsterContent.innerHTML;
                if (typeof window.renderLastUpdated === 'function') window.renderLastUpdated(contentDiv);
            }
        }, 1500);
    }
};
