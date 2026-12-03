// React Flow が出す操作ボタン・読み上げ文の日本語版（既定は英語）。
// 型は @xyflow/system の AriaLabelConfig（node_modules/@xyflow/system/dist/esm/constants.d.ts）。
import type { ReactFlowProps } from '@xyflow/react';

export const jaAriaLabelConfig: NonNullable<ReactFlowProps['ariaLabelConfig']> = {
  'node.a11yDescription.default':
    'Enter かスペースで選び、Delete で消します。Esc で選ぶのをやめます。',
  'node.a11yDescription.keyboardDisabled':
    'Enter かスペースで選びます。選んだあとは矢印キーで動かせます。Delete で消し、Esc で選ぶのをやめます。',
  'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) =>
    `${direction === 'up' ? '上' : direction === 'down' ? '下' : direction === 'left' ? '左' : '右'}へ動かしました（x ${x}、y ${y}）`,
  'edge.a11yDescription.default':
    'Enter かスペースで線を選び、Delete で消します。Esc で選ぶのをやめます。',
  'controls.ariaLabel': '図の拡大・縮小',
  'controls.zoomIn.ariaLabel': '拡大する',
  'controls.zoomOut.ariaLabel': '縮小する',
  'controls.fitView.ariaLabel': '全体を見る',
  'controls.interactive.ariaLabel': '図を固定する・固定を外す',
  'minimap.ariaLabel': '縮小図',
  'handle.ariaLabel': '線をつなぐ点',
};
