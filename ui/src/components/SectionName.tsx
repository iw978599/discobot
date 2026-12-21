import type { CSSProperties } from 'react';
import Toggle from './Toggle';
import { useGlass } from '../hooks/useLook';
import { sentenceName } from '../services/sectionNames';

// The name of a box of controls.
export default function SectionName({ name }: { name: string }) {
  return <h3>{useGlass() ? sentenceName(name) : name}</h3>;
}

interface SwitchedProps { label: string; title?: string; checked: boolean; onChange: (checked: boolean) => void }

// The name of a box that can be off. In the Glass look the name is itself the switch, with a lamp beside
// it, so nothing that is off has a button that says On.
export function SwitchedName({ name, style, ...toggle }: SwitchedProps & { name: string; style?: CSSProperties }) {
  if (useGlass()) return <h3 className="name-switch-head"><NameSwitch name={sentenceName(name)} {...toggle} /></h3>;
  return (
    <>
      <h3 style={style}>{name}</h3>
      <Toggle className="synth-toggle" {...toggle}>On</Toggle>
    </>
  );
}

export function NameSwitch({ name, ...toggle }: SwitchedProps & { name: string }) {
  return <Toggle className="name-switch" {...toggle}><i className="name-lamp" aria-hidden="true" />{name}</Toggle>;
}
