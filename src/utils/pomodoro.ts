import type TimeSpentPlugin from '../index'
import type { TimeLog } from '../models/TimeLog'
import { showMessage } from 'siyuan'
import {
  computed,
  ref,
  shallowRef,
} from 'vue'
import { t } from '../i18n'
import {
  playBreakCompleteChord,
  playCycleCompleteChord,
  playPomodoroCompleteChord,
} from './audio'
import { pad2, toMmSs } from './format'
import Logger from './logger'

export type PomodoroState = 'idle' | 'running' | 'paused' | 'break'

/** 休息的正交分类轴：短休息 / 长休息。不并入 PomodoroState，避免改动所有既有 state 分支 */
export type BreakKind = 'short' | 'long'

/** 派生视图相位。UI 只认这一个轴，不直接读原始 state */
export type UiPhase = 'idle' | 'focus' | 'paused' | 'short-break' | 'long-break'

/**
 * 表盘走时基线：毫秒级已过时长、是否按墙钟推进、会话总时长与是否走秒环。
 * 表盘据此在两次 tick 之间做帧级插值，指针速度与真实钟表一致。
 */
export interface PomodoroTimeBasis {
  /** 会话已过毫秒；暂停时是暂停瞬间的快照 */
  elapsedMs: number
  /** 是否按墙钟推进：就绪、暂停都为 false */
  live: boolean
  /** 一整圈的毫秒数；休息阶段为休息总时长 */
  totalMs: number
  /** 正计时走秒环（一圈一分钟），倒计时与休息走整段进度 */
  sweep: boolean
}

/** 进度与走时基线计算的输入快照：把纯函数与 Vue ref 解耦，便于单测边界 */
export interface PomodoroProgressInput {
  state: PomodoroState
  isBreakPending: boolean
  breakTotalSeconds: number
  breakRemainingSeconds: number
  isStopwatch: boolean
  elapsedSeconds: number
  totalSeconds: number
  targetMinutes: number
}

/** 墙钟类计算额外需要的锚点与采样时刻 */
export interface PomodoroClockInput extends PomodoroProgressInput {
  now: number
  sessionStartTime: number
  targetEndTime: number
  pausedElapsedMs: number
}

/** 未冻结的归一化进度（0..1） */
export function computeRawProgressFrom(input: PomodoroProgressInput): number {
  if (input.state === 'break') {
    if (input.isBreakPending) return 0
    const total = input.breakTotalSeconds || 300
    return Math.max(0, Math.min(1, 1 - input.breakRemainingSeconds / total))
  }
  if (input.isStopwatch) {
    return (input.elapsedSeconds % 60) / 60
  }
  const total = input.totalSeconds || (input.targetMinutes * 60) || 1500
  return Math.max(0, Math.min(1, input.elapsedSeconds / total))
}

/** 当前会话的墙钟已过毫秒，暂停取暂停瞬间的快照 */
export function wallElapsedMsFrom(input: PomodoroClockInput): number {
  if (input.state === 'idle') return 0
  if (input.state === 'break') {
    if (input.isBreakPending) return 0
    const breakTotalMs = input.breakTotalSeconds * 1000
    return Math.max(0, input.now - (input.targetEndTime - breakTotalMs))
  }
  if (input.state === 'paused') return input.pausedElapsedMs
  return Math.max(0, input.now - input.sessionStartTime)
}

/** 现算一份走时基线：视图层读采样快照，本函数只负责数值口径 */
export function computeTimeBasisFrom(input: PomodoroClockInput): PomodoroTimeBasis {
  const sweep = input.isStopwatch && input.state !== 'break'
  return {
    elapsedMs: wallElapsedMsFrom(input),
    live: input.state !== 'idle' && input.state !== 'paused' && !input.isBreakPending,
    totalMs: input.state === 'break'
      ? input.breakTotalSeconds * 1000
      : input.totalSeconds * 1000,
    sweep,
  }
}

export interface PomodoroDisplayTextInput {
  state: PomodoroState
  preferStopwatch: boolean
  preferredMinutes: number
  isStopwatch: boolean
  remainingSeconds: number
  elapsedSeconds: number
  breakRemainingSeconds: number
}

