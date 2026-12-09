import React from 'react';

// 10-foot UI primitives: big type, high contrast, dark, no hover, visible focus.
export const C = {
  bg: '#0b0f17', panel: '#131a26', panel2: '#1b2434', text: '#f2f5fa', dim: '#8d9bb3',
  accent: '#6ea8ff', good: '#4ade80', warn: '#fbbf24', bad: '#f87171', rain: '#5aa9ff', feels: '#fbbf24', temp: '#f2f5fa',
};

export const Screen: React.FC<{ title?: string; step?: string; children: React.ReactNode; hint?: string }> = ({ title, step, children, hint }) => (
  <div style={{ position: 'fixed', inset: 0, background: C.bg, color: C.text, padding: '4vh 5vw', display: 'flex', flexDirection: 'column', fontFamily: 'Roboto, system-ui, sans-serif', overflow: 'hidden' }}>
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '2.5vh' }}>
      <div style={{ fontSize: 44, fontWeight: 700 }}>{title}</div>
      <div style={{ fontSize: 26, color: C.dim }}>{step}</div>
    </div>
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
    {hint && <div style={{ fontSize: 24, color: C.dim, marginTop: '2vh', textAlign: 'center' }}>{hint}</div>}
  </div>
);

export const Row: React.FC<{ focused?: boolean; children: React.ReactNode; right?: React.ReactNode; dim?: boolean }> = ({ focused, children, right, dim }) => (
  <div style={{
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24,
    padding: '16px 24px', marginBottom: 12, borderRadius: 14, fontSize: 34,
    background: focused ? C.panel2 : C.panel, border: `4px solid ${focused ? C.accent : 'transparent'}`,
    opacity: dim ? 0.55 : 1,
  }}>
    <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</div>
    {right !== undefined && <div style={{ color: C.dim, flexShrink: 0 }}>{right}</div>}
  </div>
);

export const Dots: React.FC<{ n: number; i: number }> = ({ n, i }) => (
  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12 }}>
    {Array.from({ length: n }).map((_, k) => (
      <div key={k} style={{ width: 14, height: 14, borderRadius: 7, background: k === i ? C.accent : C.panel2 }} />
    ))}
  </div>
);

export const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 10 }}>{children}</div>
);

export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ background: C.panel, borderRadius: 16, padding: '18px 22px', minHeight: 0, overflow: 'hidden', ...style }}>{children}</div>
);

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ margin: 'auto', fontSize: 38, color: C.dim, textAlign: 'center' }}>{children}</div>
);
