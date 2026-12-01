import { useEffect, useRef } from 'react';

// Fire TV remote -> semantic actions. Silk/WebView delivers D-pad as arrow keys, Select as
// Enter, Back as Escape/GoBack/keyCode 4, Menu as ContextMenu/keyCode 82, media keys as keyCodes.
export type RemoteAction = 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'menu' | 'playpause';

export function toAction(e: KeyboardEvent): RemoteAction | null {
  switch (e.key) {
    case 'ArrowUp': return 'up';
    case 'ArrowDown': return 'down';
    case 'ArrowLeft': return 'left';
    case 'ArrowRight': return 'right';
    case 'Enter': case ' ': return 'select';
    case 'Escape': case 'GoBack': case 'BrowserBack': case 'Backspace': return 'back';
    case 'ContextMenu': case 'F1': return 'menu';
    case 'MediaPlayPause': return 'playpause';
  }
  switch (e.keyCode) {
    case 4: return 'back';
    case 82: return 'menu';
    case 85: case 179: return 'playpause';
  }
  return null;
}

/** Subscribe to remote actions while mounted. The handler may change every render. */
export function useRemote(handler: (a: RemoteAction) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = toAction(e);
      if (!a) return;
      e.preventDefault();
      ref.current(a);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
