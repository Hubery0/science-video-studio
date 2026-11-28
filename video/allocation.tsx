import React from 'react';
import type {z} from 'zod';
import {allocationFrame} from '../engine/allocation.mjs';
import type {allocationSchema} from '../engine/allocation.mjs';
import {alpha, type ThemeTokens} from './kit';

type AllocationVisual = z.infer<typeof allocationSchema>;

export type AllocationSceneProps = {
  visual: AllocationVisual;
  progress: number;
  seconds: number;
  fps: number;
  theme: ThemeTokens;
  portrait: boolean;
};

/**
 * 分金表：每一轮一行，当前行高亮，历史行压暗。
 * 用 DOM 而不是 SVG —— 数字需要清晰的字形与等宽对齐。
 */
export const AllocationScene: React.FC<AllocationSceneProps> = ({visual, progress, seconds, fps, theme, portrait}) => {
  const frame = allocationFrame(visual, {progress, seconds, fps});
  const columns = frame.columns.length;
  const numberSize = portrait ? (columns >= 6 ? 26 : 30) : 26;
  const labelWidth = portrait ? 64 : 76;

  return (
    <div style={{display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', width: '100%', padding: portrait ? '0 6px' : '0 10px'}}>
      <div style={{display: 'flex', alignItems: 'center', marginBottom: 10, fontFamily: theme.fonts.caption, fontSize: 12, letterSpacing: 1.5, color: theme.muted}}>
        <div style={{width: labelWidth}}/>
        <div style={{flex: 1, display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 4}}>
          {frame.columns.map(label => <div key={label} style={{textAlign: 'center'}}>{label}</div>)}
        </div>
      </div>

      <div style={{display: 'flex', flexDirection: 'column', gap: portrait ? 8 : 10}}>
        {frame.rows.map(row => (
          <div key={row.label} style={{
            display: 'flex', alignItems: 'center',
            padding: portrait ? '8px 4px' : '9px 6px',
            borderRadius: theme.surface.corners,
            background: row.emphasis ? alpha(theme.accent, 0.1) : 'transparent',
            border: `1px solid ${row.emphasis ? alpha(theme.accent, 0.45) : alpha(theme.muted, 0.18)}`,
            opacity: row.t,
            transform: `translateY(${(1 - row.t) * 10}px)`,
          }}>
            <div style={{
              width: labelWidth, flex: '0 0 auto',
              fontFamily: theme.fonts.caption, fontSize: portrait ? 14 : 13,
              color: row.emphasis ? theme.accent : theme.muted,
              fontWeight: row.emphasis ? 700 : 500,
            }}>{row.label}</div>

            <div style={{flex: 1, display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 4}}>
              {row.cells.map((cell, index) => {
                const inactive = cell.value === null;
                const color = inactive
                  ? alpha(theme.muted, 0.35)
                  : cell.zero
                    ? alpha(theme.muted, 0.75)
                    : row.emphasis
                      ? theme.accent
                      : theme.foreground;
                return (
                  <div key={index} style={{
                    textAlign: 'center',
                    fontFamily: theme.fonts.caption,
                    fontSize: numberSize,
                    fontWeight: cell.zero || inactive ? 400 : 700,
                    letterSpacing: -0.5,
                    color,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.15,
                  }}>{inactive ? '—' : cell.count}</div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div style={{marginTop: 12, fontFamily: theme.fonts.caption, fontSize: 12, color: alpha(theme.muted, 0.85), textAlign: 'right'}}>
        每一行都是"如果只剩这几个人"时的最优解
      </div>
    </div>
  );
};
