const BASE = 'https://jsonplaceholder.typicode.com';
const DEFAULT_TIMEOUT_MS = 8000;


function ensureOk(response) {
    if (!response || typeof response.status !== 'number') {
        throw new Error('Invalid response object');
    }
    if (!response.ok) {
        const err = new Error(`HTTP error: ${response.status} ${response.statusText || ''}`.trim());
        err.status = response.status;
        throw err;
    }
    return response;
}

async function parseJson(response) {
    ensureOk(response);
    const ct = response.headers && response.headers.get ? response.headers.get('content-type') : null;
    if (ct && !ct.includes('application/json')) {

    }
    return await response.json();
}

function withTimeout(promise, ms = DEFAULT_TIMEOUT_MS) {
    if (ms <= 0) return promise;
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout after ${ms} ms`)), ms);
    });
    return Promise.race([promise.finally(() => clearTimeout(timer)), timeoutPromise]);
}

async function fetchJson(url, { method = 'GET', timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}) {
    if (typeof url !== 'string') throw new TypeError('url must be a string');
    const p = fetchImpl(url, { method });
    const response = await withTimeout(p, timeoutMs);
    return parseJson(response);
}

function onceCallback(cb) {
    let called = false;
    return (...args) => {
        if (called) return;
        called = true;
        try {
            cb(...args);
        } catch (e) {
            setTimeout(() => { throw e; }, 0);
        }
    };
}

function fetchWithCallback(url, callback, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    if (typeof callback !== 'function') throw new TypeError('callback must be a function');
    if (typeof url !== 'string') return callback(new TypeError('url must be a string'));
    const safeCb = onceCallback(callback);
    const useTimeout = typeof timeoutMs === 'number' && timeoutMs > 0;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const signal = controller ? controller.signal : undefined;

    let timer = null;
    if (useTimeout && controller) {
        timer = setTimeout(() => {
            try { controller.abort(); } catch (e) { /* ignore */ }
            safeCb(new Error(`Timeout after ${timeoutMs} ms`));
        }, timeoutMs);
    } else if (useTimeout && !controller) {
        timer = setTimeout(() => {
            safeCb(new Error(`Timeout after ${timeoutMs} ms`));
        }, timeoutMs);
    }
    fetchImpl(url, { signal })
        .then((res) => {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            try {
                ensureOk(res);
                return res.json();
            } catch (err) {
                throw err;
            }
        })
        .then((data) => safeCb(null, data))
        .catch((err) => {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }

            if (err && (err.name === 'AbortError' || err.name === 'DOMException' && /aborted/i.test(err.message || ''))) {
                return safeCb(new Error(`Timeout after ${timeoutMs} ms`));
            }

            safeCb(err instanceof Error ? err : new Error(String(err)));
        });
}

function sortPostsByTitleLengthDesc(posts) {
    if (!Array.isArray(posts)) throw new TypeError('posts must be an array');
    return posts
        .slice() // не мутируем исходник
        .sort((a, b) => {
            const la = (a && a.title) ? String(a.title).length : 0;
            const lb = (b && b.title) ? String(b.title).length : 0;
            return lb - la;
        });
}

function sortCommentsByAuthorName(comments) {
    if (!Array.isArray(comments)) throw new TypeError('comments must be an array');
    return comments
        .slice()
        .sort((a, b) => {
            const na = a && a.name ? String(a.name) : '';
            const nb = b && b.name ? String(b.name) : '';
            return na.localeCompare(nb, undefined, { sensitivity: 'base' });
        });
}

function getPostsWithCallback(callback, timeoutMs = DEFAULT_TIMEOUT_MS) {
    if (typeof callback !== 'function') throw new TypeError('callback must be a function');

    fetchWithCallback(`${BASE}/posts`, (err, data) => {
        if (err) return callback(err);
        if (!Array.isArray(data)) {
            return callback(new Error('Unexpected posts response: expected an array'));
        }
        try {
            const sorted = sortPostsByTitleLengthDesc(data);
            return callback(null, sorted);
        } catch (e) {
            return callback(e instanceof Error ? e : new Error(String(e)));
        }
    }, timeoutMs);
}

function getCommentsWithCallback(callback, timeoutMs = DEFAULT_TIMEOUT_MS) {
    if (typeof callback !== 'function') throw new TypeError('callback must be a function');

    fetchWithCallback(`${BASE}/comments`, (err, data) => {
        if (err) return callback(err);

        if (!Array.isArray(data)) {
            return callback(new Error('Unexpected comments response: expected an array'));
        }

        try {
            const sorted = sortCommentsByAuthorName(data);
            return callback(null, sorted);
        } catch (e) {
            return callback(e instanceof Error ? e : new Error(String(e)));
        }
    }, timeoutMs);
}


function pickUserFields(user) {
    if (!user || typeof user !== 'object') return null;
    const { id, name, username, email, phone } = user;
    return { id, name, username, email, phone };
}

function getUsersPromise(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    return fetchJson(`${BASE}/users`, { timeoutMs, fetchImpl })
        .then((data) => {
            if (!Array.isArray(data)) throw new Error('Unexpected users response');
            // выбор полей и фильтрация на случай неверных записей
            return data.map(pickUserFields).filter(Boolean);
        });
}


function getTodosIncompletePromise(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    return fetchJson(`${BASE}/todos`, { timeoutMs, fetchImpl })
        .then((data) => {
            if (!Array.isArray(data)) throw new Error('Unexpected todos response');
            return data.filter((t) => !t.completed); // keep falsy (false, null, undefined, 0) — likely false
        });
}


async function getPostsAsync(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    const data = await fetchJson(`${BASE}/posts`, { timeoutMs, fetchImpl });
    if (!Array.isArray(data)) throw new Error('Unexpected posts response');
    return sortPostsByTitleLengthDesc(data);
}

async function getCommentsAsync(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    const data = await fetchJson(`${BASE}/comments`, { timeoutMs, fetchImpl });
    if (!Array.isArray(data)) throw new Error('Unexpected comments response');
    return sortCommentsByAuthorName(data);
}

async function getUsersAsync(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    const data = await fetchJson(`${BASE}/users`, { timeoutMs, fetchImpl });
    if (!Array.isArray(data)) throw new Error('Unexpected users response');
    return data.map(pickUserFields).filter(Boolean);
}

async function getTodosIncompleteAsync(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    const data = await fetchJson(`${BASE}/todos`, { timeoutMs, fetchImpl });
    if (!Array.isArray(data)) throw new Error('Unexpected todos response');
    return data.filter((t) => !t.completed);
}


async function runAllAsync(timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch) {
    const [posts, comments, users, todos] = await Promise.all([
        getPostsAsync(timeoutMs, fetchImpl),
        getCommentsAsync(timeoutMs, fetchImpl),
        getUsersAsync(timeoutMs, fetchImpl),
        getTodosIncompleteAsync(timeoutMs, fetchImpl),
    ]);
    return { posts, comments, users, todos };
}

getPostsWithCallback((err, posts) => {
  if (err) return console.error('Posts (cb) error:', err);
  console.log('Top 5 posts by title length (callback):', posts.slice(0,5));
});

getCommentsWithCallback((err, comments) => {
  if (err) return console.error('Comments (cb) error:', err);
  console.log('First 5 comments sorted by author name (callback):', comments.slice(0,5));
});

getUsersPromise()
  .then(users => console.log('Users (promise):', users))
  .catch(err => console.error('Users (promise) error:', err));

getTodosIncompletePromise()
  .then(todos => console.log('Todos incomplete (promise) count:', todos.length))
  .catch(err => console.error('Todos (promise) error:', err));


;(async () => {
    try {
        const results = await runAllAsync();
        console.log('Posts (async) sample:', results.posts.slice(0,3));
        console.log('Comments (async) sample:', results.comments.slice(0,3));
        console.log('Users (async):', results.users);
        console.log('Todos incomplete (async) count:', results.todos.length);
    } catch (e) {
        console.error('runAllAsync error:', e);
    }
})();


const jsonPlaceholderClient = {
    // low-level
    fetchJson, withTimeout, ensureOk, parseJson,
    // callbacks
    fetchWithCallback, getPostsWithCallback, getCommentsWithCallback,
    // promises
    getUsersPromise, getTodosIncompletePromise,
    // async
    getPostsAsync, getCommentsAsync, getUsersAsync, getTodosIncompleteAsync, runAllAsync,
};
