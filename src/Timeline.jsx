import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Dropdown, Select } from 'antd';
import { AudioOutlined, ColumnWidthOutlined, DownOutlined, FileTextOutlined, LinkOutlined, PlusOutlined, ScissorOutlined, SelectOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { cueAt, formatTime, frameAt, MODES, PREVIEW_FPS, secondsAt } from './cue-sheet.js';
import { prepareCueDrag } from './timeline-edit.js';
import CueOverview from './CueOverview.jsx';

export const ZOOM_LEVELS = [1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
const ZOOM_OPTIONS = ZOOM_LEVELS.map((value) => ({ value, label: value === 1 ? '整段' : `${value}×` }));
const TOOLS = [
  { id: 'select', label: '选择', icon: <SelectOutlined aria-hidden="true" /> },
  { id: 'trim', label: '波纹修剪', icon: <ColumnWidthOutlined aria-hidden="true" /> },
  { id: 'blade', label: '刀片', icon: <ScissorOutlined aria-hidden="true" /> },
];
const EMPTY_LYRICS = [];

function layoutLyrics(lyrics) {
  const rowEnds = [];
  const clips = lyrics.map((lyric) => {
    const available = rowEnds.findIndex((end) => end <= lyric.startMs);
    const row = available === -1 ? rowEnds.length : available;
    rowEnds[row] = lyric.endMs;
    return { lyric, row };
  });
  return { clips, rows: Math.max(1, rowEnds.length) };
}

const Ruler = memo(function Ruler({ duration, zoom, viewport }) {
  const [visibleTicks, setVisibleTicks] = useState(8);
  useEffect(() => {
    const element = viewport.current;
    const resize = new ResizeObserver(() => setVisibleTicks(Math.max(2, Math.min(8, Math.floor(element.clientWidth / 64)))));
    resize.observe(element);
    return () => resize.disconnect();
  }, [viewport]);

  const target = duration / Math.min(160, zoom * visibleTicks);
  const power = 10 ** Math.floor(Math.log10(target));
  const unit = Math.max(0.001, [1, 2, 5, 10].map((step) => step * power).find((step) => step >= target) ?? 10 * power);
  const ticks = Array.from({ length: Math.floor(duration / unit) + 1 }, (_, index) => index * unit);
  return ticks.filter((time) => time === 0 || time < duration - unit * 0.7).map((time) => (
    <span className="tick" key={time} style={{ left: `${100 * time / duration}%` }}>
      {formatTime(time, unit < 1)}
    </span>
  ));
});

const Waveform = memo(function Waveform({ duration, media, peaks }) {
  if (!media || media.status === 'error') return <span className="lane-hint">选择本地素材或导入视频网址</span>;
  if (!peaks) {
    const hint = media.kind === 'bilibili' && media.sync !== 'ready' ? 'B 站视频 · 手动定位可用' : '可跟随媒体播放';
    return <span className="lane-hint">{media.status === 'loading' ? '正在读取媒体…' : hint}</span>;
  }
  const path = peaks.map((peak, index) => `M${index + 0.5},${28 - peak * 25}v${Math.max(1, peak * 50)}`).join('');
  const width = `${100 * media.seconds / duration}%`;
  return (
    <svg className="waveform" aria-hidden="true" preserveAspectRatio="none" viewBox={`0 0 ${peaks.length} 56`} style={{ width }}>
      <path d={path} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});

function Playhead({ clock, duration, playing, viewport, content, browsing }) {
  const head = useRef(null);
  useEffect(() => {
    const scroll = viewport.current;
    const track = content.current;
    const line = head.current;
    let left = scroll.scrollLeft;
    let width;
    let visible;
    let last;

    function paint() {
      const position = Math.max(0, Math.min(width - 1, width * clock.read() / duration));
      if (position === last) return;
      last = position;
      line.style.transform = `translate3d(${position}px, 0, 0)`;
      if (playing && !browsing.current && width > visible && (position < left || position > left + visible - 12)) {
        left = Math.max(0, position - visible * 0.1);
        scroll.scrollLeft = left;
      }
    }

    function measure() {
      width = track.clientWidth;
      visible = scroll.clientWidth;
      paint();
    }

    const rememberScroll = () => { left = scroll.scrollLeft; };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(track);
    resize.observe(scroll);
    scroll.addEventListener('scroll', rememberScroll, { passive: true });
    const unsubscribe = clock.subscribe(paint);
    return () => {
      unsubscribe();
      resize.disconnect();
      scroll.removeEventListener('scroll', rememberScroll);
    };
  }, [browsing, clock, content, duration, playing, viewport]);
  return <div className="playhead" ref={head} aria-hidden="true" />;
}

const CueBlock = memo(function CueBlock({ cue, index, selected, duration, fps }) {
  const title = `${MODES[cue.mode]} · ${formatTime(secondsAt(cue.start_frame, fps), true)}`;
  const fill = cue.mode === 'gradient' ? `linear-gradient(100deg, ${cue.color}, ${cue.end_color})` : cue.color;
  return (
    <button
      type="button"
      className={`cue-block${cue.mode === 'off' ? ' cue-off' : ''}`}
      data-cue-index={index}
      style={{ left: `${100 * cue.start_frame / duration}%`, width: `${100 * (cue.end_frame - cue.start_frame) / duration}%`, '--cue-fill': fill }}
      aria-label={title}
      aria-pressed={selected}
      title={title}
    >
      <span className="cue-caption">{MODES[cue.mode]}</span>
      <span className="cue-edge cue-edge-start" data-edge="start" aria-hidden="true" />
      <span className="cue-edge cue-edge-end" data-edge="end" aria-hidden="true" />
    </button>
  );
});

export default function Timeline({
  ref, sheet, playback, media, peaks, selectedId, zoom, onZoom, tool, onTool, snapping, onSnap,
  shortcuts, onSelect, onEdit, onSplit, onAdd, onSeek, onColorPattern, onAddLyric, onEditLyric, onImportLyrics, onExportLyrics,
}) {
  const viewport = useRef(null);
  const content = useRef(null);
  const ghost = useRef(null);
  const gesture = useRef(null);
  const animation = useRef(null);
  const wheelAnchor = useRef(null);
  const browsing = useRef(false);
  const lyricMenuButton = useRef(null);
  const [lyricMenuOpen, setLyricMenuOpen] = useState(false);
  const duration = secondsAt(sheet.duration_frames, sheet.fps);
  const lyrics = sheet.lyrics ?? EMPTY_LYRICS;
  const lyricLayout = useMemo(() => layoutLyrics(lyrics), [lyrics]);
  const lyricMenu = [
    { key: 'import', label: '导入 LRC / SRT' },
    { key: 'lrc', label: '导出 LRC', disabled: !lyrics.length },
    { key: 'srt', label: '导出 SRT', disabled: !lyrics.length },
  ];
  const dense = sheet.cues.length > 200;
  const selectedIndex = dense ? sheet.cues.findIndex((cue) => cue.id === selectedId) : -1;
  const rate = sheet.fps.numerator / sheet.fps.denominator;
  const rateLabel = Number.isInteger(rate) ? rate : `${sheet.fps.numerator}/${sheet.fps.denominator}`;

  useImperativeHandle(ref, () => ({
    pan(direction) {
      const element = viewport.current;
      if (element.scrollWidth <= element.clientWidth) return false;
      if (!gesture.current) {
        browsing.current = true;
        element.scrollLeft += direction * element.clientWidth * 0.8;
      }
      return true;
    },
    revealFrame(frame) {
      const element = viewport.current;
      const width = content.current.clientWidth;
      const visible = element.clientWidth;
      const position = Math.min(width - 1, width * frame / sheet.duration_frames);
      const inset = Math.min(16, visible * 0.1);
      if (position < element.scrollLeft + inset) element.scrollLeft = position - inset;
      else if (position >= element.scrollLeft + visible - inset) element.scrollLeft = position - visible + inset;
    },
  }), [sheet.duration_frames]);

  useLayoutEffect(() => {
    const element = viewport.current;
    const anchor = wheelAnchor.current;
    wheelAnchor.current = null;
    element.scrollLeft = anchor?.zoom === zoom
      ? element.scrollWidth * anchor.fraction - anchor.x
      : element.scrollWidth * playback.clock.read() / duration - element.clientWidth / 2;
  }, [duration, playback.clock, zoom]);

  useLayoutEffect(() => { browsing.current = false; }, [playback.playing]);

  useEffect(() => {
    const element = viewport.current;
    let pending = 0;
    let pan = 0;
    let scale = 0;
    let pointer = 0;
    function applyWheel() {
      pending = 0;
      if (pan) {
        element.scrollLeft += pan;
        pan = 0;
      }
      if (Math.abs(scale) < 10) return;
      const index = ZOOM_LEVELS.indexOf(zoom) - Math.sign(scale);
      scale = 0;
      const next = ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index))];
      if (next === zoom) return;
      const x = Math.max(0, Math.min(element.clientWidth, pointer - element.getBoundingClientRect().left));
      wheelAnchor.current = { x, fraction: (element.scrollLeft + x) / element.scrollWidth, zoom: next };
      onZoom(next);
    }
    function onWheel(event) {
      if (!event.altKey && !event.ctrlKey && !event.metaKey) return;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? element.clientWidth : 1;
      const delta = (event.deltaY || event.deltaX) * unit;
      if (!delta || event.defaultPrevented) return;
      event.preventDefault();
      if (gesture.current) return;
      browsing.current = true;
      if (event.altKey) {
        scale += delta;
        pointer = event.clientX;
      } else {
        pan += delta;
      }
      if (!pending) pending = requestAnimationFrame(applyWheel);
    }
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(pending);
    };
  }, [onZoom, zoom]);

  useLayoutEffect(() => () => cancelAnimationFrame(animation.current), []);

  function frameFromScreen(active, clientX) {
    const x = clientX - active.left + viewport.current.scrollLeft - active.scroll;
    return Math.max(0, Math.min(sheet.duration_frames, Math.round(x * active.framesPerPixel)));
  }

  function startPointer(event) {
    if (event.button !== 0 || gesture.current || event.target.closest('[data-lyric]')) return;
    if (event.pointerType === 'mouse') {
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
    }
    const { left, width } = content.current.getBoundingClientRect();
    const active = { left, framesPerPixel: sheet.duration_frames / width, scroll: viewport.current.scrollLeft, pointer: event.pointerId, x: event.clientX };
    active.originFrame = frameFromScreen(active, event.clientX);
    active.originX = event.clientX;
    active.button = event.target.closest('[data-cue-index]');
    active.cue = active.button ? sheet.cues[Number(active.button.dataset.cueIndex)] : null;
    if (!active.cue && dense && event.target.closest('.cue-lane')) active.cue = cueAt(sheet.cues, active.originFrame);
    if (active.cue) {
      if (tool === 'blade') {
        onSplit(active.cue, active.originFrame);
        return;
      }
      onSelect(active.cue);
      active.edge = event.target.dataset.edge;
      if (!active.button) {
        const { start_frame: from, end_frame: to } = active.cue;
        const hit = Math.min(9 * active.framesPerPixel, (to - from) / 4);
        if (active.originFrame - from < hit) active.edge = 'start';
        else if (to - active.originFrame <= hit) active.edge = 'end';
      }
      if (tool === 'trim' && !active.edge) return;
      active.ripple = tool === 'trim';
      active.calculate = prepareCueDrag(sheet, active.cue, active.edge, active.ripple, snapping, frameAt(playback.clock.read(), sheet.fps), active.framesPerPixel);
    } else {
      onSeek(secondsAt(active.originFrame, sheet.fps));
    }
    gesture.current = active;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function previewPointer(active) {
    const frame = frameFromScreen(active, active.x);
    if (!active.cue) {
      const seconds = secondsAt(frame, sheet.fps);
      if (seconds !== playback.clock.read()) onSeek(seconds);
      return;
    }
    if (!active.moved && Math.abs(active.x - active.originX) < 3) return;
    active.moved = true;
    const previous = active.range;
    const range = active.calculate(frame - active.originFrame);
    const preview = ghost.current;
    const length = range.end - range.start;
    if (!previous || length !== previous.end - previous.start) preview.style.width = `${length / active.framesPerPixel}px`;
    if (previous?.start !== range.start) preview.style.transform = `translate3d(${range.start / active.framesPerPixel}px, 0, 0)`;
    if (!previous) {
      if (active.button) active.button.dataset.dragging = 'true';
      preview.hidden = false;
    }
    active.range = range;
  }

  function movePointer(event) {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    active.x = event.clientX;
    if (animation.current === null) {
      animation.current = requestAnimationFrame(() => {
        animation.current = null;
        if (gesture.current === active) previewPointer(active);
      });
    }
  }

  function endGesture(apply) {
    const active = gesture.current;
    if (!active) return;
    cancelAnimationFrame(animation.current);
    animation.current = null;
    gesture.current = null;
    if (active.moved) {
      if (active.button) delete active.button.dataset.dragging;
      ghost.current.hidden = true;
    }
    if (apply && active.range) onEdit(active.cue, active.range, active.edge, active.ripple);
  }

  function finishPointer(event) {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    const apply = event.type === 'pointerup';
    if (apply && active.x !== event.clientX) {
      active.x = event.clientX;
      previewPointer(active);
    } else if (apply && animation.current !== null) {
      previewPointer(active);
    }
    endGesture(apply);
  }

  return (
    <section className="panel timeline-panel" aria-label="时间轴">
      <div className="panel-heading timeline-heading">
        <div className="timeline-title">
          <h2>时间轴 <span lang="en" aria-hidden="true">Timeline</span></h2>
          <span className="timeline-count">{sheet.cues.length} 个灯效</span>
        </div>
        <div className="timeline-view-settings">
          <span className="timeline-rate">工程 {rateLabel} fps · 预览 {PREVIEW_FPS} fps</span>
          <Select aria-label="时间轴缩放" value={zoom} options={ZOOM_OPTIONS} onChange={onZoom} popupMatchSelectWidth={false} virtual={false} />
        </div>
      </div>
      <div className="timeline-tools">
        <div className="timeline-edit-tools" role="group" aria-label="编辑工具">
          {TOOLS.map(({ id, label, icon }) => <Button key={id} icon={icon} type="text" aria-pressed={tool === id} onClick={() => onTool(id)} title={`${label} · ${shortcuts[id]}`}>{label}</Button>)}
          <Button icon={<LinkOutlined aria-hidden="true" />} type="text" aria-pressed={snapping} onClick={onSnap} title={`吸附 · ${shortcuts.snap}`}>吸附</Button>
        </div>
        <div className="timeline-edit-tools" role="group" aria-label="灯效编辑">
          <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} onClick={onAdd}>添加灯效</Button>
          <Button onClick={onColorPattern}>多色灯效</Button>
        </div>
        <div className="timeline-edit-tools" role="group" aria-label="歌词编辑">
          <Button icon={<PlusOutlined aria-hidden="true" />} onClick={onAddLyric}>添加歌词</Button>
          <Dropdown autoFocus trigger={['click']} open={lyricMenuOpen} onOpenChange={setLyricMenuOpen} menu={{
            items: lyricMenu,
            onClick: ({ key }) => (key === 'import' ? onImportLyrics() : onExportLyrics(key)),
            onKeyDown: (event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              const menu = event.currentTarget;
              setLyricMenuOpen(false);
              // Menu navigation can still apply a queued focus update on this frame.
              requestAnimationFrame(() => {
                if (menu.contains(document.activeElement) || document.activeElement === document.body) {
                  lyricMenuButton.current?.focus({ preventScroll: true });
                }
              });
            },
          }}>
            <Button ref={lyricMenuButton} aria-haspopup="menu" aria-expanded={lyricMenuOpen}>歌词文件 <DownOutlined aria-hidden="true" /></Button>
          </Dropdown>
        </div>
      </div>
      <div className="timeline-main" style={{ '--visible-lyric-rows': Math.min(3, lyricLayout.rows) }}>
        <div className="track-labels" aria-hidden="true">
          <div className="ruler-label">分∶秒</div>
          <div className="track-label"><AudioOutlined />媒体</div>
          <div className="track-label lyric-label"><FileTextOutlined />歌词</div>
          <div className="track-label"><ThunderboltOutlined />灯效</div>
        </div>
        <div className="timeline-scroll" ref={viewport}>
          <div
            className={`timeline-content tool-${tool}`}
            ref={content}
            style={{ width: `${zoom * 100}%` }}
            role="group"
            tabIndex={0}
            aria-label="时间轴定位"
            aria-describedby="timeline-shortcuts"
            onKeyDown={(event) => { if (event.key === 'Escape') endGesture(false); }}
            onPointerDown={startPointer}
            onPointerMove={movePointer}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            onLostPointerCapture={finishPointer}
            onClick={(event) => {
              const button = event.target.closest('[data-cue-index]');
              if (!event.detail && button) onSelect(sheet.cues[Number(button.dataset.cueIndex)]);
            }}
          >
            <div className="ruler"><Ruler duration={duration} zoom={zoom} viewport={viewport} /></div>
            <div className="wave-lane"><Waveform duration={duration} media={media} peaks={peaks} /></div>
            <div className="lyric-lane" role="group" aria-label="歌词轨" onDoubleClick={(event) => {
              if (!event.target.closest('[data-lyric]')) onAddLyric();
            }}>
              <div className="lyric-clips" style={{ '--lyric-rows': lyricLayout.rows }}>
                {!lyrics.length && <span className="lane-hint">在播放头处添加歌词，或导入 LRC / SRT</span>}
                {lyricLayout.clips.map(({ lyric, row }) => (
                  <button type="button" data-lyric className="lyric-block" key={lyric.id}
                    style={{ '--lyric-row': row, left: `${lyric.startMs / (10 * duration)}%`, width: `${(lyric.endMs - lyric.startMs) / (10 * duration)}%` }}
                    aria-label={`${formatTime(lyric.startMs / 1000, true)} ${lyric.text}`} title={lyric.text} onClick={() => onEditLyric(lyric)}>
                    <span>{lyric.text}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="cue-lane">
              {sheet.cues.length === 0 && <span className="lane-hint">在时间轴上定位，再添加灯效</span>}
              {dense && <CueOverview cues={sheet.cues} duration={sheet.duration_frames} viewport={viewport} content={content} />}
              {dense && selectedIndex >= 0 && <CueBlock cue={sheet.cues[selectedIndex]} index={selectedIndex} selected duration={sheet.duration_frames} fps={sheet.fps} />}
              {!dense && sheet.cues.map((cue, index) => (
                <CueBlock
                  key={cue.id}
                  cue={cue}
                  index={index}
                  selected={cue.id === selectedId}
                  duration={sheet.duration_frames}
                  fps={sheet.fps}
                />
              ))}
              <div className="cue-ghost" ref={ghost} hidden aria-hidden="true" />
            </div>
            <Playhead clock={playback.clock} duration={duration} playing={playback.playing} viewport={viewport} content={content} browsing={browsing} />
          </div>
        </div>
      </div>
      <div className="timeline-footer" id="timeline-shortcuts">
        <span><kbd>← / →</kbd> 逐帧</span>
        <span><kbd>Shift + ← / →</kbd> 十帧</span>
        <span><kbd>↑ / ↓</kbd> 剪辑点</span>
        <span><kbd>PageUp / PageDown</kbd> 放大后横移</span>
      </div>
    </section>
  );
}
