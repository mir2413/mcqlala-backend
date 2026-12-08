// API Base URL - uses relative path (Vercel proxies to backend)
const API_BASE_URL = '/api';

// XSS Protection - Sanitize user input before inserting into HTML
function sanitizeHTML(str) {
    if (typeof str !== 'string') return str;
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ============================================
// LOADING SPINNER - Shows/hides loading indicator
// ============================================
function showLoading() {
    let loader = document.getElementById('globalLoader');
    if (!loader) {
        loader = document.createElement('div');
        loader.id = 'globalLoader';
        loader.innerHTML = '<div class="loader-spinner"></div>';
        loader.setAttribute('role', 'status');
        loader.setAttribute('aria-label', 'Loading');
        loader.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;justify-content:center;align-items:center;z-index:9999;';
        document.body.appendChild(loader);
    }
    loader.style.display = 'flex';
}

function hideLoading() {
    const loader = document.getElementById('globalLoader');
    if (loader) loader.style.display = 'none';
}

// CSRF Token Management
let csrfToken = null;

async function getCSRFToken() {
    if (csrfToken) return csrfToken;
    try {
        const response = await originalFetch(`${API_BASE_URL}/csrf-token`, {
            credentials: 'include'
        });
        const data = await response.json();
        csrfToken = data.csrfToken;
        return csrfToken;
    } catch (error) {
        console.error('Failed to get CSRF token:', error);
        return null;
    }
}

// Globally override fetch to strictly include credentials (JWT cookie) and CSRF token
const originalFetch = window.fetch;
window.fetch = async function(url, options = {}) {
    // Send standard CORS cookies along with requests
    options.credentials = 'include';
    
    // Add CSRF token for state-changing requests
    const method = options.method ? options.method.toUpperCase() : 'GET';
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
        const token = await getCSRFToken();
        if (token) {
            options.headers = {
                ...options.headers,
                'X-CSRF-Token': token
            };
        }
    }
    
    return originalFetch(url, options);
};

// Track visitor on page load
(function() {
    if (!window.location.pathname.includes('admin.html')) {
        fetch(`${API_BASE_URL}/visitors/track`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page: window.location.pathname })
        }).catch(() => {});
    }
})();

// Session Management
function isLoggedIn() {
    return localStorage.getItem('userId') !== null;
}

function getCurrentUser() {
    return {
        userId: localStorage.getItem('userId'),
        username: localStorage.getItem('username'),
        email: localStorage.getItem('email'),
        isAdmin: localStorage.getItem('isAdmin') === 'true'
    };
}

async function logout() {
    try {
        await fetch(`${API_BASE_URL}/users/logout`, { method: 'POST', credentials: 'include' });
    } catch(e) { console.error(e); }
    localStorage.removeItem('userId');
    localStorage.removeItem('username');
    localStorage.removeItem('email');
    localStorage.removeItem('isAdmin');
    window.location.href = 'login.html';
}

// Helper function to check authentication
function checkAuth() {
    const isLogged = isLoggedIn();
    const path = window.location.pathname;
    const page = path.split('/').pop();
    const user = getCurrentUser();

    console.log('checkAuth() called');
    
    // Pages that require login
    const protectedPages = ['admin.html', 'profile.html'];

    // Only redirect if NOT logged in AND trying to access a protected page
    if (!isLogged && protectedPages.includes(page)) {
        sessionStorage.setItem('authRedirect', 'Please log in to access that page.');
        window.location.href = 'login.html';
    } else if (page === 'admin.html' && !user.isAdmin) {
        window.location.href = 'index.html';
    }
}

// Shared UI Functions
function toggleChildButtons(element) {
    const card = element.closest('.card');
    if (!card) return;

    const childButtons = card.querySelector('.child-buttons');
    if (!childButtons) {
        console.warn('Child buttons container not found in this card');
        return; 
    }
    
    const icon = card.querySelector('.expand-icon') || card.querySelector('.fa-chevron-down, .fa-chevron-up');

    if (childButtons.style.display === 'none' || childButtons.style.display === '') {
        childButtons.style.display = 'flex';
        if (icon) {
            icon.classList.remove('fa-chevron-down');
            icon.classList.add('fa-chevron-up');
        }
    } else {
        childButtons.style.display = 'none';
        if (icon) {
            icon.classList.remove('fa-chevron-up');
            icon.classList.add('fa-chevron-down');
        }
    }
}

