export const SHORTCUT_PRESETS = {
  resolve: {
    label: 'DaVinci Resolve', select: 'A', trim: 'T', blade: 'B', snap: 'N', cut: 'Mod+B',
    lift: 'Backspace', ripple: 'Delete', copy: 'Mod+C', cutClipboard: 'Mod+X', paste: 'Mod+V',
    zoomFit: 'Shift+Z', fullscreen: 'Mod+F', openProject: 'Mod+O',
  },
  premiere: { label: 'Premiere Pro', select: 'V', trim: 'B', blade: 'C', snap: 'S', cut: 'Mod+K', lift: 'Delete', ripple: 'Shift+Delete' },
  finalcut: { label: 'Final Cut Pro', select: 'A', trim: 'T', blade: 'B', snap: 'N', cut: 'Mod+B', lift: 'Shift+Backspace', ripple: 'Backspace' },
};

const COMMON = {
  Space: 'toggle', J: 'rewind', K: 'pause', L: 'play',
  ArrowLeft: 'previousFrame', 'Shift+ArrowLeft': 'previousFrames',
  ArrowRight: 'nextFrame', 'Shift+ArrowRight': 'nextFrames',
  ArrowUp: 'previousEdit', ArrowDown: 'nextEdit', Home: 'start', End: 'end', Enter: 'selectAtPlayhead',
  PageUp: 'panLeft', PageDown: 'panRight',
  'Mod+Shift+ArrowLeft': 'nudgeLeft', 'Mod+Shift+ArrowRight': 'nudgeRight',
  '=': 'zoomIn', '+': 'zoomIn', 'Shift++': 'zoomIn', '-': 'zoomOut',
  'Mod+Z': 'undo', 'Mod+Shift+Z': 'redo', 'Mod+Y': 'redo', 'Mod+S': 'save', Escape: 'clear',
};

const ACTION_LABELS = {
  select: '选择工具', trim: '波纹修剪', blade: '刀片工具', snap: '吸附开关',
  cut: '在播放头分割', lift: '删除并保留空隙', ripple: '波纹删除', clear: '取消选中',
  copy: '复制灯效', cutClipboard: '剪切灯效', paste: '粘贴到播放头处的空隙', openProject: '打开工程文件',
  toggle: '播放或暂停', rewind: '倒放灯效', pause: '暂停', play: '播放',
  previousFrame: '后退一帧', previousFrames: '后退十帧', nextFrame: '前进一帧', nextFrames: '前进十帧',
  previousEdit: '上一个剪辑点', nextEdit: '下一个剪辑点', start: '工程起点', end: '工程终点',
  panLeft: '时间轴视图向左横移', panRight: '时间轴视图向右横移',
  nudgeLeft: '选中灯效向左移一帧', nudgeRight: '选中灯效向右移一帧',
  selectAtPlayhead: '选中播放头处灯效', zoomIn: '放大时间轴', zoomOut: '缩小时间轴',
  zoomFit: '整段显示 / 恢复缩放', fullscreen: '全屏 / 退出全屏', save: '保存草稿', undo: '撤销', redo: '重做',
};

export function shortcutGroups(preset) {
  const actions = new Map();
  const add = (action, binding) => {
    if (!actions.has(action)) actions.set(action, []);
    actions.get(action).push(binding);
  };
  for (const [action, binding] of Object.entries(SHORTCUT_PRESETS[preset])) {
    if (action !== 'label') add(action, binding);
  }
  for (const [binding, action] of Object.entries(COMMON)) {
    if (binding !== 'Shift++') add(action, binding);
  }
  return Array.from(actions, ([action, bindings]) => ({ action, label: ACTION_LABELS[action], bindings }));
}

export function presetShortcut(event) {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return null;
  return { Digit1: 'resolve', Digit2: 'premiere', Digit3: 'finalcut' }[event.code] ?? null;
}

export function actionShortcut(event, preset) {
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  const binding = [event.ctrlKey || event.metaKey ? 'Mod' : '', event.altKey ? 'Alt' : '', event.shiftKey ? 'Shift' : '', key].filter(Boolean).join('+');
  const entry = Object.entries(SHORTCUT_PRESETS[preset]).find(([action, shortcut]) => action !== 'label' && shortcut === binding);
  return entry?.[0] ?? COMMON[binding];
}
