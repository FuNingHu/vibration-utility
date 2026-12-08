import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { RobotSettings, SidebarItemPresenter, SidebarPresenterAPI } from '@universal-robots/contribution-api';
import { TranslateService } from '@ngx-translate/core';
import { first } from 'rxjs/operators';
import { URCAP_ID, VENDOR_ID } from '../../../generated/contribution-constants';
import { DISPLAY_HZ_MAX } from '../vibration-utility-app/constant';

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
const JOINT_COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#17becf'];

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
    protected readonly xTitleInset = (PAD_R / CHART_W) * 100;

    protected rows: Array<JointMeasurement | undefined> = Array.from({ length: JOINT_COUNT });
    protected hasData = false;
    protected xTicks: ChartTick[] = [];
    protected yTicks: ChartTick[] = [];
    protected curves: ChartCurve[] = [];

    private readonly samples: PeakSample[] = [];
    private lastTime = Number.NEGATIVE_INFINITY;
    private pollTimer: ReturnType<typeof setInterval> | undefined;
    private measurementsUrl = '';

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

        if (changes.presenterAPI?.currentValue && !this.pollTimer) {
            const base = this.presenterAPI?.getContainerContributionURL(
                VENDOR_ID,
                URCAP_ID,
                'vibration-utility-backend',
                'measurements',
            );
            if (!base) {
                return;
            }
            this.measurementsUrl = `${location.protocol}//${base}/measurements`;
            this.refresh();
            this.pollTimer = setInterval(() => this.refresh(), POLL_MS);
        }
    }

    ngOnDestroy(): void {
        if (this.pollTimer) {
            clearInterval(this.pollTimer);
        }
    }

    private refresh(): void {
        if (!this.measurementsUrl) {
            return;
        }
        this.http.get<MeasurementResponse>(this.measurementsUrl).subscribe({
            next: (response) => {
                const nextRows: Array<JointMeasurement | undefined> = Array.from({ length: JOINT_COUNT });
                const peaks = Array.from({ length: JOINT_COUNT }, () => 0);
                for (const row of response.joints ?? []) {
                    if (row.joint >= 0 && row.joint < JOINT_COUNT) {
                        nextRows[row.joint] = row;
                        peaks[row.joint] = row.peakUrad;
                    }
                }
                this.rows = nextRows;
                this.hasData = (response.joints ?? []).length > 0;
                if (this.hasData) {
                    this.recordSample(Number(response.timeSeconds ?? 0), peaks);
                    this.drawChart();
                }
                this.cd.detectChanges();
            },
            error: () => undefined,
        });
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
            this.xTicks = [];
            this.yTicks = [];
            return;
        }
        const xMax = Math.max(this.samples[this.samples.length - 1].time, 1e-3);
        const yMax = Math.max(1, ...this.samples.flatMap((sample) => sample.peaks)) * 1.1;
        this.xTicks = axisTicks(xMax).map((value) => ({ at: scale(value, 0, xMax, PAD_L, PLOT_W), label: formatTick(value) }));
        this.yTicks = axisTicks(yMax).map((value) => ({ at: scale(value, 0, yMax, PAD_T + PLOT_H, -PLOT_H), label: formatTick(value) }));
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
