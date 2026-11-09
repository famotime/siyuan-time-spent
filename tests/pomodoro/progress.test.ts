import { describe, expect, it } from 'vitest'
import {
  computeRawProgressFrom,
  computeTimeBasisFrom,
  wallElapsedMsFrom,
  type PomodoroClockInput,
} from '../../src/utils/pomodoro'

const baseProgress = {
  state: 'running' as const,
  isBreakPending: false,
  breakTotalSeconds: 300,
  breakRemainingSeconds: 300,
  isStopwatch: false,
  elapsedSeconds: 0,
  totalSeconds: 1500,
  targetMinutes: 25,
}

const baseClock: PomodoroClockInput = {
  ...baseProgress,
  now: 1_000_000,
  sessionStartTime: 0,
  targetEndTime: 1_000_000 + 1_500_000,
  pausedElapsedMs: 0,
}

describe('computeRawProgressFrom', () => {
  it('break pending reports zero progress', () => {
    expect(
      computeRawProgressFrom({ ...baseProgress, state: 'break', isBreakPending: true }),
    ).toBe(0)
  })

  it('break progress fills as remaining time drains', () => {
    const progress = computeRawProgressFrom({
      ...baseProgress,
      state: 'break',
      breakTotalSeconds: 300,
      breakRemainingSeconds: 150,
    })
    expect(progress).toBeCloseTo(0.5)
  })

  it('stopwatch wraps progress every minute', () => {
    expect(
      computeRawProgressFrom({ ...baseProgress, isStopwatch: true, elapsedSeconds: 30 }),
    ).toBeCloseTo(0.5)
    expect(
      computeRawProgressFrom({ ...baseProgress, isStopwatch: true, elapsedSeconds: 90 }),
    ).toBeCloseTo(0.5)
    expect(
      computeRawProgressFrom({ ...baseProgress, isStopwatch: true, elapsedSeconds: 0 }),
    ).toBe(0)
  })

  it('countdown progress clamps to 0..1', () => {
    expect(
      computeRawProgressFrom({ ...baseProgress, elapsedSeconds: -10 }),
    ).toBe(0)
    expect(
      computeRawProgressFrom({ ...baseProgress, elapsedSeconds: 750 }),
    ).toBeCloseTo(0.5)
    expect(
      computeRawProgressFrom({ ...baseProgress, elapsedSeconds: 9999 }),
    ).toBe(1)
  })

  it('falls back to target minutes and then to 25 minutes when totals are empty', () => {
    expect(
      computeRawProgressFrom({
        ...baseProgress,
        totalSeconds: 0,
        targetMinutes: 10,
        elapsedSeconds: 300,
      }),
    ).toBeCloseTo(0.5)
    expect(
      computeRawProgressFrom({
        ...baseProgress,
        totalSeconds: 0,
        targetMinutes: 0,
        elapsedSeconds: 750,
      }),
    ).toBeCloseTo(0.5)
  })
})

describe('wallElapsedMsFrom', () => {
  it('idle and pending break report zero elapsed', () => {
    expect(wallElapsedMsFrom({ ...baseClock, state: 'idle' })).toBe(0)
    expect(
      wallElapsedMsFrom({ ...baseClock, state: 'break', isBreakPending: true }),
    ).toBe(0)
  })

  it('break elapsed derives from targetEndTime', () => {
    const input: PomodoroClockInput = {
      ...baseClock,
      state: 'break',
      breakTotalSeconds: 300,
      now: 1_001_000,
      targetEndTime: 1_000_500 + 300_000,
    }
    expect(wallElapsedMsFrom(input)).toBe(500)
  })

  it('paused returns the pause snapshot', () => {
    expect(
      wallElapsedMsFrom({ ...baseClock, state: 'paused', pausedElapsedMs: 120_000 }),
    ).toBe(120_000)
  })

  it('running derives from session start and clamps negative values', () => {
    expect(
      wallElapsedMsFrom({ ...baseClock, now: 1_000_000, sessionStartTime: 400_000 }),
    ).toBe(600_000)
    expect(
      wallElapsedMsFrom({ ...baseClock, now: 400_000, sessionStartTime: 1_000_000 }),
    ).toBe(0)
  })
})

describe('computeTimeBasisFrom', () => {
  it('running countdown advances live without sweep', () => {
    const basis = computeTimeBasisFrom({
      ...baseClock,
      now: 1_000_000,
      sessionStartTime: 400_000,
    })
    expect(basis).toEqual({
      elapsedMs: 600_000,
      live: true,
      totalMs: 1_500_000,
      sweep: false,
    })
  })

  it('stopwatch keeps sweep outside breaks', () => {
    const basis = computeTimeBasisFrom({
      ...baseClock,
      isStopwatch: true,
      now: 1_000_000,
      sessionStartTime: 999_500,
    })
    expect(basis.sweep).toBe(true)
    expect(basis.live).toBe(true)
    expect(basis.elapsedMs).toBe(500)
  })

  it('pending break is not live and shows zero progress', () => {
    const basis = computeTimeBasisFrom({
      ...baseClock,
      state: 'break',
      isBreakPending: true,
    })
    expect(basis).toEqual({
      elapsedMs: 0,
      live: false,
      totalMs: 300_000,
      sweep: false,
    })
  })

  it('idle and paused are never live', () => {
    expect(
      computeTimeBasisFrom({ ...baseClock, state: 'idle' }).live,
    ).toBe(false)
    expect(
      computeTimeBasisFrom({ ...baseClock, state: 'paused', pausedElapsedMs: 5_000 }).live,
    ).toBe(false)
  })
})
