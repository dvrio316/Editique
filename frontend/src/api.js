// Small client for the Django API. In dev, Vite forwards /api and /media to Django (vite.config.js).
// Uses Django's session cookie + CSRF token, so no extra packages are needed.

export const API_BASE =
  typeof window !== 'undefined' && window.location.hostname.includes('vercel.app')
    ? 'https://editique.onrender.com'
    : '';

const getCookie = (name) => {

  const hit = document.cookie.split('; ').find((r) => r.startsWith(name + '='));
  return hit ? decodeURIComponent(hit.split('=')[1]) : '';
};

// A random id for this browser, used to track the free trial for guests.
export function getDeviceId() {
  try {
    let id = localStorage.getItem('deviceId');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('deviceId', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

async function request(path, { method = 'GET', json, form } = {}) {
  const headers = {};
  if (method !== 'GET') headers['X-CSRFToken'] = getCookie('csrftoken');
  let body;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form; // browser sets the multipart boundary
  }

  let res;
  try {
    res = await fetch(API_BASE + '/api' + path, { method, headers, body });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Is Django running?'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), {
      status: res.status,
      expired: data.expired,
    });
  }
  return data;
}

// Booth access calls. These do NOT throw on 402, because 402 means "show the paywall".
const boothCall = async (path, method = 'GET') => {
  let res;
  try {
    res = await fetch(API_BASE + '/api/booth' + path, {
      method,
      headers: { 'X-Device-Id': getDeviceId() },
    });
  } catch {
    return { status: 0, ok: false, data: {} };
  }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
};

export const booth = {
  status: () => boothCall('/status/'),
  start: () => boothCall('/start/', 'POST'),
  checkout: () => boothCall('/checkout/', 'POST'),
};

export const api = {
  csrf: () => request('/auth/csrf/'), // sets the csrftoken cookie
  me: () => request('/auth/me/'),
  register: (username, password) => request('/auth/register/', { method: 'POST', json: { username, password } }),
  login: (username, password) => request('/auth/login/', { method: 'POST', json: { username, password } }),
  logout: () => request('/auth/logout/', { method: 'POST' }),
  listStrips: () => request('/strips/'),
  saveStrip: (blob, title = '') => {
    const form = new FormData();
    form.append('image', blob, 'strip.png');
    form.append('title', title);
    return request('/strips/', { method: 'POST', form });
  },
  finishStrip: (blob, { title = '', origin, boothToken = '' } = {}) => {
    const form = new FormData();
    form.append('image', blob, 'strip.png');
    if (title) form.append('title', title);
    if (origin || typeof window !== 'undefined') {
      form.append('origin', origin || window.location.origin);
    }
    form.append('booth_token', boothToken);
    return request('/strips/finish/', { method: 'POST', form });
  },
  getSharedStrip: (token) => request(`/strips/shared/${token}/`),
  deleteStrip: (id) => request(`/strips/${id}/`, { method: 'DELETE' }),
};