/** 表盘与极简小窗共用的 mm:ss 文本格式化 */
export function formatPomodoroDisplayText(input: PomodoroDisplayTextInput): string {
  if (input.state === 'idle') {
    if (input.preferStopwatch) return '00:00'
    const mins = Math.max(1, Math.round(input.preferredMinutes || 25))
    return `${pad2(mins)}:00`
  }
  if (input.state === 'break') {
    return toMmSs(input.breakRemainingSeconds)
  }
  if (input.isStopwatch) {
    return toMmSs(input.elapsedSeconds)
  }
  return toMmSs(input.remainingSeconds)
}

export class PomodoroManager {
  private plugin: TimeSpentPlugin

  public state = ref<PomodoroState>('idle')
  public isStopwatch = ref<boolean>(false)
  public remainingSeconds = ref<number>(25 * 60)
  public totalSeconds = ref<number>(25 * 60)
  public elapsedSeconds = ref<number>(0)
  public targetMinutes = ref<number>(25)
  public currentDocId = ref<string | null>(null)
  public currentTaskId = ref<string | null>(null)
  public currentTaskTitle = ref<string | null>(null)

  // 休息阶段专属状态
  public breakRemainingSeconds = ref<number>(5 * 60)
  public breakTotalSeconds = ref<number>(5 * 60)
  public breakMinutes = ref<number>(5)

  // —— 番茄周期叙事 ——
  public cycleSize = ref<number>(4)
  public cycleCompleted = ref<number>(0)
  public breakKind = ref<BreakKind>('short')
  public isBreakPending = ref<boolean>(false)

  // —— 打断记录 ——
  public pendingNote = ref<string>('')
  public sessionNotes = ref<string[]>([])

  // —— 完成仪式 ——
  public lastCompletion = ref<{ at: number, minutes: number, cycleDone: boolean } | null>(null)
  public lastRecord = ref<{
    id: string
    startedAt: number
    durationSeconds: number
    status: 'saving' | 'saved' | 'error' | 'ignored'
  } | null>(null)

  public savedLogVersion = ref(0)

  // —— 待机意向（从组件下沉，供胶囊文本/表盘预览/快捷键/设置热更新共用）——
  public preferredMinutes = ref<number>(25)
  public preferStopwatch = ref<boolean>(false)

  private timerId: any = null
  private sessionStartTime: number = 0
  private targetEndTime: number = 0
  private pausedRemaining: number = 0
  /** 暂停瞬间的已过毫秒：表盘指针与墙钟恢复都以它为基线，暂停时长不计入 */
  private pausedElapsedMs: number = 0

  constructor(plugin: TimeSpentPlugin) {
    this.plugin = plugin
    const defaultWork = this.plugin.settings?.pomodoroWorkMinutes || 25
    this.targetMinutes.value = defaultWork
    this.remainingSeconds.value = defaultWork * 60
    this.totalSeconds.value = defaultWork * 60
    this.preferredMinutes.value = defaultWork

    const defaultBreak = this.plugin.settings?.pomodoroBreakMinutes || 5
    this.breakMinutes.value = defaultBreak
    this.breakRemainingSeconds.value = defaultBreak * 60
    this.breakTotalSeconds.value = defaultBreak * 60

    this.cycleSize.value = Math.max(2, Math.min(8, this.plugin.settings?.pomodoroCycleSize ?? 4))
    this.sampleTimeBasis()
  }

  /**
   * 派生视图相位
   */
  public uiPhase = computed<UiPhase>(() => {
    const s = this.state.value
    if (s === 'idle') return 'idle'
    if (s === 'paused') return 'paused'
    if (s === 'break') return this.breakKind.value === 'long' ? 'long-break' : 'short-break'
    return 'focus'
  })

  /**
   * 初始化新专注会话的通用前置状态（清理休息挂起态、按需回卷已完成轮次）
   */
  private beginFocusSession(
    docId?: string,
    taskMeta?: { taskId?: string; taskTitle?: string },
  ) {
    this.stopTimer()
    if (this.cycleCompleted.value >= this.cycleSize.value) {
      this.cycleCompleted.value = 0
    }
    this.isBreakPending.value = false
    this.breakKind.value = 'short'
    this.currentDocId.value = docId || this.plugin.timeTracker?.getCurrentDocId() || null
    this.currentTaskId.value = taskMeta?.taskId || null
    this.currentTaskTitle.value = taskMeta?.taskTitle || null
    this.sessionStartTime = Date.now()
    this.pausedElapsedMs = 0
    this.state.value = 'running'
    this.resetSessionContext()
  }