async function loadNavLinks() {
    const navLinksContainer = document.querySelector('.nav-links');
    if (!navLinksContainer || navLinksContainer.hasAttribute('data-site-nav')) return;
    navLinksContainer.replaceChildren();

    const defaultLinks = [
        { text: 'Home', icon: 'fa-solid fa-house', link: 'index.html' },
        { text: 'Study Materials', icon: 'fa-solid fa-book', link: 'pdfs.html' }
    ];

    defaultLinks.forEach(item => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = item.link;
        link.style.textDecoration = 'none';
        link.style.color = 'inherit';
        link.style.display = 'flex';
        link.style.alignItems = 'center';
        
        const icon = document.createElement('i');
        icon.className = item.icon;
        icon.style.marginRight = '8px';
        icon.style.fontSize = '16px';
        icon.style.color = '#667eea';
        
        const text = document.createElement('span');
        text.textContent = item.text;
        
        link.appendChild(icon);
        link.appendChild(text);
        li.appendChild(link);
        navLinksContainer.appendChild(li);
    });

    // Track added links to avoid duplicates
    const addedLinks = new Set(Array.from(navLinksContainer.querySelectorAll('a'), item => item.href));

    try {
        const response = await fetch(`${API_BASE_URL}/navitems`);
        if (!response.ok) throw new Error('Failed to fetch nav items');
        const items = await response.json();
        
        items.forEach(item => {
            const itemLink = String(item.link || item.path || item.url || '#').substring(0, 2048);
            // Skip if already added
            const url = new URL(itemLink, location.href);
            if (!['http:', 'https:'].includes(url.protocol) || addedLinks.has(url.href)) return;
            addedLinks.add(url.href);

            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = itemLink;
            link.style.textDecoration = 'none';
            link.style.color = 'inherit';
            link.style.display = 'flex';
            link.style.alignItems = 'center';
            
            const icon = document.createElement('i');
            icon.className = String(item.icon || 'fa fa-link').substring(0, 100);
            icon.style.marginRight = '8px';
            icon.style.fontSize = '16px';
            icon.style.color = '#667eea';
            
            const text = document.createElement('span');
            text.textContent = String(item.text || item.name || item.title || 'Link').substring(0, 200);
            
            link.appendChild(icon);
            link.appendChild(text);
            li.appendChild(link);
            navLinksContainer.appendChild(li);
        });

    } catch (error) {
        console.error('Error loading navigation links:', error);
    }
}

function toggleMobileMenu() {
    const navLinks = document.querySelector('.nav-links');
    if (navLinks) {
        const isOpen = navLinks.classList.toggle('active');
        document.getElementById('hamburgerBtn')?.setAttribute('aria-expanded', isOpen);
    }
}

function filterCards() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;
    const searchValue = searchInput.value.toLowerCase();
    const cards = document.querySelectorAll('.card');

    cards.forEach(card => {
        const titleEl = card.querySelector('.card-title');
        if (!titleEl) return;
        const title = titleEl.textContent.toLowerCase();
        card.style.display = title.includes(searchValue) ? 'flex' : 'none';
    });
}

function toggleContactPopup() {
    const popup = document.getElementById('contactPopup');
    const icon = document.querySelector('.footer-contact-btn i');
    if (!popup) return;
    
    if (popup.style.display === 'block') {
        popup.style.display = 'none';
        if (icon) {
            icon.classList.replace('fa-times', 'fa-envelope');
        }
    } else {
        popup.style.display = 'block';
        if (icon) {
            icon.classList.replace('fa-envelope', 'fa-times');
        }
    }
}

