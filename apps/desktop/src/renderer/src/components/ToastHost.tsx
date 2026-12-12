import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { TOAST_EVENT, type ToastPayload, type ToastTone } from '@/lib/toast';

interface ToastItem extends ToastPayload {
  id: number;
}

let nextId = 1;

export function ToastHost(): ReactElement | null {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast = (event: Event): void => {
      const payload = (event as CustomEvent<ToastPayload>).detail;
      if (!payload?.text) return;
      const item = { id: nextId++, text: payload.text, tone: payload.tone };
      setItems((prev) => [...prev.slice(-2), item]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      }, 3200);
    };

    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  if (items.length === 0) return null;

  return createPortal(
    <div className="toast-host" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`toast toast--${item.tone as ToastTone}`}
          role={item.tone === 'error' ? 'alert' : 'status'}
        >
          {item.text}
        </div>
      ))}
    </div>,
    document.body,
  );
}
