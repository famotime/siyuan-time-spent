import { Plugin } from "siyuan";
import { IdleWatcher } from "./idle-watcher";
import { TimeLog } from "../models/TimeLog";
import { StorageManager } from "./storage";
import Logger from "./logger";

export class TimeTracker {
    private plugin: Plugin;
    private idleWatcher: IdleWatcher;
    private storageManager: StorageManager;
    private minBrowseThresholdSeconds: number = 5;
    private strictWindowFocus: boolean = false;
    
    private currentDocId: string | null = null;
    private currentSessionStart: number = 0;
    private currentSessionIdleTime: number = 0;
    private isRunning: boolean = false;
    private detectTimerId: ReturnType<typeof setTimeout> | null = null;

    // 缓存绑定后的处理器引用，保证 start() 注册与 stop() 注销使用同一实例
    private readonly boundSwitchProtyle: (event: any) => void = this.handleSwitchProtyle.bind(this);
    private readonly boundWindowFocus: () => void = this.handleWindowFocus.bind(this);
    private readonly boundWindowBlur: () => void = this.handleWindowBlur.bind(this);
    private readonly boundVisibilityChange: () => void = this.handleVisibilityChange.bind(this);
    private readonly boundPageHide: () => void = this.handlePageHide.bind(this);

    constructor(plugin: Plugin, storageManager: StorageManager, idleThresholdSeconds = 300, minBrowseThresholdSeconds = 5, strictWindowFocus = false) {
        this.plugin = plugin;
        this.storageManager = storageManager;
        const isMobile = (plugin as any)?.isMobile ?? false;
        this.idleWatcher = new IdleWatcher(idleThresholdSeconds, this.handleIdleStatusChange.bind(this), 10, isMobile);
        this.minBrowseThresholdSeconds = minBrowseThresholdSeconds;
        this.strictWindowFocus = strictWindowFocus;
    }

    public updateIdleThreshold(minutes: number) {
        const seconds = Math.max(1, minutes) * 60;
        this.idleWatcher.setThreshold(seconds);
        Logger.log(`Updated idle threshold to ${minutes} minutes (${seconds}s)`);
    }

    public updateMinBrowseThreshold(seconds: number) {
        this.minBrowseThresholdSeconds = Math.max(0, seconds);
        Logger.log(`Updated min browse threshold to ${this.minBrowseThresholdSeconds} seconds`);
    }

    public updateStrictWindowFocus(strict: boolean) {
        this.strictWindowFocus = strict;
        Logger.log(`Updated strict window focus to ${strict}`);
    }

    public start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.idleWatcher.start();

        // Listen to document switch events
        this.plugin.eventBus.on('switch-protyle', this.boundSwitchProtyle);

        // Optional: you can listen to focus/blur of the window
        window.addEventListener('focus', this.boundWindowFocus);
        window.addEventListener('blur', this.boundWindowBlur);

        // 监听可见性变化与挂起，防止移动端切后台或系统休眠导致当前会话丢失
        document.addEventListener('visibilitychange', this.boundVisibilityChange);
        window.addEventListener('pagehide', this.boundPageHide);

