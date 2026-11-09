/**
 * 专注目标 CRUD composable：localStorage 与插件 saveData 双写持久化，
 * 编辑态与提示计时器一并管理（从 Dashboard 抽出，行为不变）。
 */
import {
  getCurrentInstance,
  nextTick,
  onUnmounted,
  ref,
  type Ref,
} from 'vue'
import { showMessage } from 'siyuan'
import type TimeSpentPlugin from '../index'
import { t } from '../i18n'

const STORAGE_KEY_FOCUS_GOAL = 'siyuan_time_spent_focus_goal';

export interface UseFocusGoalOptions {
  /** 插件实例（可为 null：降级为仅 localStorage 持久化） */
  plugin: TimeSpentPlugin | null;
  /** 保存成功提示的展示时长（毫秒） */
  tipDurationMs?: number;
  /** 提示通道（宿主组件注入本地 Toast；缺省用思源 showMessage） */
  toast?: (msg: string) => void;
}

export interface FocusGoalBinding {
  focusGoal: Ref<string>;
  focusGoalSavedTip: Ref<boolean>;
  isEditingFocusGoal: Ref<boolean>;
  editGoalInput: Ref<string>;
  goalInputRef: Ref<HTMLInputElement | null>;
  saveFocusGoal: () => void;
  startEditingGoal: () => void;
  confirmGoalEdit: () => void;
  cancelGoalEdit: () => void;
  selectGoalCandidate: (candidate: string) => void;
  clearFocusGoal: () => void;
  /** 插件侧数据兜底恢复（focus_goal.json），供挂载后调用 */
  restoreFromPlugin: () => Promise<void>;
}

export function useFocusGoal(options: UseFocusGoalOptions): FocusGoalBinding {
  const { plugin, tipDurationMs = 2000, toast = showMessage } = options;

  const focusGoal = ref<string>(localStorage.getItem(STORAGE_KEY_FOCUS_GOAL) || '');
  const focusGoalSavedTip = ref<boolean>(false);
  const isEditingFocusGoal = ref<boolean>(false);
  const editGoalInput = ref<string>('');
  const goalInputRef = ref<HTMLInputElement | null>(null);
  let focusGoalTipTimer: ReturnType<typeof setTimeout> | null = null;

  // 组件作用域内使用时，卸载即清理提示计时器
  if (getCurrentInstance()) {
    onUnmounted(() => {
      if (focusGoalTipTimer) {
        clearTimeout(focusGoalTipTimer);
        focusGoalTipTimer = null;
      }
    });
  }

  const saveFocusGoal = () => {
    const val = focusGoal.value.trim();
    try {
      localStorage.setItem(STORAGE_KEY_FOCUS_GOAL, val);
      if (plugin && (plugin as any).saveData) {
        (plugin as any).saveData('focus_goal.json', { goal: val });
      }
    } catch (e) {
      // 忽略异常
    }
    focusGoalSavedTip.value = true;
    if (focusGoalTipTimer) clearTimeout(focusGoalTipTimer);
    focusGoalTipTimer = setTimeout(() => {
      focusGoalSavedTip.value = false;
    }, tipDurationMs);
  };

  const startEditingGoal = () => {
    editGoalInput.value = focusGoal.value;
    isEditingFocusGoal.value = true;
    nextTick(() => {
      goalInputRef.value?.focus();
      goalInputRef.value?.select();
    });
  };

  const confirmGoalEdit = () => {
    focusGoal.value = editGoalInput.value.trim();
    saveFocusGoal();
    isEditingFocusGoal.value = false;
    toast(t('saveGoalSuccess'));
  };

  const cancelGoalEdit = () => {
    isEditingFocusGoal.value = false;
    editGoalInput.value = focusGoal.value;
  };

  const selectGoalCandidate = (candidate: string) => {
    focusGoal.value = candidate;
    editGoalInput.value = candidate;
    saveFocusGoal();
    isEditingFocusGoal.value = false;
    toast(t('saveGoalSuccess'));
  };

  const clearFocusGoal = () => {
    focusGoal.value = '';
    editGoalInput.value = '';
    saveFocusGoal();
    isEditingFocusGoal.value = true;
    toast(t('clearGoalSuccess'));
    nextTick(() => {
      goalInputRef.value?.focus();
    });
  };

  const restoreFromPlugin = async () => {
    if (plugin && (plugin as any).loadData) {
      try {
        const data = await (plugin as any).loadData('focus_goal.json');
        if (data && data.goal && !focusGoal.value) {
          focusGoal.value = data.goal;
        }
      } catch (err) {
        // 忽略异常
      }
    }
  };

  return {
    focusGoal,
    focusGoalSavedTip,
    isEditingFocusGoal,
    editGoalInput,
    goalInputRef,
    saveFocusGoal,
    startEditingGoal,
    confirmGoalEdit,
    cancelGoalEdit,
    selectGoalCandidate,
    clearFocusGoal,
    restoreFromPlugin,
  };
}
