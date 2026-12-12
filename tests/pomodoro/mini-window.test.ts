import { mount } from '@vue/test-utils';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import FocusPanelHeader from '../../src/components/Pomodoro/FocusPanelHeader.vue';
import MiniPomodoroCapsule from '../../src/components/Pomodoro/MiniPomodoroCapsule.vue';
import { MiniWindowManager } from '../../src/utils/mini-window';
import { formatPomodoroDisplayText } from '../../src/utils/pomodoro';

if (typeof (globalThis as any).PointerEvent === 'undefined') {
  (globalThis as any).PointerEvent = class PointerEvent extends MouseEvent {};
}

const wrappers: ReturnType<typeof mount>[] = [];

function render(component: any, props: Record<string, unknown> = {}) {
  const wrapper = mount(component, {
    props,
    attachTo: document.body,
  });
  wrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('FocusPanelHeader minimize entry', () => {
  it('renders minimize button and emits minimize event on click', async () => {
    const wrapper = render(FocusPanelHeader);
    const minBtn = wrapper.find('.pomo-header__minimize');
    expect(minBtn.exists()).toBe(true);

    await minBtn.trigger('click');
    expect(wrapper.emitted('minimize')).toBeTruthy();
    expect(wrapper.emitted('minimize')?.length).toBe(1);
  });
});

describe('MiniPomodoroCapsule component', () => {
  it('renders time and action buttons, and triggers actions', async () => {
    const wrapper = render(MiniPomodoroCapsule, { initialX: 150, initialY: 80 });

    const timeDisplay = wrapper.find('.time-display');
    expect(timeDisplay.exists()).toBe(true);
    expect(timeDisplay.text()).toBe('25:00');

    const pinBtn = wrapper.findAll('.btn-action')[0];
    const restoreBtn = wrapper.findAll('.btn-action')[1];
    const closeBtn = wrapper.findAll('.btn-action')[2];

    expect(pinBtn.exists()).toBe(true);
    expect(restoreBtn.exists()).toBe(true);
    expect(closeBtn.exists()).toBe(true);

    // Test restore
    await restoreBtn.trigger('click');
    expect(wrapper.emitted('restore')).toBeTruthy();

    // Test togglePin
    await pinBtn.trigger('click');
    expect(wrapper.emitted('togglePin')).toBeTruthy();

    // Test close
    await closeBtn.trigger('click');
    expect(wrapper.emitted('close')).toBeTruthy();
  });

  it('handles pointer drag and emits positionChange', async () => {
    const wrapper = render(MiniPomodoroCapsule, { initialX: 100, initialY: 100 });
    const root = wrapper.find('.mini-pomodoro-dom-root');

    root.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100, button: 0 }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 150, clientY: 160 }));
    window.dispatchEvent(new MouseEvent('pointerup'));

    expect(wrapper.emitted('positionChange')).toBeTruthy();
    const emittedPos = wrapper.emitted('positionChange')?.[0]?.[0] as { x: number; y: number };
    expect(emittedPos).toBeDefined();
    expect(emittedPos.x).toBe(150);
    expect(emittedPos.y).toBe(160);
  });
});

