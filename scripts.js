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
        const page = contentDiv.querySelector('#favoritesPage');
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

let cryptoRequest;
async function fetchCryptoPrices() {
    if (cryptoRequest) return cryptoRequest;
    cryptoRequest = loadCryptoPrices();
    try { return await cryptoRequest; }
    finally { cryptoRequest = null; }
}

async function loadCryptoPrices() {
    let timeoutId;
    try {
        // Add rate limiting
        const lastFetch = localStorage.getItem('lastFetchTime');
        const now = Date.now();
        if (lastFetch && now - parseInt(lastFetch) < 10000) { // 10 second cooldown
            throw new Error('Please wait a few seconds before refreshing again');
        }
        
        // Sanitize the DOM element first
        const pricesDiv = document.getElementById('cryptoPrices');
        if (!pricesDiv) return;
        pricesDiv.textContent = ''; // Safer than innerHTML when clearing
        
        // Add API call timeout
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout
        
        const response = await fetch(
            'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,master-of-glasses&vs_currencies=usd&include_24hr_change=true', 
            { signal: controller.signal }
        );
        clearTimeout(timeoutId);
        
        if (!response.ok) {
            throw new Error('API request failed');
        }
        
        const data = await response.json();
        localStorage.setItem('lastFetchTime', now.toString());
        
        // Validate data structure before using
        if (!data || typeof data !== 'object') {
            throw new Error('Invalid data received');
        }
        
        const coinNames = {
            'bitcoin': 'Bitcoin (BTC)',
            'ethereum': 'Ethereum (ETH)',
            'solana': 'Solana (SOL)',
            'master-of-glasses': 'MOG'
        };
        
        // Create elements safely
        Object.entries(data).forEach(([coinId, info]) => {
            if (!info || typeof info.usd !== 'number' || typeof info.usd_24h_change !== 'number') {
                return; // Skip invalid data
            }
            
            const coinDiv = document.createElement('div');
            coinDiv.className = 'crypto-item';
            
            const nameStrong = document.createElement('strong');
            nameStrong.textContent = coinNames[coinId] || coinId;
            
            const priceText = document.createTextNode(
                `\n$${info.usd.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                })}\n`
            );
            
            const changeSpan = document.createElement('span');
            changeSpan.className = info.usd_24h_change >= 0 ? 'price-up' : 'price-down';
            changeSpan.textContent = `${info.usd_24h_change.toFixed(2)}% (24h)`;
            
            coinDiv.appendChild(nameStrong);
            coinDiv.appendChild(priceText);
            coinDiv.appendChild(changeSpan);
            pricesDiv.appendChild(coinDiv);
        });
        
    } catch (error) {
        const pricesDiv = document.getElementById('cryptoPrices');
        if (pricesDiv) {
            pricesDiv.textContent = error.message || 'Error loading prices. Please try again.';
        }
        console.error('Crypto price fetch error:', error);
    } finally {
        clearTimeout(timeoutId);
    }
}

// Add error boundary to refresh function
function refreshPrices() {
    try {
        const pricesDiv = document.getElementById('cryptoPrices');
        if (!pricesDiv) return;
        
        const button = document.querySelector('.refresh-btn');
        if (button) {
            button.disabled = true;
            setTimeout(() => button.disabled = false, 10000); // Enable after 10s
        }
        
        pricesDiv.textContent = 'Loading prices...';
        fetchCryptoPrices().catch(error => {
            console.error('Refresh error:', error);
            pricesDiv.textContent = 'Error refreshing prices. Please try again.';
        });
    } catch (error) {
        console.error('Unexpected error:', error);
    }
}


function openCryptoWindow() {
    const cryptoWindow = document.getElementById('cryptoWindow');
    if (cryptoWindow) {
        cryptoWindow.style.display = 'block';
        if (typeof window.wmRegister === 'function') {
            window.wmRegister(cryptoWindow);
        }
        fetchCryptoPrices();
    }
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
