import { render } from 'preact';
import { App } from './ui/App';
import './styles.css';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.warn('SW登録に失敗', e));
  });
}

// ホーム画面から使っている場合は、データを消されにくくする
if (window.matchMedia('(display-mode: standalone)').matches) {
  navigator.storage?.persist?.().catch(() => {});
}

// アプリのように使うため、ピンチでの拡大を止める（iPhone の Safari は user-scalable=no を無視するため）
for (const ev of ['gesturestart', 'gesturechange']) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
