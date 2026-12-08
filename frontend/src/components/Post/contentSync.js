import api from '../../api/axios';

export async function fetchContentPage(path, options) {
  const { data } = await api.get(path, options);
  if (!Array.isArray(data?.results) || (data.next != null && typeof data.next !== 'string')) {
    throw new Error('Expected a paginated API response.');
  }
  const cursor = data.next ? new URL(data.next, window.location.origin).searchParams.get('cursor') : null;
  return { results: data.results, cursor };
}

export async function findRemoved(path, ids, signal) {
  const removed = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    const params = new URLSearchParams();
    batch.forEach(id => params.append('id', id));
    const { data } = await api.get(path, { params, signal });
    if (!Array.isArray(data?.ids)) {
      throw new Error('Expected a list of IDs from the API.');
    }
    const present = new Set(data.ids);
    removed.push(...batch.filter(id => !present.has(id)));
  }
  return removed;
}

export function schedulePresenceCheck(path, loadedIds, remove) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer;

  async function check() {
    try {
      const removed = await findRemoved(path, loadedIds.current, signal);
      if (!signal.aborted && removed.length) remove(removed);
    } catch {
      // A later check or a WebSocket reconnect can recover a missed deletion.
    } finally {
      if (!signal.aborted) timer = setTimeout(check, 60_000);
    }
  }

  timer = setTimeout(check, 60_000);
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