  /**
   * 启动自定义时长倒计时
   * @param minutes 设定的专注分钟数（支持任意自定义数值）
   * @param docId 关联笔记 ID
   * @param taskMeta 可选关联拾事任务块元数据
   */
  public start(
    minutes: number,
    docId?: string,
    taskMeta?: { taskId?: string; taskTitle?: string },
  ) {
    this.isStopwatch.value = false
    this.targetMinutes.value = minutes
    this.totalSeconds.value = minutes * 60
    this.remainingSeconds.value = minutes * 60
    this.beginFocusSession(docId, taskMeta)
    this.targetEndTime = this.sessionStartTime + minutes * 60 * 1000

    this.timerId = setInterval(() => this.tick(), 500)
    this.sampleTimeBasis()
    Logger.log(`Pomodoro started: ${minutes}m on doc: ${this.currentDocId.value}`)
  }

  /**
   * 启动正向秒表
   */
  public startStopwatch(
    docId?: string,
    taskMeta?: { taskId?: string; taskTitle?: string },
  ) {
    this.isStopwatch.value = true
    this.elapsedSeconds.value = 0
    this.beginFocusSession(docId, taskMeta)

    this.timerId = setInterval(() => this.tickStopwatch(), 500)
    this.sampleTimeBasis()
    Logger.log(`Stopwatch started on doc: ${this.currentDocId.value}`)
  }

  /**
   * 暂停倒计时或秒表
   */
  public pause() {
    if (this.state.value === 'running') {
      this.state.value = 'paused'
      this.pausedRemaining = this.remainingSeconds.value
      // 按墙钟与 targetEndTime 精确保留毫秒基线，避免暂停/恢复产生整秒累积误差
      this.pausedElapsedMs = this.isStopwatch.value
        ? Math.max(0, Date.now() - this.sessionStartTime)
        : Math.max(
            0,
            this.totalSeconds.value * 1000 - (this.targetEndTime - Date.now()),
          )
      this.stopTimer()
      this.sampleTimeBasis()
    }
  }

  /**
   * 继续倒计时或秒表
   */
  public resume() {
    if (this.state.value === 'paused') {
      this.state.value = 'running'
      // 把暂停区间从墙钟起点里剔除：指针续转与统计时长都不该含暂停
      this.sessionStartTime = Date.now() - this.pausedElapsedMs
      if (this.isStopwatch.value) {
        this.timerId = setInterval(() => this.tickStopwatch(), 500)
      } else {
        this.targetEndTime = Date.now() + this.pausedRemaining * 1000
        this.timerId = setInterval(() => this.tick(), 500)
      }
      this.sampleTimeBasis()
    }
  }

  /**
   * 提前完成并记录有效时长，随后直接回到待机就绪状态（不强制进入休息）
   */
  public finishEarly() {
    if (this.state.value === 'running' || this.state.value === 'paused') {
      const now = Date.now()
      // 暂停状态下直接使用暂停前已累计毫秒，避免将暂停期间计入有效专注
      const elapsedMs = this.state.value === 'paused'
        ? this.pausedElapsedMs
        : (now - this.sessionStartTime)
      const actualDuration = Math.max(1, Math.floor(elapsedMs / 1000))
      if (this.state.value === 'paused') {
        this.sessionStartTime = now - elapsedMs
      }
      this.advanceCycle()
      this.recordPomodoroSession(actualDuration, true)
      this.lastCompletion.value = {
        at: now,
        minutes: Math.round(actualDuration / 60),
        cycleDone: this.cycleCompleted.value >= this.cycleSize.value,
      }
      this.stopTimer()
      this.resetCoreTimers()
      this.sampleTimeBasis()
    }
  }

  /**
   * 放弃当前专注会话（不计入有效专注数据）
   */
  public discard() {
    this.stopTimer()
    this.reset()
  }

