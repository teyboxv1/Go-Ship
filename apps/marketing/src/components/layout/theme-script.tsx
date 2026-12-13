export const THEME_STORAGE_KEY = 'gs-theme';

/**
 * Runs before first paint: applies a saved theme choice so the page never flashes the wrong one.
 * Without a saved choice the system preference applies through CSS light-dark().
 */
const source = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}})()`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: source }} />;
}
