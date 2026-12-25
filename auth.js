// Gestion des comptes et de la session, entièrement côté navigateur (localStorage).
// - Les comptes créés sur register.html sont gardés dans localStorage (le mot de passe est haché).
// - "Remember Me" coché : la session est gardée dans localStorage, donc l'utilisateur
//   est connecté directement à sa prochaine visite, même après avoir fermé le navigateur.
// - "Remember Me" décoché : la session est gardée dans sessionStorage (effacée à la fermeture de l'onglet).

const USERS_KEY = 'loginform_users';
const SESSION_KEY = 'loginform_session';
const LAST_USER_KEY = 'loginform_last_username';

function readJSON(storage, key, fallback) {
    try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function writeJSON(storage, key, value) {
    try {
        storage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) {
        return false;
    }
}

const NEEDS_HTTPS = 'This page must be opened over HTTPS or from your computer.';
const ITERATIONS = 600000;
const MAX_FAILURES = 5;
const LOCK_MS = 30000;

const toHex = buffer => Array.from(new Uint8Array(buffer)).map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));

// PBKDF2 : volontairement lent, avec un sel différent par compte.
async function hashPassword(password, salt, iterations) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations }, key, 256));
}

async function newCredentials(password) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    return { salt, iterations: ITERATIONS, passwordHash: await hashPassword(password, salt, ITERATIONS) };
}

async function checkPassword(user, password) {
    if (user.salt) return user.passwordHash === await hashPassword(password, user.salt, user.iterations);
    // Ancien compte : SHA-256 sans sel, remplacé à la première connexion réussie.
    return user.passwordHash === toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)));
}

function getUsers() {
    return readJSON(localStorage, USERS_KEY, []);
}

function findUser(username) {
    const name = username.trim().toLowerCase();
    return getUsers().find(u => u.username.toLowerCase() === name);
}

async function registerUser(username, email, password) {
    if (!window.crypto || !crypto.subtle) return { ok: false, error: NEEDS_HTTPS };
    const credentials = await newCredentials(password);
    if (findUser(username)) {
        return { ok: false, error: 'This username is already taken.' };
    }
    const users = getUsers();
    users.push({
        username: username.trim(),
        email: email.trim(),
        ...credentials,
        createdAt: new Date().toISOString()
    });
    if (!writeJSON(localStorage, USERS_KEY, users)) {
        return { ok: false, error: 'Unable to save your account in this browser.' };
    }
    return { ok: true };
}

async function loginUser(username, password, remember) {
    if (!window.crypto || !crypto.subtle) return { ok: false, error: NEEDS_HTTPS };
    const user = findUser(username);
    if (user && user.lockedUntil > Date.now()) {
        const seconds = Math.ceil((user.lockedUntil - Date.now()) / 1000);
        return { ok: false, error: `Too many attempts. Try again in ${seconds} s.` };
    }
    const ok = Boolean(user) && await checkPassword(user, password);
    if (user) {
        const change = { failures: 0, lockedUntil: 0 };
        if (!ok) {
            change.failures = (findUser(username)?.failures || 0) + 1;
            if (change.failures >= MAX_FAILURES) Object.assign(change, { failures: 0, lockedUntil: Date.now() + LOCK_MS });
        } else if (user.iterations !== ITERATIONS) {
            Object.assign(change, await newCredentials(password));
        }
        writeJSON(localStorage, USERS_KEY, getUsers().map(u => u.username === user.username ? { ...u, ...change } : u));
    }
    // Même message dans les deux cas : on ne révèle pas quels comptes existent.
    if (!ok) return { ok: false, error: 'Incorrect username or password.' };
    startSession(user.username, remember);
    return { ok: true };
}

function startSession(username, remember) {
    const session = { username, loggedInAt: new Date().toISOString() };
    clearSession();
    writeJSON(remember ? localStorage : sessionStorage, SESSION_KEY, session);
    try { localStorage.setItem(LAST_USER_KEY, username); } catch (e) {}
}

function getSession() {
    const session = readJSON(localStorage, SESSION_KEY, null) || readJSON(sessionStorage, SESSION_KEY, null);
    // La session n'est valide que si le compte existe toujours
    if (session && findUser(session.username)) return session;
    return null;
}

function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
}

function getLastUsername() {
    try { return localStorage.getItem(LAST_USER_KEY) || ''; } catch (e) { return ''; }
}

// Ajoute « Show / Hide » à chaque champ de mot de passe.
function initPasswordToggles() {
    document.querySelectorAll('input[type="password"]').forEach(input => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'reveal';
        button.textContent = 'Show';
        button.setAttribute('aria-label', 'Show ' + input.getAttribute('aria-label').toLowerCase());
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.textContent = show ? 'Hide' : 'Show';
            button.setAttribute('aria-pressed', String(show));
        });
        input.after(button);
    });
}

function showMessage(element, text, type) {
    element.textContent = text;
    element.className = 'message ' + type;
}