async function submitContactForm(event) {
    event.preventDefault();
    const form = event.target;
    const name = form.querySelector('input[type="text"]').value;
    const email = form.querySelector('input[type="email"]').value;
    const message = form.querySelector('textarea').value;
    
    // Robust button selection (handles <button> and <input type="submit">)
    const btn = form.querySelector('button[type="submit"]') || form.querySelector('button') || form.querySelector('input[type="submit"]');
    let originalText = '';

    if (btn) {
        originalText = btn.tagName === 'INPUT' ? btn.value : btn.textContent;
        btn.disabled = true;
        if (btn.tagName === 'INPUT') btn.value = 'Sending...'; else btn.textContent = 'Sending...';
    }

    try {
        const response = await fetch(`${API_BASE_URL}/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, message })
        });
        
        if (response.ok) {
            showToast('Message sent successfully!', 'success');
            form.reset();
        } else {
            showToast('Failed to send message.', 'error');
        }
    } catch (error) {
        console.error('Error sending message:', error);
        showToast('Error sending message.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            if (btn.tagName === 'INPUT') btn.value = originalText; else btn.textContent = originalText;
        }
    }
}

async function forgotPassword(email) {
    try {
        const response = await fetch(`${API_BASE_URL}/users/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        
        const text = await response.text();
        try {
            return JSON.parse(text);
        } catch (e) {
            // If response isn't JSON, return the text as the error message
            console.error('Server returned non-JSON:', text);
            return { message: text || `Server Error: ${response.status}` };
        }
    } catch (error) {
        console.error('Forgot password error:', error);
        return { error: 'Network error. Please check if server is running.' };
    }
}

async function resetPassword(token, password) {
    try {
        const response = await fetch(`${API_BASE_URL}/users/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, password })
        });
        const data = await response.json();
        return data;
    } catch (error) {
        console.error('Reset password error:', error);
        return { error: 'Network error' };
    }
}

window.loadProfileStats = async function() {
    const user = getCurrentUser();
    if (!user.userId) {
        window.location.href = 'login.html';
        return;
    }

    document.getElementById('profileUsername').textContent = user.username;

    try {
        const res = await fetch(`${API_BASE_URL}/scores/user/${user.userId}`);
        if (!res.ok) throw new Error('Failed to load scores');
        const scores = await res.json();

        // Calculate Stats
        const totalQuizzes = scores.length;
        const avgScore = totalQuizzes > 0 
            ? (scores.reduce((acc, curr) => acc + curr.percentage, 0) / totalQuizzes).toFixed(1) 
            : 0;

        document.getElementById('totalQuizzes').textContent = totalQuizzes;
        document.getElementById('avgScore').textContent = avgScore + '%';

        // Render History Table
        const tbody = document.getElementById('quizHistoryBody');
        tbody.innerHTML = scores.map(s => `
            <tr>
                <td>${sanitizeHTML(s.topic || 'General')}</td>
                <td>${sanitizeHTML(new Date(s.submittedAt).toLocaleDateString())}</td>
                <td><span style="font-weight:bold; color: ${s.percentage >= 50 ? '#21cc12' : '#ff6b6b'}">${s.percentage.toFixed(0)}%</span></td>
            </tr>
        `).join('') || '<tr><td colspan="3">No quizzes taken yet.</td></tr>';

    } catch (e) { console.error('Error loading stats:', e); }
};

// Settings Functions
// FIX: Ensure Start Quiz functions are available globally
// This fixes issues where the button functions might be undefined
window.startSelectedQuiz = function() {
    const categorySelect = document.getElementById('categorySelect');
    const topicSelect = document.getElementById('topicSelect');
    const questionCount = document.getElementById('questionCount');
    const examMode = document.getElementById('examMode');
    const timePerQuestion = document.getElementById('timePerQuestion');
    
    console.log('Start Quiz Requested');

    if (categorySelect && topicSelect && categorySelect.value && topicSelect.value) {
        let url = `quiz.html?topic=${encodeURIComponent(topicSelect.value)}&category=${encodeURIComponent(categorySelect.value)}`;
        
        if (examMode && examMode.value) {
            url += `&mode=${examMode.value}`;
        }
        
        if (questionCount && questionCount.value && questionCount.value !== 'all') {
            url += `&limit=${questionCount.value}`;
        }
        
        if (timePerQuestion && timePerQuestion.value && timePerQuestion.value !== '0') {
            url += `&timePerQ=${timePerQuestion.value}`;
        }
        
        window.location.href = url;
    } else if (categorySelect && topicSelect) {
         showToast('Please select both a Category and a Topic.', 'warning');
    } else {
         window.location.href = 'quiz.html';
    }
};

window.startQuiz = function(topic, category) {
    window.location.href = `quiz.html?topic=${encodeURIComponent(topic)}&category=${encodeURIComponent(category)}`;
};

function makeDraggable(element) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    const header = element.querySelector('h3');
    
    if (header) {
        header.style.cursor = 'move';
        header.addEventListener('mousedown', dragMouseDown);
    } else {
        element.addEventListener('mousedown', dragMouseDown);
    }

    function dragMouseDown(e) {
        e = e || window.event; // Keep legacy support just in case
        e.preventDefault();
        
        // Get current position and switch to top/left positioning
        const rect = element.getBoundingClientRect();
        element.style.top = rect.top + "px";
        element.style.left = rect.left + "px";
        element.style.bottom = "auto";
        element.style.right = "auto";
        element.style.transform = "none"; // Disable transform to prevent conflicts
        element.style.animation = "none"; // Disable animation

        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDragElement;
        document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
        e = e || window.event;
        e.preventDefault();
        // calculate the new cursor position:
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;
        // set the element's new position:
        element.style.top = (element.offsetTop - pos2) + "px";
        element.style.left = (element.offsetLeft - pos1) + "px";
    }

    function closeDragElement() {
        // stop moving when mouse button is released:
        document.onmouseup = null;
        document.onmousemove = null;
    }
}

// Initialize draggable popup
document.addEventListener('DOMContentLoaded', () => {
    loadNavLinks();
    const popup = document.getElementById('contactPopup');
    if (popup) {
        makeDraggable(popup);
    }
    
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', filterCards);
    }

    const startQuizBtn = document.getElementById('startQuizBtn');
    if (startQuizBtn) {
        startQuizBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.startSelectedQuiz();
        });
    }

    if (document.getElementById('adminPanel')) return;

    // GLOBAL EVENT LISTENER: Fixes Home Page Buttons (Subject, Logout, Quiz, Login)
    // This ensures buttons work even if onclick="" attributes are missing in HTML
    document.body.addEventListener('click', function(e) {
        // Find the clickable element (button, link, or closest parent with relevant class)
        const target = e.target.closest('button, a, .btn, .expand-btn, .logout-btn, .card-info, .child-btn');
        if (!target) return;

        const text = target.innerText ? target.innerText.toLowerCase().trim() : '';

        // FIX: Admin Panel Button (prevent it from being treated as logout)
        if (text.includes('admin')) {
             return; 
        }

        // FIX: Sub-topic Buttons (Child Buttons) - Fixes "Sub topic not showing MCQ page"
        if (target.classList.contains('child-btn')) {
            e.preventDefault();
            const topic = target.getAttribute('data-topic');
            const category = target.getAttribute('data-category');
            if (topic) {
                window.startQuiz(topic, category || 'General');
            }
            return;
        }

        // 1. Subject Expand Button (Fixes "Subject button not working")
        if (target.classList.contains('expand-btn') || target.classList.contains('card-info')) {
            e.preventDefault();
            toggleChildButtons(target);
            return;
        }

        // 2. Logout Button
        if (text === 'logout' || target.classList.contains('logout-btn')) {
            e.preventDefault();
            logout();
            return;
        }

        // 3. Start Quiz & Login Buttons (Navigation fallbacks)
        // Only acts if it's a button (links usually work naturally, unless broken)
        if (target.tagName === 'BUTTON' || target.getAttribute('href') === '#' || !target.getAttribute('href')) {
            // FIX: Don't intercept submit buttons (prevents breaking the login form)
            if (target.type === 'submit') return;

            if (text === 'login' || text === 'sign in') {
                e.preventDefault();
                window.location.href = 'login.html';
            } else if (text.includes('start quiz') || text.includes('take quiz')) {
                // FIX: If button has explicit onclick (e.g. startSelectedQuiz), let it run.
                // If not, we handle it here as a fallback.
                // Removed inline onclick check to force this logic to run, ensuring consistency
                
                e.preventDefault();
                if (document.getElementById('categorySelect')) {
                    window.startSelectedQuiz();
                } else {
                    window.location.href = 'quiz.html';
                }
            }
        }
    });
});
document.addEventListener('DOMContentLoaded', () => {
    // Update UI based on login status
    const userId = localStorage.getItem('userId');
    const username = localStorage.getItem('username');
    const isAdmin = localStorage.getItem('isAdmin') === 'true';
    const userProfile = document.getElementById('userProfile');
    const loginBtn = document.getElementById('loginBtn');
    const usernameDisplay = document.getElementById('username');
    
    if (userId && username) {
        // User is logged in - show profile, hide login button
        if (userProfile) userProfile.style.display = 'flex';
        if (loginBtn) loginBtn.style.display = 'none';
        if (usernameDisplay) usernameDisplay.textContent = username;
        
        // Add admin button for admin users
        if (isAdmin && !document.getElementById('adminPanelBtn')) {
            const adminBtn = document.createElement('a');
            adminBtn.id = 'adminPanelBtn';
            adminBtn.href = 'admin.html';
            adminBtn.className = 'admin-panel-btn';
            adminBtn.innerHTML = '<i class="fa-solid fa-gear"></i> Admin';
            adminBtn.style.cssText = 'margin-left: 10px; padding: 8px 15px; background: #667eea; color: white; border-radius: 4px; text-decoration: none; font-size: 14px;';
            const logoutBtn = document.getElementById('logoutBtn');
            if (logoutBtn && logoutBtn.parentElement) {
                logoutBtn.parentElement.insertBefore(adminBtn, logoutBtn);
            }
        }
    } else {
        // User is not logged in - hide profile, show login button
        if (userProfile) userProfile.style.display = 'none';
        if (loginBtn) loginBtn.style.display = 'flex';
    }
    
    // Nav brand click
    const navBrand = document.getElementById('navBrand');
    if (navBrand) navBrand.addEventListener('click', () => window.location.href = 'index.html');
    
    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);
    
    // Hamburger menu
    const hamburgerBtn = document.getElementById('hamburgerBtn');
    if (hamburgerBtn) {
        hamburgerBtn.addEventListener('click', toggleMobileMenu);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && hamburgerBtn.getAttribute('aria-expanded') === 'true') {
                toggleMobileMenu();
                hamburgerBtn.focus();
            }
        });
    }
    
    // Contact popup toggle
    const contactBtn = document.getElementById('contactBtn');
    if (contactBtn) contactBtn.addEventListener('click', toggleContactPopup);
    
    // Contact form submit
    const contactForm = document.getElementById('contactForm');
    if (contactForm) contactForm.addEventListener('submit', submitContactForm);
    
    // Theme Toggle
    const themeToggle = document.getElementById('themeToggle');
    if (themeToggle) {
        // Load saved theme preference
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'light') {
            document.body.classList.add('light-mode');
            themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i> <span class="theme-label">Light</span>';
        }
        
        // Toggle theme on click
        themeToggle.addEventListener('click', () => {
            document.body.classList.toggle('light-mode');
            const isLight = document.body.classList.contains('light-mode');
            localStorage.setItem('theme', isLight ? 'light' : 'dark');
            themeToggle.innerHTML = isLight ? '<i class="fa-solid fa-sun"></i> <span class="theme-label">Light</span>' : '<i class="fa-solid fa-moon"></i> <span class="theme-label">Dark</span>';
        });
    }
});


// --- Universal Event Delegator for CSP Compliance ---
window.toggleChildButtonsWrapper = function(e) {
    const target = e.target.closest('.card-info');
    if (target) toggleChildButtons(target.parentElement);
};

['click', 'submit', 'keyup', 'change'].forEach(eventType => {
    document.addEventListener(eventType, function(e) {
        if (eventType === 'click') {
            const linkTarget = e.target.closest('[data-href]');
            if (linkTarget) {
                window.location.href = linkTarget.getAttribute('data-href');
                return;
            }
        }

        const attrName = 'data-on' + eventType;
        const target = e.target.closest('[' + attrName + ']');
        if (target) {
            if (eventType === 'submit') e.preventDefault();
            
            const funcName = target.getAttribute(attrName);
            let args = [];
            
            if (target.hasAttribute('data-args')) {
                try {
                    let argsStr = target.getAttribute('data-args');
                    // Handle [this] special case
                    if (argsStr.trim() === '[this]') {
                        args = [target];
                    } else {
                        // Replace single quotes and unquoted keywords
                        argsStr = argsStr
                            .replace(/'/g, '"')
                            .replace(/\bevent\b/g, '"event"')
                            .replace(/\bthis\b/g, '"this"');
                        args = JSON.parse(argsStr);
                        args = args.map(arg => arg === 'event' ? e : (arg === 'this' ? target : arg));
                    }
                } catch(err) {
                    console.error('Error parsing data-args', err);
                }
            }
            
            if (funcName === 'submitContactForm' || funcName === 'saveMCQ') {
                args = [e];
            } else if (args.length === 0 && eventType === 'keyup') {
                args = [e];
            }

if (typeof window[funcName] === 'function') {
                window[funcName].apply(null, args);
            }
        }
    });
});

// === Toast Notification System ===
window.showToast = function(message, type = 'info', duration = 4000) {
    const container = document.querySelector('.toast-container') || createToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: 'fa-check-circle',
        error: 'fa-times-circle',
        info: 'fa-info-circle',
        warning: 'fa-exclamation-triangle'
    };
    
    const iconEl = document.createElement('i');
    iconEl.className = `fa-solid ${icons[type] || icons.info}`;
    
    const msgEl = document.createElement('span');
    msgEl.className = 'toast-message';
    msgEl.textContent = message;
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'toast-close';
    closeBtn.addEventListener('click', function() { toast.remove(); });
    const closeIcon = document.createElement('i');
    closeIcon.className = 'fa-solid fa-xmark';
    closeBtn.appendChild(closeIcon);
    
    toast.appendChild(iconEl);
    toast.appendChild(msgEl);
    toast.appendChild(closeBtn);
    
    container.appendChild(toast);
    
    if (duration > 0) {
        setTimeout(() => removeToast(toast), duration);
    }
};

function createToastContainer() {
    const container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
    return container;
}

function removeToast(toast) {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 300);
}

// === Session Timeout Warning ===
let sessionCheckInterval;
const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes
const WARNING_BEFORE = 2 * 60 * 1000; // 2 minutes before

function checkSessionTimeout() {
    const userId = localStorage.getItem('userId');
    if (!userId) return;
    
    const lastActivity = localStorage.getItem('lastActivity');
    if (!lastActivity) {
        localStorage.setItem('lastActivity', Date.now().toString());
        return;
    }
    
    const elapsed = Date.now() - parseInt(lastActivity);
    const timeLeft = SESSION_TIMEOUT - elapsed;
    
    if (elapsed >= SESSION_TIMEOUT) {
        clearInterval(sessionCheckInterval);
        logout();
        return;
    }
    
    // Check if warning was already shown (persists across page navigation via sessionStorage)
    const warningKey = 'sessionWarningShown';
    const warningShownAt = sessionStorage.getItem(warningKey);
    const now = Date.now();
    
    // Reset warning flag if it's been more than WARNING_BEFORE ms since it was shown
    if (warningShownAt && (now - parseInt(warningShownAt)) > WARNING_BEFORE) {
        sessionStorage.removeItem(warningKey);
    }
    
    if (timeLeft <= WARNING_BEFORE && !sessionStorage.getItem(warningKey)) {
        sessionStorage.setItem(warningKey, now.toString());
        showSessionWarning(timeLeft);
    }
}

function showSessionWarning(timeLeft) {
    const modal = document.createElement('div');
    modal.className = 'session-modal';
    modal.id = 'sessionWarningModal';
    
    let secondsLeft = Math.floor(timeLeft / 1000);
    let countdown = setInterval(() => {
        secondsLeft -= 1;
        const countdownEl = modal.querySelector('.countdown');
        if (countdownEl) {
            countdownEl.textContent = secondsLeft;
        }
        if (secondsLeft <= 0) {
            clearInterval(countdown);
        }
    }, 1000);
    
    modal.innerHTML = `
        <div class="session-modal-content">
            <h3><i class="fa-solid fa-clock" style="color: var(--primary); margin-right: 10px;"></i> Session Expiring</h3>
            <p>Your session will expire in:</p>
            <div class="countdown">${Number(secondsLeft)}</div>
            <p>Click "Stay Logged In" to continue, or "Logout" to end your session.</p>
            <div class="btn-group">
                <button class="btn-primary" id="extendSessionBtn"><i class="fa-solid fa-check"></i> Stay Logged In</button>
                <button class="btn-secondary" id="logoutNowBtn"><i class="fa-solid fa-right-from-bracket"></i> Logout</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    modal.classList.add('active');
    
    document.getElementById('extendSessionBtn').addEventListener('click', function() {
        clearInterval(countdown);
        localStorage.setItem('lastActivity', Date.now().toString());
        sessionStorage.removeItem('sessionWarningShown');
        modal.remove();
    });
    
    document.getElementById('logoutNowBtn').addEventListener('click', function() {
        clearInterval(countdown);
        modal.remove();
        logout();
    });
}

// Update last activity on user interaction
document.addEventListener('click', () => {
    if (localStorage.getItem('userId')) {
        localStorage.setItem('lastActivity', Date.now().toString());
    }
});

document.addEventListener('keypress', () => {
    if (localStorage.getItem('userId')) {
        localStorage.setItem('lastActivity', Date.now().toString());
    }
});

// Start session check when user is logged in
if (localStorage.getItem('userId')) {
    localStorage.setItem('lastActivity', Date.now().toString());
    sessionCheckInterval = setInterval(checkSessionTimeout, 10000); // Check every 10 seconds
}

// === PWA Service Worker Registration ===
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/service-worker.js')
            .then((registration) => {
                console.log('SW registered:', registration.scope);
            })
            .catch((error) => {
                console.log('SW registration failed:', error);
            });
    });
}

