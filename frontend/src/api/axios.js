import axios from 'axios';

const api = axios.create({ timeout: 15000 });

export function websocketUrl(path) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

export default api;