  /**
   * 开启短休息阶段
   */
  public startBreak(minutes?: number) {
    this.stopTimer()
    const breakMin = minutes || this.plugin.settings?.pomodoroBreakMinutes || 5
    this.breakKind.value = 'short'
    this.applyBreakWindow(breakMin)
    Logger.log(`Pomodoro break started: ${breakMin}m`)
  }

  /**
   * 开启长休息阶段（整轮番茄达成后）
   */
  public startLongBreak(minutes?: number) {
    this.stopTimer()
    const breakMin = minutes || this.plugin.settings?.pomodoroLongBreakMinutes || 15
    this.breakKind.value = 'long'
    this.applyBreakWindow(breakMin)

    if (this.plugin.settings.pomodoroSound !== false) {
      playCycleCompleteChord()
    }
    Logger.log(`Pomodoro long break started: ${breakMin}m`)
  }

  /**
   * 跳过休息直接回到就绪状态（长休息跳过时重置轮次）
   */
  public skipBreak() {
    if (this.state.value !== 'break') return
    const wasLong = this.breakKind.value === 'long'
    this.stopTimer()
    if (wasLong) {
      this.cycleCompleted.value = 0
    }
    this.isBreakPending.value = false
    this.reset()
  }

  /**
   * 延长休息时间
   */
  public extendBreak(extraMinutes: number = 5) {
    if (this.state.value === 'break') {
      this.breakTotalSeconds.value += extraMinutes * 60
      this.breakRemainingSeconds.value += extraMinutes * 60
      this.targetEndTime += extraMinutes * 60 * 1000
      this.sampleTimeBasis()
    }
  }

  /**
   * 设置整轮番茄数（设置面板热更新入口）
   */
  public setCycleSize(n: number) {
    this.cycleSize.value = Math.max(2, Math.min(8, n))
    // 夹紧已完成数，防止轮次轨道渲染越界
    if (this.cycleCompleted.value > this.cycleSize.value) {
      this.cycleCompleted.value = this.cycleSize.value
    }
  }

  /**
   * 记录一次打断原因（trim 去空，单次会话最多 5 条）
   */
  public recordInterruption(text: string) {
    const trimmed = (text || '').trim()
    if (!trimmed) return
    if (this.sessionNotes.value.length >= 5) return
    this.sessionNotes.value.push(trimmed)
    this.pendingNote.value = ''
  }

  /**
   * 未冻结的归一化进度，供视图层使用
   */
  public computeRawProgress(): number {
    return computeRawProgressFrom({
      state: this.state.value,
      isBreakPending: this.isBreakPending.value,
      breakTotalSeconds: this.breakTotalSeconds.value,
      breakRemainingSeconds: this.breakRemainingSeconds.value,
      isStopwatch: this.isStopwatch.value,
      elapsedSeconds: this.elapsedSeconds.value,
      totalSeconds: this.totalSeconds.value,
      targetMinutes: this.targetMinutes.value,
    })
  }

  private tick() {
    const now = Date.now()
    const diff = Math.max(0, Math.ceil((this.targetEndTime - now) / 1000))
    this.remainingSeconds.value = diff
    this.elapsedSeconds.value = Math.max(
      0,
      this.totalSeconds.value - diff,
    )

    if (diff <= 0) {
      this.handleComplete()
    }
    this.sampleTimeBasis()
  }

  private tickStopwatch() {
    const now = Date.now()
    this.elapsedSeconds.value = Math.max(
      0,
      Math.ceil((now - this.sessionStartTime) / 1000),
    )
    this.sampleTimeBasis()
  }

  private tickBreak() {
    const now = Date.now()
    const diff = Math.max(0, Math.ceil((this.targetEndTime - now) / 1000))
    this.breakRemainingSeconds.value = diff

    if (diff <= 0) {
      this.handleBreakComplete()
    }
    this.sampleTimeBasis()
  }

  private handleComplete() {
    this.stopTimer()
    const duration = this.targetMinutes.value * 60
    this.advanceCycle()
    this.recordPomodoroSession(duration, false)

    // 播放提示音
    if (this.plugin.settings?.pomodoroSound !== false) {
      playPomodoroCompleteChord()
    }

    // 提示完成
    if (this.plugin.settings?.pomodoroNotification !== false) {
      showMessage(t('pomodoroCompletedMsg'), 8000, 'info')
    }

    this.lastCompletion.value = {
      at: Date.now(),
      minutes: Math.round(duration / 60),
      cycleDone: this.cycleCompleted.value >= this.cycleSize.value,
    }

    this.prepareBreak()
  }

