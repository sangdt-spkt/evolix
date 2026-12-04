import css from './Resizer.module.css';

interface Props {
  /** 'x' = vertical bar resizing width; 'y' = horizontal bar resizing height. */
  axis: 'x' | 'y';
  /** Current size in px. */
  size: number;
  onSize: (px: number) => void;
  /** Panel grows when dragging left/up (e.g. bottom panel). */
  invert?: boolean;
  label: string;
}

/** Drag handle between two panes. Keyboard: arrows resize by 16px. */
export function Resizer(props: Props) {
  function onDown(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const start = props.axis === 'x' ? e.clientX : e.clientY;
    const base = props.size;
    const sign = props.invert ? -1 : 1;
    document.body.style.cursor = props.axis === 'x' ? 'col-resize' : 'row-resize';

    const move = (m: PointerEvent) => {
      const pos = props.axis === 'x' ? m.clientX : m.clientY;
      props.onSize(base + sign * (pos - start));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }

  function onKey(e: KeyboardEvent) {
    const grow = props.axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    const shrink = props.axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const sign = props.invert ? -1 : 1;
    if (e.key === grow) props.onSize(props.size + 16 * sign);
    else if (e.key === shrink) props.onSize(props.size - 16 * sign);
    else return;
    e.preventDefault();
  }

  return (
    <div
      role="separator"
      tabindex="0"
      aria-label={props.label}
      aria-orientation={props.axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(props.size)}
      class={props.axis === 'x' ? css.x : css.y}
      onPointerDown={onDown}
      onKeyDown={onKey}
    />
  );
}
