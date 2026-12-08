import axios from 'axios';

const backendOrigin = process.env.REACT_APP_BACKEND_ORIGIN;
const api = axios.create({ baseURL: backendOrigin, timeout: 15000 });

export function websocketUrl(path) {
  const url = new URL(path, backendOrigin || window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

export default api;
