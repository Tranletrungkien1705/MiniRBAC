import React, { useEffect, useRef } from 'react';

export function ModalBackdrop({
  onClose,
  children,
  className = 'modal-backdrop',
  label,
  style
}) {
  const backdropMouseDown = useRef(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className={className}
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label={label || undefined}
      onMouseDown={(e) => {
        backdropMouseDown.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDown.current && e.target === e.currentTarget) {
          onClose?.();
        }
        backdropMouseDown.current = false;
      }}
    >
      {children}
    </div>
  );
}
