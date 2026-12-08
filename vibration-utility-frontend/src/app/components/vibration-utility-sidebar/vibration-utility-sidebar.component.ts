import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, inject, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { ProgramExecutionService, RobotSettings, SidebarItemPresenter, SidebarPresenterAPI } from '@universal-robots/contribution-api';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { first } from 'rxjs/operators';
import { URCAP_ID, VENDOR_ID } from '../../../generated/contribution-constants';
import { clampPeakLimits, defaultPeakLimits, DISPLAY_HZ_MAX } from '../vibration-utility-app/constant';
import { VIBRATION_APP_NODE_TYPE, VibrationUtilityAppNode } from '../vibration-utility-app/vibration-utility-app.node';

export interface JointMeasurement {
    joint: number;
    peakUrad: number;
    tempMin: number;
    tempMax: number;
}

interface MeasurementResponse {
    title?: string;
    timeSeconds?: number;
    joints?: JointMeasurement[];
    usbMounted?: boolean;
}

interface HistorySample {
    time: number;
    joints?: JointMeasurement[];
}

interface HistoryResponse {
    samples?: HistorySample[];
}

interface ExportResponse {
    ok?: boolean;
    file?: string;
    error?: string;
}

interface PeakSample {
    time: number;
    peaks: number[];
}

interface ChartTick {
    at: number;
    label: string;
}

interface ChartCurve {
    joint: number;
    color: string;
    points: string;
    dotX: number;
    dotY: number;
    bubbleX: number;
    bubbleY: number;
    tail: string;
}

const JOINT_COUNT = 6;
const POLL_MS = Math.round(1000 / DISPLAY_HZ_MAX);
const MAX_SAMPLES = 4000;
const CHART_W = 640;
const CHART_H = 280;
const PAD_L = 36;
const PAD_R = 8;
const PAD_T = 4;
const PAD_B = 22;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;
const BUBBLE_W = 22;
const BUBBLE_H = 18;
const BUBBLE_GAP = 4;
const JOINT_COLORS = [
    'var(--color-brand-blue-600)',
    'var(--color-yellow-600)',
    'var(--color-green-700)',
    'var(--color-red-600)',
    'var(--color-purple-600)',
    'var(--color-blue-700)',
];