  private handleBreakComplete() {
    this.stopTimer()
    if (this.plugin.settings?.pomodoroSound !== false) {
      playBreakCompleteChord()
    }

    if (this.breakKind.value === 'long') {
      this.cycleCompleted.value = 0
      showMessage(t('pomodoroLongBreakEnded'), 6000, 'info')
    } else {
      showMessage(t('pomodoroBreakEnded'), 6000, 'info')
    }
    this.reset()
  }

  /**
   * 专注完成后准备休息（未开启自动休息时挂起，等待用户主动点击开始）
   */
  public prepareBreak() {
    this.stopTimer()
    const isLong = this.cycleCompleted.value >= this.cycleSize.value
    this.breakKind.value = isLong ? 'long' : 'short'
    const breakMin = isLong
      ? (this.plugin.settings?.pomodoroLongBreakMinutes || 15)
      : (this.plugin.settings?.pomodoroBreakMinutes || 5)

    this.breakMinutes.value = breakMin
    this.breakTotalSeconds.value = breakMin * 60
    this.breakRemainingSeconds.value = breakMin * 60
    this.state.value = 'break'
    this.isBreakPending.value = true
    this.sampleTimeBasis()
    Logger.log(`Pomodoro break prepared (waiting for manual start): ${breakMin}m`)
  }

  /**
   * 主动启动休息倒计时
   */
  public startBreakCountdown() {
    if (this.state.value === 'break' && this.isBreakPending.value) {
      this.isBreakPending.value = false
      const breakMin = this.breakMinutes.value || 5
      this.sessionStartTime = Date.now()
      this.targetEndTime = this.sessionStartTime + this.breakRemainingSeconds.value * 1000
      this.timerId = setInterval(() => this.tickBreak(), 500)
      this.sampleTimeBasis()
      Logger.log(`Pomodoro break started: ${breakMin}m`)
    }
  }

  /**
   * 推进一轮计数
   */
  private advanceCycle() {
    this.cycleCompleted.value += 1
  }

  private applyBreakWindow(breakMin: number) {
    this.isBreakPending.value = false
    this.breakMinutes.value = breakMin
    this.breakTotalSeconds.value = breakMin * 60
    this.breakRemainingSeconds.value = breakMin * 60
    this.sessionStartTime = Date.now()
    this.targetEndTime = this.sessionStartTime + breakMin * 60 * 1000
    this.state.value = 'break'

    this.timerId = setInterval(() => this.tickBreak(), 500)
    this.sampleTimeBasis()
  }

  /**
   * 重置本会话的打断备注与完成仪式上下文（会话启动与整体重置共用）
   */
  private resetSessionContext() {
    this.sessionNotes.value = []
    this.pendingNote.value = ''
    this.lastCompletion.value = null
    this.lastRecord.value = null
  }

  /**
   * 走时基线快照。墙钟时间本身不可响应，所以由 tick 与状态切换处主动采样：
   * 视图层读这个 ref，才不会把毫秒锚点缓存成上次求值时的旧值
   * （那会让每次重开面板，指针都回到 0 点重新起步）。
   * 采样点漏一次不要紧——下一次 tick 会在 500ms 内把它纠正回来。
   */
  public timeBasis = shallowRef<PomodoroTimeBasis>({
    elapsedMs: 0,
    live: false,
    totalMs: 25 * 60_000,
    sweep: false,
  })

  /** 重新采样走时基线；状态被外部直接改写后（预览页、状态恢复）也走这里 */
  public sampleTimeBasis() {
    this.timeBasis.value = this.computeTimeBasis()
  }

  /** 现算一份走时基线，不经过采样缓存 */
  public getTimeBase(): PomodoroTimeBasis {
    return this.computeTimeBasis()
  }

