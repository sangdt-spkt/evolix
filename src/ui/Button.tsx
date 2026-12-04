import { splitProps, type JSX } from 'solid-js';
import { Icon, type IconName } from './Icon';
import css from './Button.module.css';

type Kind = 'default' | 'primary' | 'ghost';

type BtnProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; icon?: IconName };

export function Button(props: BtnProps) {
  const [own, rest] = splitProps(props, ['kind', 'icon', 'class', 'children']);
  return (
    <button type="button" class={`${css.btn} ${css[own.kind ?? 'default']} ${own.class ?? ''}`} {...rest}>
      {own.icon && <Icon name={own.icon} size={14} />}
      {own.children}
    </button>
  );
}

type IconBtnProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string; // required: icon-only buttons need an accessible name
  active?: boolean;
};

export function IconButton(props: IconBtnProps) {
  const [own, rest] = splitProps(props, ['icon', 'label', 'active', 'class']);
  return (
    <button
      type="button"
      aria-label={own.label}
      title={rest.title ?? own.label}
      aria-pressed={own.active}
      class={`${css.icon} ${own.active ? css.on : ''} ${own.class ?? ''}`}
      {...rest}
    >
      <Icon name={own.icon} />
    </button>
  );
}