        // 探测思源启动时默认已打开的文档，避免首篇文档未切换前漏记
        this.scheduleDetectInitialDocument(500);
    }

    private clearDetectTimer() {
        if (this.detectTimerId !== null) {
            clearTimeout(this.detectTimerId);
            this.detectTimerId = null;
        }
    }

    private scheduleDetectInitialDocument(delayMs: number) {
        this.clearDetectTimer();
        if (!this.isRunning) return;
        this.detectTimerId = setTimeout(() => {
            this.detectTimerId = null;
            if (!this.isRunning) return;
            this.detectInitialDocument();
        }, delayMs);
    }

    private handleVisibilityChange() {
        if (document.visibilityState === 'hidden') {
            Logger.log('Page hidden or app suspended in background, flushing session...');
            this.clearDetectTimer();
            this.finishCurrentSession();
            this.idleWatcher.reset();
        } else if (document.visibilityState === 'visible') {
            Logger.log('Page visible again, detecting active document...');
            this.idleWatcher.reset();
            this.scheduleDetectInitialDocument(300);
        }
    }

    private handlePageHide() {
        Logger.log('Page hide triggered, flushing session...');
        this.clearDetectTimer();
        this.finishCurrentSession();
        this.idleWatcher.reset();
    }

    public detectInitialDocument() {
        try {
            // 移动端优先安全探测
            const mobileRootId = (window as any).siyuan?.mobile?.editor?.protyle?.block?.rootID;
            if (mobileRootId && !this.currentDocId) {
                Logger.log(`Captured initial active document on mobile start: ${mobileRootId}`);
                this.switchDocument(mobileRootId);
                return;
            }

            const activeProtyle = document.querySelector('.layout__wnd--active .protyle:not(.fn__none)')
                || document.querySelector('.protyle:not(.fn__none)');
            if (activeProtyle) {
                const wysiwyg = activeProtyle.querySelector('.protyle-wysiwyg[data-doc-type="NodeDocument"]')
                    || activeProtyle.querySelector('.protyle-wysiwyg[data-node-id]');
                const rootId = wysiwyg?.getAttribute('data-node-id');
                if (rootId && !this.currentDocId) {
                    Logger.log(`Captured initial active document on start: ${rootId}`);
                    this.switchDocument(rootId);
                }
            }
        } catch (e) {
            Logger.error('Failed to detect initial document:', e);
        }
    }

    public stop() {
        this.isRunning = false;
        this.clearDetectTimer();
        this.idleWatcher.stop();
        this.plugin.eventBus.off('switch-protyle', this.boundSwitchProtyle);
        window.removeEventListener('focus', this.boundWindowFocus);
        window.removeEventListener('blur', this.boundWindowBlur);
        document.removeEventListener('visibilitychange', this.boundVisibilityChange);
        window.removeEventListener('pagehide', this.boundPageHide);

        this.finishCurrentSession();
    }

    private handleIdleStatusChange(isIdle: boolean, idleDurationMs: number) {
        if (!isIdle) {
            // Woke up from idle, add the idle duration to the current session's idle time
            // Note: The idleWatcher reports idleDuration in milliseconds, convert to seconds
            this.currentSessionIdleTime += Math.floor(idleDurationMs / 1000);
            Logger.log(`Woke up from idle. Added ${Math.floor(idleDurationMs / 1000)}s of idle time.`);
        }
    }

    private handleSwitchProtyle(event: any) {
        // Find docId from event
        // The event object for switch-protyle contains detail.protyle.block.rootID
        const detail = event.detail;
        const docId = detail?.protyle?.block?.rootID;
        
        if (docId && docId !== this.currentDocId) {
            this.switchDocument(docId);
        }
    }

    private handleWindowFocus() {
        if (this.strictWindowFocus) {
            Logger.log('Strict window focus: window focused, resuming tracking...');
            this.idleWatcher.reset();
            if (!this.currentDocId) {
                this.scheduleDetectInitialDocument(200);
            }
        }
    }

    private handleWindowBlur() {
        if (this.strictWindowFocus) {
            Logger.log('Strict window focus: window blurred, flushing current session...');
            this.clearDetectTimer();
            this.finishCurrentSession();
            this.idleWatcher.reset();
        }
    }

    private switchDocument(newDocId: string) {
        this.finishCurrentSession();
        
        this.currentDocId = newDocId;
        this.currentSessionStart = Date.now();
        this.currentSessionIdleTime = 0;
        Logger.log(`Started tracking document: ${newDocId}`);
    }

    private finishCurrentSession() {
        if (this.currentDocId && this.currentSessionStart > 0) {
            const endTime = Date.now();
            const durationSecs = Math.floor((endTime - this.currentSessionStart) / 1000);
            
            // 精准结算：若当前正处于闲置中，将持续中的闲置时长一并准确扣除
            const ongoingIdleSecs = this.idleWatcher.getOngoingIdleDurationSec();
            const totalIdleSecs = this.currentSessionIdleTime + ongoingIdleSecs;
            const effectiveDuration = Math.max(0, durationSecs - totalIdleSecs);
            
            const minThreshold = this.minBrowseThresholdSeconds ?? 5;
            const isEligible = minThreshold <= 0 ? effectiveDuration > 0 : effectiveDuration >= minThreshold;

            if (isEligible) {
                const isMobile = (this.plugin as any)?.isMobile ?? false;
                const log: TimeLog = {
                    id: this.generateId(),
                    docId: this.currentDocId,
                    startTime: this.currentSessionStart,
                    endTime: endTime,
                    duration: effectiveDuration,
                    idleTime: totalIdleSecs,
                    type: 'passive',
                    device: isMobile ? 'mobile' : 'desktop'
                };
                
                this.saveLog(log);
            } else {
                Logger.log(`Session duration (${effectiveDuration}s) is below min browse threshold (${minThreshold}s), not recorded.`);
            }
        }
        
        this.currentDocId = null;
        this.currentSessionStart = 0;
        this.currentSessionIdleTime = 0;
    }

    public getCurrentDocId(): string | null {
        return this.currentDocId;
    }

    /**
     * 暴露闲置探测器，供番茄钟离桌守卫复用同一实例与阈值，
     * 避免为番茄钟单设阈值而与被动追踪相互覆盖
     */
    public getIdleWatcher(): IdleWatcher {
        return this.idleWatcher;
    }

    public getCurrentSessionDurationSec(): number {
        if (!this.currentDocId || this.currentSessionStart === 0) return 0;
        const now = Date.now();
        const durationSecs = Math.floor((now - this.currentSessionStart) / 1000);
        const ongoingIdleSecs = this.idleWatcher.getOngoingIdleDurationSec();
        const totalIdleSecs = this.currentSessionIdleTime + ongoingIdleSecs;
        return Math.max(0, durationSecs - totalIdleSecs);
    }

    /**
     * 获取当前未落盘的实时专注会话数据（供看板等视图动态合并展示）
     */
    public getCurrentSessionLog(): TimeLog | null {
        if (!this.currentDocId || this.currentSessionStart === 0) return null;
        const now = Date.now();
        const durationSecs = Math.floor((now - this.currentSessionStart) / 1000);
        const ongoingIdleSecs = this.idleWatcher.getOngoingIdleDurationSec();
        const totalIdleSecs = this.currentSessionIdleTime + ongoingIdleSecs;
        const effectiveDuration = Math.max(0, durationSecs - totalIdleSecs);
        if (effectiveDuration <= 0) return null;

        const isMobile = (this.plugin as any)?.isMobile ?? false;
        return {
            id: '__live_session__',
            docId: this.currentDocId,
            startTime: this.currentSessionStart,
            endTime: now,
            duration: effectiveDuration,
            idleTime: totalIdleSecs,
            type: 'passive',
            device: isMobile ? 'mobile' : 'desktop'
        };
    }

    public async addManualLog(log: TimeLog): Promise<void> {
        await this.storageManager.appendLog(log);
    }

    public async deleteLog(dateStr: string, logId: string): Promise<boolean> {
        return await this.storageManager.deleteLog(dateStr, logId);
    }

    private generateId(): string {
        return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    }
    
    private saveLog(log: TimeLog) {
        Logger.log(`Saved log: `, log);
        this.storageManager.appendLog(log).catch(e => {
            Logger.error(`Failed to save log`, e);
        });
    }
}
