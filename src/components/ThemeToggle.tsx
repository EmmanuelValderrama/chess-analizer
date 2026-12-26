import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';

// index.html usa la misma clave para aplicar el tema antes del primer pintado.
const THEME_KEY = 'jaquescout_theme_v1';

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  // Sin transiciones durante el cambio, para que toda la página pase a la vez.
  root.classList.add('theme-switching');
  root.dataset.theme = theme;
  void getComputedStyle(root).color;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => root.classList.remove('theme-switching'))
  );
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#12291f' : '#1f5c43');
}

function hasSavedTheme(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark';
  } catch {
    return false;
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => applyTheme(theme), [theme]);

  // Sin una elección guardada, seguimos la preferencia del sistema.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (!hasSavedTheme()) setTheme(media.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? 'Activar modo oscuro' : 'Activar modo claro';
  const Icon = next === 'dark' ? Moon : Sun;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        setTheme(next);
        try {
          window.localStorage.setItem(THEME_KEY, next);
        } catch {
          // Sin almacenamiento, el tema dura lo que dure la pestaña.
        }
      }}
      className="p-2.5 text-white bg-white/12 hover:bg-white/25 rounded-xl transition-colors shrink-0"
    >
      <Icon className="w-5 h-5" />
    </button>
  );
}