// === Badge System ===
window.BADGES = {
    FIRST_QUIZ: { id: 'first_quiz', name: 'First Step', icon: 'fa-rocket', description: 'Complete your first quiz', color: '#3B82F6' },
    FIVE_QUIZZES: { id: 'five_quizzes', name: 'Getting Started', icon: 'fa-fire', description: 'Complete 5 quizzes', color: '#f59e0b' },
    TEN_QUIZZES: { id: 'ten_quizzes', name: 'Quiz Master', icon: 'fa-trophy', description: 'Complete 10 quizzes', color: '#22C55E' },
    PERFECT_SCORE: { id: 'perfect_score', name: 'Perfect Score', icon: 'fa-star', description: 'Get 100% in any quiz', color: '#eab308' },
    STREAK_3: { id: 'streak_3', name: 'On Fire', icon: 'fa-flame', description: '3 day streak', color: '#ef4444' },
    STREAK_7: { id: 'streak_7', name: 'Week Warrior', icon: 'fa-calendar-check', description: '7 day streak', color: '#8b5cf6' },
    SPEED_DEMO: { id: 'speed_demo', name: 'Speed Demon', icon: 'fa-bolt', description: 'Complete quiz in under 2 mins', color: '#06b6d4' },
    CATEGORY_COMPLETE: { id: 'category_complete', name: 'Explorer', icon: 'fa-compass', description: 'Complete all topics in a category', color: '#ec4899' }
};