// 3D vault door controller: pointer tilt, ring alignment, unlock swing, error scramble.
function initVault(options) {
    const opts = options || {};
    const lock = document.getElementById('vault-lock');
    const hinge = document.getElementById('vault-hinge');
    const door = document.getElementById('vault-door');
    const rings = lock
        ? Array.from(lock.querySelectorAll('.vault-ring')).sort((a, b) => Number(a.dataset.ring) - Number(b.dataset.ring))
        : [];
    const dots = Array.from(document.querySelectorAll('.status-dot'));
    const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    if (!door || !hinge || !lock) {
        return {
            setRings() {},
            scramble() {},
            unlock(done) { if (done) done(); },
            relock(done) { if (done) done(); }
        };
    }

    const baseRx = window.innerWidth <= 480 ? 1.5 : 2;
    const baseRy = window.innerWidth <= 480 ? 6 : 9;
    let targetRx = baseRx;
    let targetRy = baseRy;
    let targetPx = 0;
    let targetPy = 0;
    let curRx = baseRx;
    let curRy = baseRy;
    let curPx = 0;
    let curPy = 0;
    let rafId = null;
    let busy = false;
    let scrambleTimer = null;

    function isReduced() {
        return Boolean(motionQuery && motionQuery.matches);
    }

    function applyTransform() {
        door.style.setProperty('--tilt-x', curRx.toFixed(2) + 'deg');
        door.style.setProperty('--tilt-y', curRy.toFixed(2) + 'deg');
        lock.style.setProperty('--px', curPx.toFixed(2) + 'px');
        lock.style.setProperty('--py', curPy.toFixed(2) + 'px');
    }

    function stopLoop() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    function tick() {
        if (document.hidden || isReduced() || busy) {
            rafId = null;
            return;
        }
        curRx += (targetRx - curRx) * 0.1;
        curRy += (targetRy - curRy) * 0.1;
        curPx += (targetPx - curPx) * 0.1;
        curPy += (targetPy - curPy) * 0.1;
        applyTransform();

        const delta =
            Math.abs(targetRx - curRx) +
            Math.abs(targetRy - curRy) +
            Math.abs(targetPx - curPx) +
            Math.abs(targetPy - curPy);

        rafId = delta > 0.04 ? requestAnimationFrame(tick) : null;
    }

    function startLoop() {
        if (rafId === null && !document.hidden && !isReduced() && !busy) {
            rafId = requestAnimationFrame(tick);
        }
    }

    function onPointerMove(e) {
        if (isReduced() || busy || document.hidden) return;
        const nx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
        const ny = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
        targetRy = baseRy + nx * 9;
        targetRx = baseRx - ny * 7;
        targetPx = nx * 18;
        targetPy = ny * 14;
        startLoop();
    }

    function resetTilt() {
        targetRx = baseRx;
        targetRy = baseRy;
        targetPx = 0;
        targetPy = 0;
        startLoop();
    }

    // Pause animation loop when tab is hidden; resume cleanly when visible.
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopLoop();
        else startLoop();
    });

    if (motionQuery && motionQuery.addEventListener) {
        motionQuery.addEventListener('change', () => {
            if (isReduced()) {
                stopLoop();
                door.style.removeProperty('--tilt-x');
                door.style.removeProperty('--tilt-y');
                lock.style.removeProperty('--px');
                lock.style.removeProperty('--py');
            } else {
                startLoop();
            }
        });
    }

    if (!isReduced()) {
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('pointerleave', resetTilt);
    }

    if (opts.unlocked) {
        rings.forEach(r => r.classList.add('is-aligned'));
        dots.forEach(d => d.classList.add('is-valid'));
        lock.classList.add('is-unlocked');
        door.classList.add('is-armed');
    }

    function setRings(states) {
        let allValid = states.length > 0;
        rings.forEach((ring, i) => {
            const aligned = Boolean(states[i]);
            ring.classList.toggle('is-aligned', aligned);
            if (dots[i]) dots[i].classList.toggle('is-valid', aligned);
            if (i < states.length && !aligned) allValid = false;
        });
        lock.classList.toggle('is-armed', allValid);
        door.classList.toggle('is-armed', allValid);
    }

    function scramble() {
        if (isReduced()) return;
        clearTimeout(scrambleTimer);
        lock.classList.remove('is-scrambled');
        door.classList.remove('is-denied');
        void lock.offsetWidth;
        lock.classList.add('is-scrambled');
        door.classList.add('is-denied');
        scrambleTimer = setTimeout(() => {
            lock.classList.remove('is-scrambled');
            door.classList.remove('is-denied');
        }, 520);
    }

    function unlock(onDone) {
        if (busy) return;
        busy = true;
        stopLoop();
        clearTimeout(scrambleTimer);
        lock.classList.remove('is-scrambled');
        door.classList.remove('is-denied');
        rings.forEach(r => r.classList.add('is-aligned'));
        dots.forEach(d => d.classList.add('is-valid'));
        lock.classList.add('is-unlocked');
        door.classList.add('is-armed');

        const btn = door.querySelector('.btn');
        if (btn) {
            btn.disabled = true;
            btn.classList.add('is-unlocked');
        }

        if (isReduced()) {
            if (onDone) onDone();
            return;
        }

        // Flatten pointer tilt so the left-hinge swing reads cleanly in 3D.
        door.style.transition = 'transform 0.14s ease-out';
        door.style.setProperty('--tilt-x', '0deg');
        door.style.setProperty('--tilt-y', '0deg');

        setTimeout(() => {
            hinge.classList.add('is-open');
        }, 120);

        // Keep total transition within 700 ms before navigation.
        setTimeout(() => {
            if (onDone) onDone();
        }, 650);
    }

    function relock(onDone) {
        if (busy) return;
        busy = true;
        stopLoop();
        lock.classList.remove('is-unlocked', 'is-armed');
        door.classList.remove('is-armed');
        rings.forEach(r => r.classList.remove('is-aligned'));
        dots.forEach(d => d.classList.remove('is-valid'));

        if (isReduced()) {
            if (onDone) onDone();
            return;
        }

        setTimeout(() => {
            if (onDone) onDone();
        }, 420);
    }

    return { setRings, scramble, unlock, relock };
}