@Component({
    templateUrl: './vibration-utility-sidebar.component.html',
    styleUrls: ['./vibration-utility-sidebar.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false,
})
export class VibrationUtilitySidebarComponent implements SidebarItemPresenter, OnChanges, OnDestroy {
    @Input() presenterAPI?: SidebarPresenterAPI;
    @Input() robotSettings?: RobotSettings;

    protected readonly translateService = inject(TranslateService);
    private readonly http = inject(HttpClient);
    private readonly cd = inject(ChangeDetectorRef);

    protected readonly chartWidth = CHART_W;
    protected readonly chartHeight = CHART_H;
    protected readonly plotLeft = PAD_L;
    protected readonly plotTop = PAD_T;
    protected readonly plotWidth = PLOT_W;
    protected readonly plotHeight = PLOT_H;
    protected readonly plotBottom = PAD_T + PLOT_H;
    protected readonly yTitleInset = (PAD_L / CHART_W) * 100;
    protected readonly legend = JOINT_COLORS.map((color, joint) => ({ color, joint }));
    protected peakLimits = defaultPeakLimits();

    protected rows: Array<JointMeasurement | undefined> = Array.from({ length: JOINT_COUNT });
    protected xTicks: ChartTick[] = axisTicksAt(1, PAD_L, PLOT_W);
    protected yTicks: ChartTick[] = axisTicksAt(1, PAD_T + PLOT_H, -PLOT_H);
    protected curves: ChartCurve[] = [];
    @ViewChild('exportStatusText') private exportStatusText?: ElementRef<HTMLElement>;

    protected exporting = false;
    protected exportStatus = '';
    protected usbMounted = false;
    protected programRunning = false;

    private readonly samples: PeakSample[] = [];
    private lastTime = Number.NEGATIVE_INFINITY;
    private pollTimer: ReturnType<typeof setInterval> | undefined;
    private measurementsUrl = '';
    private started = false;
    private programSub: Subscription | undefined;
    private statusSlot: HTMLElement | undefined;
    private statusResize: ResizeObserver | undefined;
    private statusFitFrame = 0;
    private thresholdLoadedAt = 0;

    ngOnChanges(changes: SimpleChanges): void {
        const language = changes.robotSettings?.currentValue?.language as string | undefined;
        if (language) {
            if (changes.robotSettings?.isFirstChange()) {
                this.translateService.setDefaultLang('en');
            }
            this.translateService
                .use(language)
                .pipe(first())
                .subscribe(() => this.cd.detectChanges());
        }

        if (changes.presenterAPI?.currentValue && !this.programSub) {
            this.subscribeProgramStatus();
        }

        if (changes.presenterAPI?.currentValue) {
            void this.refreshThresholds(true);
        }

        if (changes.presenterAPI?.currentValue && !this.started) {
            const base = this.presenterAPI?.getContainerContributionURL(
                VENDOR_ID,
                URCAP_ID,
                'vibration-utility-backend',
                'measurements',
            );
            if (!base) {
                return;
            }
            this.started = true;
            this.measurementsUrl = `${location.protocol}//${base}/measurements`;
            this.loadHistory();
        }
    }

    async exportCsv(): Promise<void> {
        if (!this.measurementsUrl || this.exporting || !this.usbMounted || this.programRunning) {
            return;
        }
        this.exporting = true;
        this.exportStatus = '';
        this.cd.detectChanges();
        let serial = '';
        try {
            serial = (await this.presenterAPI?.robotInfoService?.getSerialNumber())?.trim() ?? '';
        } catch {
            serial = '';
        }
        this.http.post<ExportResponse>(`${this.measurementsUrl}/export`, { serial }).subscribe({
            next: (response) => {
                this.exporting = false;
                this.showExportStatus(this.exportMessage(response));
            },
            error: () => {
                this.exporting = false;
                this.showExportStatus(this.translateService.instant(
                    'sidebar-items.funh-vibration-utility-vibration-utility-sidebar.exportFailed',
                ));
            },
        });
    }

    private exportMessage(response: ExportResponse): string {
        const key = 'sidebar-items.funh-vibration-utility-vibration-utility-sidebar';
        if (response.ok && response.file) {
            return this.translateService.instant(`${key}.exportDone`, { file: response.file });
        }
        if (response.error === 'no_usb') {
            return this.translateService.instant(`${key}.exportNoUsb`);
        }
        if (response.error === 'no_data') {
            return this.translateService.instant(`${key}.exportNoData`);
        }
        return this.translateService.instant(`${key}.exportFailed`);
    }

    private loadHistory(): void {
        this.http.get<HistoryResponse>(`${this.measurementsUrl}/history`).subscribe({
            next: (history) => {
                const samples = history.samples ?? [];
                this.replaceSamples(samples);
                const last = samples[samples.length - 1];
                if (last?.joints?.length) {
                    this.rows = rowsFromJoints(last.joints);
                }
                this.drawChart();
                this.cd.detectChanges();
                this.startPolling();
            },
            error: () => this.startPolling(),
        });
    }

    private startPolling(): void {
        if (this.pollTimer) {
            return;
        }
        this.refresh();
        this.pollTimer = setInterval(() => this.refresh(), POLL_MS);
    }

    private replaceSamples(samples: HistorySample[]): void {
        this.samples.length = 0;
        this.lastTime = Number.NEGATIVE_INFINITY;
        for (const sample of samples) {
            const time = Number(sample.time);
            if (!Number.isFinite(time)) {
                continue;
            }
            this.samples.push({ time, peaks: peaksFromJoints(sample.joints ?? []) });
            this.lastTime = time;
        }
    }

    ngOnDestroy(): void {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
        }
        this.programSub?.unsubscribe();
        cancelAnimationFrame(this.statusFitFrame);
        this.statusResize?.disconnect();
    }

    private showExportStatus(message: string): void {
        this.exportStatus = message;
        this.cd.detectChanges();
        this.queueExportStatusFit();
    }

    private queueExportStatusFit(): void {
        cancelAnimationFrame(this.statusFitFrame);
        this.statusFitFrame = requestAnimationFrame(() => this.fitExportStatus());
    }

    private fitExportStatus(): void {
        const el = this.exportStatusText?.nativeElement;
        const slot = el?.parentElement;
        if (!el || !slot) {
            return;
        }
        this.watchExportStatusSlot(slot);
        const boxHeight = slot.clientHeight;
        if (boxHeight <= 0 || slot.clientWidth <= 0) {
            return;
        }
        el.style.fontSize = '';
        el.style.lineHeight = '';
        const computed = getComputedStyle(el);
        const baseFont = Number.parseFloat(computed.fontSize);
        const baseLine = Number.parseFloat(computed.lineHeight);
        if (!Number.isFinite(baseFont) || baseFont <= 0) {
            return;
        }
        const ratio = Number.isFinite(baseLine) && baseLine > 0 ? baseLine / baseFont : 1.2;
        if (this.exportStatusFits(el, boxHeight)) {
            return;
        }
        const minFont = 8;
        let low = minFont;
        let high = baseFont;
        let best = minFont;
        for (let step = 0; step < 10; step += 1) {
            const mid = (low + high) / 2;
            el.style.fontSize = `${mid}px`;
            el.style.lineHeight = `${mid * ratio}px`;
            if (this.exportStatusFits(el, boxHeight)) {
                best = mid;
                low = mid;
            } else {
                high = mid;
            }
        }
        if (baseFont - best < 0.5) {
            el.style.fontSize = '';
            el.style.lineHeight = '';
            return;
        }
        el.style.fontSize = `${best}px`;
        el.style.lineHeight = `${best * ratio}px`;
    }

    private exportStatusFits(el: HTMLElement, boxHeight: number): boolean {
        const previous = el.style.maxHeight;
        el.style.maxHeight = 'none';
        const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
        const scrollHeight = el.scrollHeight;
        el.style.maxHeight = previous;
        if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
            return scrollHeight <= boxHeight + 1;
        }
        return scrollHeight / lineHeight <= 2.05 && scrollHeight <= boxHeight + 1;
    }

    private watchExportStatusSlot(slot: HTMLElement): void {
        if (this.statusSlot === slot) {
            return;
        }
        this.statusResize?.disconnect();
        this.statusSlot = slot;
        this.statusResize = new ResizeObserver(() => this.queueExportStatusFit());
        this.statusResize.observe(slot);
    }

    private subscribeProgramStatus(): void {
        const api = this.presenterAPI as (SidebarPresenterAPI & {
            programExecutionService?: ProgramExecutionService;
            communicationChannel?: ConstructorParameters<typeof ProgramExecutionService>[0];
        }) | undefined;
        const service = api?.programExecutionService
            ?? (api?.communicationChannel ? new ProgramExecutionService(api.communicationChannel) : undefined);
        if (!service?.getProgramStatus) {
            return;
        }
        this.programSub = service.getProgramStatus().subscribe((status) => {
            this.programRunning = programIsRunning(status);
            this.cd.detectChanges();
        });
    }

    private refresh(): void {
        if (!this.measurementsUrl) {
            return;
        }
        void this.refreshThresholds();
        this.http.get<MeasurementResponse>(this.measurementsUrl).subscribe({
            next: (response) => {
                this.usbMounted = response.usbMounted === true;
                const joints = response.joints ?? [];
                this.rows = rowsFromJoints(joints);
                if (joints.length > 0) {
                    this.recordSample(Number(response.timeSeconds ?? 0), peaksFromJoints(joints));
                    this.drawChart();
                }
                this.cd.detectChanges();
            },
            error: () => {
                this.usbMounted = false;
                this.cd.detectChanges();
            },
        });
    }

    private async refreshThresholds(force = false): Promise<void> {
        const now = Date.now();
        if (!force && now - this.thresholdLoadedAt < 1000) {
            return;
        }
        this.thresholdLoadedAt = now;
        try {
            const node = await this.presenterAPI?.applicationService.getApplicationNode(VIBRATION_APP_NODE_TYPE) as VibrationUtilityAppNode | undefined;
            this.peakLimits = clampPeakLimits(node?.parameters?.peakLimits);
        } catch {
            this.peakLimits = defaultPeakLimits();
        }
        this.cd.detectChanges();
    }

    private recordSample(time: number, peaks: number[]): void {
        if (!Number.isFinite(time)) {
            return;
        }
        if (time + 1e-6 < this.lastTime) {
            this.samples.length = 0;
            this.lastTime = Number.NEGATIVE_INFINITY;
        }
        if (time <= this.lastTime + 1e-4) {
            return;
        }
        this.samples.push({ time, peaks });
        this.lastTime = time;
        this.trimSamples();
    }

    private trimSamples(): void {
        if (this.samples.length <= MAX_SAMPLES) {
            return;
        }
        const stride = Math.ceil(this.samples.length / MAX_SAMPLES);
        const kept = this.samples.filter((_, index) => index % stride === 0);
        const last = this.samples[this.samples.length - 1];
        if (kept[kept.length - 1] !== last) {
            kept.push(last);
        }
        this.samples.length = 0;
        this.samples.push(...kept);
    }

    private drawChart(): void {
        if (this.samples.length === 0) {
            this.curves = [];
            this.xTicks = axisTicksAt(1, PAD_L, PLOT_W);
            this.yTicks = axisTicksAt(1, PAD_T + PLOT_H, -PLOT_H);
            return;
        }
        const xMax = Math.max(this.samples[this.samples.length - 1].time, 1e-3);
        const yMax = Math.max(1, ...this.samples.flatMap((sample) => sample.peaks)) * 1.1;
        this.xTicks = axisTicksAt(xMax, PAD_L, PLOT_W);
        this.yTicks = axisTicksAt(yMax, PAD_T + PLOT_H, -PLOT_H);
        this.curves = JOINT_COLORS.map((color, joint) => {
            const coords = this.samples.map((sample) => {
                const x = scale(sample.time, 0, xMax, PAD_L, PLOT_W);
                const y = scale(sample.peaks[joint] ?? 0, 0, yMax, PAD_T + PLOT_H, -PLOT_H);
                return { x, y };
            });
            const last = coords[coords.length - 1];
            return {
                joint,
                color,
                points: coords.map((coord) => `${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(' '),
                dotX: last.x,
                dotY: last.y,
                bubbleX: 0,
                bubbleY: 0,
                tail: '',
            };
        });
        placeBubbles(this.curves);
    }
}

function programIsRunning(status: unknown): boolean {
    return programStatusText(status).includes('play') || programStatusText(status).includes('running');
}

function programStatusText(status: unknown): string {
    if (typeof status === 'string') {
        return status.toLowerCase();
    }
    if (status && typeof status === 'object') {
        const record = status as Record<string, unknown>;
        for (const key of ['status', 'state', 'programState', 'value']) {
            if (typeof record[key] === 'string') {
                return record[key].toLowerCase();
            }
        }
    }
    return String(status ?? '').toLowerCase();
}

function rowsFromJoints(joints: JointMeasurement[]): Array<JointMeasurement | undefined> {
    const rows: Array<JointMeasurement | undefined> = Array.from({ length: JOINT_COUNT });
    for (const row of joints) {
        if (row.joint >= 0 && row.joint < JOINT_COUNT) {
            rows[row.joint] = row;
        }
    }
    return rows;
}

function peaksFromJoints(joints: JointMeasurement[]): number[] {
    const peaks = Array.from({ length: JOINT_COUNT }, () => 0);
    for (const row of joints) {
        if (row.joint >= 0 && row.joint < JOINT_COUNT) {
            peaks[row.joint] = row.peakUrad;
        }
    }
    return peaks;
}

function placeBubbles(curves: ChartCurve[]): void {
    const ordered = [...curves].sort((left, right) => left.dotY - right.dotY);
    let previousBottom = PAD_T - BUBBLE_GAP;
    for (const curve of ordered) {
        let top = curve.dotY - BUBBLE_H / 2;
        if (top < previousBottom + BUBBLE_GAP) {
            top = previousBottom + BUBBLE_GAP;
        }
        curve.bubbleY = top;
        previousBottom = top + BUBBLE_H;
    }
    const overflow = ordered[ordered.length - 1].bubbleY + BUBBLE_H - (PAD_T + PLOT_H);
    if (overflow > 0) {
        for (const curve of ordered) {
            curve.bubbleY -= overflow;
        }
    }
    for (const curve of curves) {
        curve.bubbleX = Math.max(PAD_L, curve.dotX - BUBBLE_W - 10);
        const right = curve.bubbleX + BUBBLE_W;
        const mid = curve.bubbleY + BUBBLE_H / 2;
        curve.tail = `${right},${(mid - 4).toFixed(1)} ${(curve.dotX - 4).toFixed(1)},${curve.dotY.toFixed(1)} ${right},${(mid + 4).toFixed(1)}`;
    }
}

function scale(value: number, min: number, max: number, origin: number, length: number): number {
    const span = max - min;
    if (span <= 0) {
        return origin;
    }
    return origin + ((value - min) / span) * length;
}

function axisTicksAt(max: number, origin: number, length: number): ChartTick[] {
    return axisTicks(max).map((value) => ({ at: scale(value, 0, max, origin, length), label: formatTick(value) }));
}

function axisTicks(max: number): number[] {
    const step = niceStep(max / 4);
    const ticks: number[] = [];
    for (let value = 0; value <= max + step * 0.01; value += step) {
        if (value <= max + 1e-9) {
            ticks.push(value);
        }
    }
    if (ticks.length === 0) {
        ticks.push(0);
    }
    return ticks;
}

function niceStep(rough: number): number {
    if (!Number.isFinite(rough) || rough <= 0) {
        return 1;
    }
    const power = 10 ** Math.floor(Math.log10(rough));
    const fraction = rough / power;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
    return nice * power;
}

function formatTick(value: number): string {
    if (Math.abs(value) >= 100) {
        return String(Math.round(value));
    }
    const digits = Math.abs(value) >= 10 ? 1 : 2;
    return value.toFixed(digits).replace(/\.?0+$/, '');
}
