const API_BASE = '/api';

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  let body = options.body;

  if (body !== undefined && !(body instanceof FormData)) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (typeof body !== 'string') {
      body = JSON.stringify(body);
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    body,
    credentials: 'same-origin',
  });

  if (res.status === 204) {
    return null;
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data?.error?.details;
    throw err;
  }

  return data;
}

export function login(email, password) {
  return request('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function logout() {
  return request('/auth/logout', { method: 'POST' });
}

export function getMe() {
  return request('/auth/me');
}

export function listDocs() {
  return request('/docs');
}

export function createDoc(title) {
  return request('/docs', {
    method: 'POST',
    body: title ? { title } : {},
  });
}

export function getDoc(id) {
  return request(`/docs/${id}`);
}

export function updateDoc(id, payload) {
  return request(`/docs/${id}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteDoc(id) {
  return request(`/docs/${id}`, {
    method: 'DELETE',
  });
}

export function importDoc(file) {
  const formData = new FormData();
  formData.append('file', file);
  return request('/docs/import', {
    method: 'POST',
    body: formData,
  });
}

export function shareDoc(id, email, role = 'editor') {
  return request(`/docs/${id}/share`, {
    method: 'POST',
    body: { email, role },
  });
}

export function unshareDoc(id, userId) {
  return request(`/docs/${id}/share/${userId}`, {
    method: 'DELETE',
  });
}
