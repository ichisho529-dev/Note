import { Home } from './Home';
import { Today } from './Today';
import { Browse } from './Browse';
import { Search } from './Search';
import { NoteDetail } from './NoteDetail';
import { Settings } from './Settings';
import { LinkGuide } from './LinkGuide';
import { dismissToast, go, useRoute, useToasts } from './hooks';

const TABS = [
  ['', '✏️', 'ノート'],
  ['today', '📅', '今日'],
  ['browse', '🗂', '整理'],
  ['search', '🔍', '検索'],
] as const;

export function App() {
  const route = useRoute();
  const toasts = useToasts();
  const top = route[0] ?? '';

  let page;
  switch (top) {
    case 'today': page = <Today />; break;
    case 'browse': page = <Browse route={route} />; break;
    case 'search': page = <Search />; break;
    case 'note': page = <NoteDetail id={route[1]} />; break;
    case 'settings': page = route[1] === 'link' ? <LinkGuide /> : <Settings />; break;
    default: page = <Home focus={top === 'new'} />;
  }
  const activeTab = top === 'new' || top === 'note' ? '' : top;

  return (
    <>
      <header class="app-header">
        <h1 onClick={() => go('')}>
          魔法のノート<span class="sparkle">✨</span>
        </h1>
        <button class={`icon-btn ${top === 'settings' ? 'on' : ''}`} onClick={() => go('settings')} aria-label="設定">
          ⚙️
        </button>
      </header>
      <main>{page}</main>
      <nav class="tabbar">
        {TABS.map(([path, icon, label]) => (
          <button class={activeTab === path ? 'on' : ''} onClick={() => go(path)}>
            <span class="tab-icon">{icon}</span>
            <span class="tab-label">{label}</span>
          </button>
        ))}
      </nav>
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
