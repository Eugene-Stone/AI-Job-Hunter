import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { t } from '@/i18n';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  headerMeta?: ReactNode;
  size?: 'default' | 'wide';
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  headerActions,
  headerMeta,
  size = 'default',
}: ModalProps): ReactElement {
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const requestClose = useCallback((): void => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 160);
  }, [closing, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  return (
    <div
      className={closing ? 'modal-backdrop modal-backdrop--closing' : 'modal-backdrop'}
      onMouseDown={requestClose}
      role="presentation"
    >
      <div
        className={['modal', size === 'wide' ? 'modal--wide' : '', closing ? 'modal--closing' : '']
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal__header">
          <div className="modal__heading">
            <h2 className="modal__title">{title}</h2>
            {headerMeta ? <span className="modal__header-context">{headerMeta}</span> : null}
          </div>
          <div className="modal__header-actions">
            {headerActions}
            <button
              type="button"
              className="icon-button"
              onClick={requestClose}
              aria-label={t('common.close')}
            >
              ×
            </button>
          </div>
        </header>
        <div className="modal__body">{children}</div>
        {footer ? <footer className="modal__footer">{footer}</footer> : null}
      </div>
    </div>
  );
}