window.checkAndAwardBadges = async function(userId) {
    try {
        const res = await fetch(`${API_BASE_URL}/scores/user/${userId}`);
        if (!res.ok) return [];
        
        const scores = await res.json();
        const earnedBadges = [];
        
        // Check first quiz badge
        if (scores.length >= 1) earnedBadges.push(window.BADGES.FIRST_QUIZ);
        
        // Check 5 quizzes badge
        if (scores.length >= 5) earnedBadges.push(window.BADGES.FIVE_QUIZZES);
        
        // Check 10 quizzes badge
        if (scores.length >= 10) earnedBadges.push(window.BADGES.TEN_QUIZZES);
        
        // Check perfect score badge
        if (scores.some(s => s.percentage === 100)) earnedBadges.push(window.BADGES.PERFECT_SCORE);
        
        // Check speed demon badge (completed in under 2 minutes)
        if (scores.some(s => s.timeTaken && s.timeTaken < 120)) earnedBadges.push(window.BADGES.SPEED_DEMO);
        
        // Save badges to server
        if (earnedBadges.length > 0) {
            await fetch(`${API_BASE_URL}/badges`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, badges: earnedBadges.map(b => b.id) })
            });
        }
        
        return earnedBadges;
    } catch (e) {
        console.error('Error checking badges:', e);
        return [];
    }
};

