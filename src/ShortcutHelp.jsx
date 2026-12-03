import { useEffect, useRef } from 'react';
import { Button } from 'antd';
import { shortcutGroups, SHORTCUT_PRESETS } from './shortcuts.js';

function display(binding) {
  return binding.replace('Mod', 'Ctrl/⌘').replace('Space', '空格').replace('ArrowLeft', '←')
    .replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
}

export default function ShortcutHelp({ preset, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog className="editor-dialog shortcut-dialog" ref={dialog} aria-labelledby="shortcut-dialog-title" onClose={onClose}>
      <div className="shortcut-dialog-head">
        <h2 id="shortcut-dialog-title">{SHORTCUT_PRESETS[preset].label} 快捷键</h2>
        <Button autoFocus autoInsertSpace={false} onClick={() => dialog.current.close()}>关闭</Button>
      </div>
      <dl className="shortcut-table">
        {shortcutGroups(preset).map(({ action, label, bindings }) => <div key={action}>
          <dt>{label}</dt><dd>{bindings.map((binding) => <kbd key={binding}>{display(binding)}</kbd>)}</dd>
        </div>)}
        <div><dt>横移时间轴</dt><dd><kbd>Ctrl/⌘ + 滚轮</kbd></dd></div>
        <div><dt>以鼠标位置缩放</dt><dd><kbd>Alt/Option + 滚轮</kbd></dd></div>
        <div><dt>切换快捷键套组</dt><dd><kbd>Alt+Shift+1/2/3</kbd></dd></div>
      </dl>
    </dialog>
  );
}