  private computeTimeBasis(): PomodoroTimeBasis {
    return computeTimeBasisFrom({
      state: this.state.value,
      isBreakPending: this.isBreakPending.value,
      breakTotalSeconds: this.breakTotalSeconds.value,
      breakRemainingSeconds: this.breakRemainingSeconds.value,
      isStopwatch: this.isStopwatch.value,
      elapsedSeconds: this.elapsedSeconds.value,
      totalSeconds: this.totalSeconds.value,
      targetMinutes: this.targetMinutes.value,
      now: Date.now(),
      sessionStartTime: this.sessionStartTime,
      targetEndTime: this.targetEndTime,
      pausedElapsedMs: this.pausedElapsedMs,
    })
  }

  /**
   * 拼接本次专注的备注：基础结论 + 打断记录（CalendarView 展示位有截断，只取前 2 条）
   */
  private buildSessionNote(base: string): string {
    const notes = this.sessionNotes.value
    if (notes.length === 0) return base
    const head = notes.slice(0, 2).join('；')
    const detail = notes.length > 2 ? `等${notes.length}条` : head
    return `${base}｜打断×${notes.length}：${detail}`
  }

  private recordPomodoroSession(durationSec: number, isEarlyFinish: boolean) {
    const id = `pomo_${Math.random().toString(36).substring(2, 12)}`
    this.lastRecord.value = {
      id,
      startedAt: this.sessionStartTime,
      durationSeconds: durationSec,
      status: durationSec < 10 ? 'ignored' : 'saving',
    }
    if (durationSec < 10) return // 忽略极其短暂的操作，不发起保存

    const docId = this.currentDocId.value || this.plugin.timeTracker?.getCurrentDocId() || 'pomodoro-focus'
    const baseNote = isEarlyFinish ? t('pomodoroNoteEarlyFinish') : t('pomodoroNoteAchieved')
    const log: TimeLog = {
      id,
      docId,
      startTime: this.sessionStartTime,
      endTime: Date.now(),
      duration: durationSec,
      // 番茄钟按完整墙钟时长计入有效专注，不做闲置扣除，idleTime 恒为 0 仅作留痕
      idleTime: 0,
      type: 'pomodoro',
      isPomodoro: true,
      pomodoroTargetMin: this.isStopwatch.value
        ? Math.round(durationSec / 60)
        : this.targetMinutes.value,
      note: this.buildSessionNote(baseNote),
      ...(this.currentTaskId.value ? { taskId: this.currentTaskId.value } : {}),
      ...(this.currentTaskTitle.value ? { taskTitle: this.currentTaskTitle.value } : {}),
    }

    const onSaveError = (error: unknown) => {
      if (this.lastRecord.value?.id === log.id) {
        this.lastRecord.value.status = 'error'
      }
      Logger.error('Failed to save pomodoro log:', error)
    }

    try {
      if (!this.plugin.timeTracker) {
        throw new Error('Time tracker is unavailable')
      }
      // 保存不阻塞进入休息；旧会话晚到只通知统计刷新，不覆盖当前会话状态。
      this.plugin.timeTracker.addManualLog(log).then(() => {
        if (this.lastRecord.value?.id === log.id) {
          this.lastRecord.value.status = 'saved'
        }
        this.savedLogVersion.value += 1
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('siyuan-time-spent:log-saved', { detail: log }))
        }
      }, onSaveError)
    } catch (error) {
      onSaveError(error)
    }
  }

  private stopTimer() {
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
  }

  private resetCoreTimers() {
    this.state.value = 'idle'
    this.isStopwatch.value = false
    this.isBreakPending.value = false
    const defaultWork = this.plugin.settings?.pomodoroWorkMinutes || 25
    this.remainingSeconds.value = defaultWork * 60
    this.totalSeconds.value = defaultWork * 60
    this.elapsedSeconds.value = 0
    this.pausedElapsedMs = 0
    this.currentTaskId.value = null
    this.currentTaskTitle.value = null
  }

  private reset() {
    this.stopTimer()
    this.resetCoreTimers()
    this.breakKind.value = 'short'

    const defaultBreak = (this.plugin.settings?.pomodoroBreakMinutes || 5) * 60
    this.breakRemainingSeconds.value = defaultBreak
    this.breakTotalSeconds.value = defaultBreak

    this.resetSessionContext()
    this.sampleTimeBasis()
  }
}
