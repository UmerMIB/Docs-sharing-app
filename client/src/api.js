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

export async function exportDocMarkdown(id, fallbackTitle = 'document') {
  const res = await fetch(`${API_BASE}/docs/${id}/export?format=md`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    let message = `Export failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error?.message) message = data.error.message;
    } catch {}
    throw new Error(message);
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || `${fallbackTitle || 'document'}.md`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function listVersions(id) {
  return request(`/docs/${id}/versions`);
}

export function createVersion(id, label) {
  return request(`/docs/${id}/versions`, {
    method: 'POST',
    body: label ? { label } : {},
  });
}

export function restoreVersion(id, versionId) {
  return request(`/docs/${id}/versions/${versionId}/restore`, {
    method: 'POST',
  });
}

export function listComments(id) {
  return request(`/docs/${id}/comments`);
}

export function createComment(id, payload) {
  return request(`/docs/${id}/comments`, {
    method: 'POST',
    body: payload,
  });
}

export function updateCommentStatus(id, commentId, status) {
  return request(`/docs/${id}/comments/${commentId}`, {
    method: 'PATCH',
    body: { status },
  });
}

export function deleteComment(id, commentId) {
  return request(`/docs/${id}/comments/${commentId}`, {
    method: 'DELETE',
  });
}
