import { describe, expect, it, vi } from 'vitest'
import { useFocusGoal } from '../../src/composables/useFocusGoal'

const STORAGE_KEY = 'siyuan_time_spent_focus_goal'

function makePlugin(overrides: Record<string, any> = {}) {
  return {
    saveData: vi.fn(async () => undefined),
    loadData: vi.fn(async () => null),
    ...overrides,
  } as any
}

describe('useFocusGoal', () => {
  it('初始值来自 localStorage，saveFocusGoal 双写并展示提示', () => {
    localStorage.setItem(STORAGE_KEY, '已有目标')
    const plugin = makePlugin()
    const goal = useFocusGoal({ plugin })
    expect(goal.focusGoal.value).toBe('已有目标')

    vi.useFakeTimers()
    goal.focusGoal.value = ' 新目标 '
    goal.saveFocusGoal()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('新目标')
    expect(plugin.saveData).toHaveBeenCalledWith('focus_goal.json', { goal: '新目标' })
    expect(goal.focusGoalSavedTip.value).toBe(true)
    vi.advanceTimersByTime(2000)
    expect(goal.focusGoalSavedTip.value).toBe(false)
    vi.useRealTimers()
    localStorage.removeItem(STORAGE_KEY)
  })

  it('confirmGoalEdit 写入、退出编辑态并提示保存成功', () => {
    const plugin = makePlugin()
    const goal = useFocusGoal({ plugin })
    goal.startEditingGoal()
    expect(goal.isEditingFocusGoal.value).toBe(true)
    goal.editGoalInput.value = ' 冲刺论文 '
    goal.confirmGoalEdit()
    expect(goal.focusGoal.value).toBe('冲刺论文')
    expect(goal.isEditingFocusGoal.value).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('冲刺论文')
    localStorage.removeItem(STORAGE_KEY)
  })

  it('cancelGoalEdit 撤销输入不落盘', () => {
    localStorage.setItem(STORAGE_KEY, '原目标')
    const plugin = makePlugin()
    const goal = useFocusGoal({ plugin })
    goal.startEditingGoal()
    goal.editGoalInput.value = '改一半'
    goal.cancelGoalEdit()
    expect(goal.isEditingFocusGoal.value).toBe(false)
    expect(goal.focusGoal.value).toBe('原目标')
    expect(plugin.saveData).not.toHaveBeenCalled()
    localStorage.removeItem(STORAGE_KEY)
  })

  it('selectGoalCandidate 直接选定候选目标', () => {
    const plugin = makePlugin()
    const goal = useFocusGoal({ plugin })
    goal.selectGoalCandidate('写完综述')
    expect(goal.focusGoal.value).toBe('写完综述')
    expect(goal.isEditingFocusGoal.value).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('写完综述')
    localStorage.removeItem(STORAGE_KEY)
  })

  it('clearFocusGoal 清空目标并保持编辑态', () => {
    localStorage.setItem(STORAGE_KEY, '待清除')
    const plugin = makePlugin()
    const goal = useFocusGoal({ plugin })
    goal.clearFocusGoal()
    expect(goal.focusGoal.value).toBe('')
    expect(goal.isEditingFocusGoal.value).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('')
    localStorage.removeItem(STORAGE_KEY)
  })

  it('restoreFromPlugin 仅在本地为空时采用插件侧目标', async () => {
    const plugin = makePlugin({ loadData: vi.fn(async () => ({ goal: '插件侧目标' })) })
    const goal = useFocusGoal({ plugin })
    await goal.restoreFromPlugin()
    expect(goal.focusGoal.value).toBe('插件侧目标')

    // 本地已有值时不覆盖
    localStorage.setItem(STORAGE_KEY, '本地优先')
    const goal2 = useFocusGoal({ plugin })
    await goal2.restoreFromPlugin()
    expect(goal2.focusGoal.value).toBe('本地优先')
    localStorage.removeItem(STORAGE_KEY)
  })
})