window.showBadgeNotification = function(badge) {
    const toast = document.createElement('div');
    toast.className = 'toast success';
    toast.style.borderLeftColor = badge.color;
    
    const iconEl = document.createElement('i');
    iconEl.className = `fa-solid ${badge.icon}`;
    iconEl.style.cssText = `color: ${badge.color}; font-size: 24px;`;
    
    const contentDiv = document.createElement('div');
    contentDiv.style.flex = '1';
    
    const strongEl = document.createElement('strong');
    strongEl.style.color = 'var(--text)';
    strongEl.textContent = `Badge Earned: ${badge.name}`;
    
    const pEl = document.createElement('p');
    pEl.style.cssText = 'color: var(--text-muted); margin: 4px 0 0 0; font-size: 12px;';
    pEl.textContent = badge.description;
    
    contentDiv.appendChild(strongEl);
    contentDiv.appendChild(pEl);
    toast.appendChild(iconEl);
    toast.appendChild(contentDiv);
    
    const container = document.querySelector('.toast-container') || createToastContainer();
    container.appendChild(toast);
    setTimeout(() => removeToast(toast), 6000);
};

// === Timed Exam Mode ===
window.examModes = {
    none: { name: 'Practice Mode', duration: 0 },
    quick: { name: 'Quick Test', duration: 5 * 60 },
    standard: { name: 'Standard Test', duration: 30 * 60 },
    exam: { name: 'Exam Simulation', duration: 60 * 60 },
    custom: { name: 'Custom Timer', duration: 0 }
};

window.startTimedQuiz = function(topic, category, mode = 'standard') {
    const examConfig = window.examModes[mode] || window.examModes.standard;
    sessionStorage.setItem('examMode', mode);
    sessionStorage.setItem('examDuration', examConfig.duration);
    sessionStorage.setItem('examStartTime', Date.now().toString());
    window.location.href = `quiz.html?topic=${encodeURIComponent(topic)}&category=${encodeURIComponent(category)}&mode=${mode}`;
};

window.getRemainingTime = function() {
    const startTime = parseInt(sessionStorage.getItem('examStartTime') || '0');
    const duration = parseInt(sessionStorage.getItem('examDuration') || '0');
    if (!startTime || !duration) return null;
    
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const remaining = duration - elapsed;
    return remaining > 0 ? remaining : 0;
};

window.formatTime = function(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

window.isExamMode = function() {
    return sessionStorage.getItem('examMode') && sessionStorage.getItem('examMode') !== 'none';
};
