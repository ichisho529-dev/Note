import { useEffect } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { Journal } from './Journal';
import { SearchPage } from './SearchPage';
import { Review } from './Review';
import { Schedule } from './Schedule';
import { Growth } from './Growth';
import { Profile } from './Profile';
import { LinkGuide } from './LinkGuide';
import { dismissToast, go, useAsk, useRoute, useSettings, useToasts } from './hooks';
import { IconGrowth, IconJournal, IconProfile, IconSchedule } from './icons';

const TABS: Array<[string, ComponentType<{ size?: number }>, string]> = [
  ['', IconJournal, 'Journal'],
  ['schedule', IconSchedule, 'Schedule'],
  ['growth', IconGrowth, 'Growth'],
  ['profile', IconProfile, 'Profile'],
];

/** テーマ（自動/ライト/ダーク）を画面に反映する */
function useTheme() {
  const { theme } = useSettings();
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111111' : '#f6f5f2');
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [theme]);
}

export function App() {
  const route = useRoute();
  const toasts = useToasts();
  const asking = useAsk();
  useTheme();
  const top = route[0] ?? '';

  let page;
  let tab = top;
  switch (top) {
    case 'day': page = <Journal id={route[1]} />; tab = ''; break;
    case 'search': page = <SearchPage />; tab = ''; break;
    case 'review': page = <Review id={route[1]} />; tab = ''; break;
    case 'schedule': case 'today': page = <Schedule />; tab = 'schedule'; break;
    case 'growth': page = <Growth />; break;
    case 'profile': case 'settings': page = route[1] === 'link' ? <LinkGuide /> : <Profile />; tab = 'profile'; break;
    default: page = <Journal focus={top === 'new'} />; tab = '';
  }

  return (
    <>
      <main>{page}</main>
      <nav class="tabbar">
        {TABS.map(([path, Icon, label]) => (
          <button class={tab === path ? 'on' : ''} onClick={() => go(path)} aria-current={tab === path ? 'page' : undefined}>
            <Icon size={22} />
            <span class="tab-label">{label}</span>
          </button>
        ))}
      </nav>
      {asking && (
        <div class="modal-bg" onClick={() => asking.resolve(false)}>
          <div class="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <p>{asking.message}</p>
            <div class="modal-actions">
              <button class="btn ghost" onClick={() => asking.resolve(false)}>
                キャンセル
              </button>
              <button class={`btn ${asking.danger ? 'danger-fill' : 'primary'}`} onClick={() => asking.resolve(true)}>
                {asking.ok}
              </button>
            </div>
          </div>
        </div>
      )}
      <div class="toasts">
        {toasts.map((t) => (
          <div class="toast">
            <span>{t.message}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