describe('MiniWindowManager lifecycle and synchronization', () => {
  let mockPlugin: any;

  beforeEach(() => {
    mockPlugin = {
      name: 'siyuan-time-spent',
      isElectron: false,
      settings: {
        
        pomodoroMiniPosition: { x: 200, y: 150 },
      },
      saveSettings: vi.fn().mockResolvedValue(undefined),
      openPomodoro: vi.fn(),
      pomodoroManager: {
        state: { value: 'running' },
        uiPhase: { value: 'focus' },
        isStopwatch: { value: false },
        remainingSeconds: { value: 1450 },
        elapsedSeconds: { value: 50 },
        breakRemainingSeconds: { value: 300 },
        preferredMinutes: { value: 25 },
        preferStopwatch: { value: false },
      },
    };
  });

  it('initializes and manages state synchronization', () => {
    const manager = new MiniWindowManager(mockPlugin);
    expect(manager.alwaysOnTop).toBe(true);

    manager.show();
    expect(manager.isOpen).toBe(true);

    // Toggle pin
    manager.setAlwaysOnTop(false);
    expect(manager.alwaysOnTop).toBe(false);
    // 不再持久化写回全局设置项

    manager.hide();
    expect(manager.isOpen).toBe(false);

    manager.destroy();
  });

  it('fallback DOM 模式下点击置顶与关闭不会双倍触发且支持再次显示', async () => {
    vi.useFakeTimers();
    const postedMessages: any[] = [];
    const origBC = globalThis.BroadcastChannel;
    const channelListeners: Array<(e: any) => void> = [];
    (globalThis as any).BroadcastChannel = class MockBC {
      onmessage: ((e: any) => void) | null = null;
      private listener: (e: any) => void;
      constructor() {
        this.listener = (e) => this.onmessage?.(e);
        channelListeners.push(this.listener);
      }
      postMessage(msg: any) {
        postedMessages.push(msg);
        for (const fn of channelListeners) {
          if (fn !== this.listener) fn({ data: msg });
        }
      }
      close() {}
    };

    try {
      const manager = new MiniWindowManager(mockPlugin);
      manager.show();
      const pinBtn = document.querySelector('.siyuan-pomodoro-mini-fallback-host .btn-action') as HTMLButtonElement;
      expect(pinBtn).toBeTruthy();

      // 单次点击置顶应仅切换一次 alwaysOnTop，而非双通道互相抵消
      pinBtn.click();
      expect(manager.alwaysOnTop).toBe(false);
      expect(postedMessages.some((m) => m.type === 'ACTION')).toBe(false);

      // 关闭后再次 show 应能正常显示胶囊内容
      const closeBtn = document.querySelectorAll('.siyuan-pomodoro-mini-fallback-host .btn-action')[2] as HTMLButtonElement;
      closeBtn.click();
      expect(manager.isOpen).toBe(false);
      manager.show();
      expect(manager.isOpen).toBe(true);
      expect(document.querySelector('.siyuan-pomodoro-mini-fallback-host .time-display')).toBeTruthy();

      manager.destroy();
    } finally {
      (globalThis as any).BroadcastChannel = origBC;
    }
  });

  it('拖拽保存坐标防抖且 idle 态显示中性色类', async () => {
    vi.useFakeTimers();
    mockPlugin.pomodoroManager.state.value = 'idle';
    mockPlugin.pomodoroManager.uiPhase.value = 'idle';
    const wrapper = render(MiniPomodoroCapsule, { initialX: 100, initialY: 100 });
    expect(wrapper.find('.time-display').classes()).toContain('phase-idle');

    const manager = new MiniWindowManager(mockPlugin);
    (manager as any).savePosition(10, 20);
    (manager as any).savePosition(30, 40);
    expect(mockPlugin.saveSettings).not.toHaveBeenCalled();

    vi.advanceTimersByTime(350);
    expect(mockPlugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(mockPlugin.settings.pomodoroMiniPosition).toEqual({ x: 30, y: 40 });
    manager.destroy();
  });

  it('formatPomodoroDisplayText 与 MiniWindowManager 主题口径一致', () => {
    expect(formatPomodoroDisplayText({
      state: 'idle',
      preferStopwatch: false,
      preferredMinutes: 25,
      isStopwatch: false,
      remainingSeconds: 0,
      elapsedSeconds: 0,
      breakRemainingSeconds: 0,
    })).toBe('25:00');
    expect(formatPomodoroDisplayText({
      state: 'idle',
      preferStopwatch: true,
      preferredMinutes: 25,
      isStopwatch: false,
      remainingSeconds: 0,
      elapsedSeconds: 0,
      breakRemainingSeconds: 0,
    })).toBe('00:00');
    expect(formatPomodoroDisplayText({
      state: 'running',
      preferStopwatch: false,
      preferredMinutes: 25,
      isStopwatch: true,
      remainingSeconds: 0,
      elapsedSeconds: 125,
      breakRemainingSeconds: 0,
    })).toBe('02:05');
    expect(formatPomodoroDisplayText({
      state: 'break',
      preferStopwatch: false,
      preferredMinutes: 25,
      isStopwatch: false,
      remainingSeconds: 0,
      elapsedSeconds: 0,
      breakRemainingSeconds: 95,
    })).toBe('01:35');

    // 复用 detectDarkMode()：思源原生 appearance.mode=1 优先于属性判定为 dark
    (window as any).siyuan = { config: { appearance: { mode: 1 } } };
    const posted: any[] = [];
    const manager = new MiniWindowManager(mockPlugin);
    (manager as any).channel = { postMessage: (msg: any) => posted.push(msg), close: vi.fn() };
    manager.broadcastState();
    expect(posted[0]?.themeMode).toBe('dark');
    expect(posted[0]?.displayText).toBe('24:10');
    delete (window as any).siyuan;
    manager.destroy();
  });
});
