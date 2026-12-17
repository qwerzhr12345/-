import { createRoot } from 'react-dom/client';
import App from './App';
import { MonitorPage } from './components/MonitorPage';
import './index.css';

// 不使用 StrictMode：本应用在挂载后会主动请求摄像头权限，开发模式下 StrictMode
// 的二次挂载/卸载会造成重复的 getUserMedia 请求与摄像头轨道竞态。
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('根节点不存在');

const path = window.location.pathname.replace(/\/+$/, '');
const isMonitorView =
  path.endsWith('/monitor') ||
  new URLSearchParams(window.location.search).get('monitor') === '1';

createRoot(rootElement).render(isMonitorView ? <MonitorPage /> : <App />);
