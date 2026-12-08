export const RUN_FOR_NUM_MIN = 2;

export const RUN_FOR_NUM_MIN_MIN = 2;

export const RUN_FOR_NUM_MIN_MAX = 100;

export function clampRunForNumMin(value: unknown): number {
    const parsed = typeof value === 'number' ? value : Number.NaN;
    if (!Number.isFinite(parsed)) {
        return RUN_FOR_NUM_MIN;
    }
    return Math.min(RUN_FOR_NUM_MIN_MAX, Math.max(RUN_FOR_NUM_MIN_MIN, Math.round(parsed)));
}

export const WAIT_SECONDS = 60;

export const DISPLAY_HZ = 4;

export const DISPLAY_HZ_MIN = 2;

export const DISPLAY_HZ_MAX = 8;

export function clampDisplayHz(value: unknown): number {
    const parsed = typeof value === 'number' ? value : Number.NaN;
    if (!Number.isFinite(parsed)) {
        return DISPLAY_HZ;
    }
    return Math.min(DISPLAY_HZ_MAX, Math.max(DISPLAY_HZ_MIN, Math.round(parsed)));
}

export function displayIntervalSeconds(hz: unknown): string {
    return (1 / clampDisplayHz(hz)).toFixed(3);
}

export const JOINT_COUNT = 6;

export const DIALOG_INPUT_WIDTH = 'calc(100% / 3)';

export interface PeakLimitSpec {
    defaultUrad: number;
    minUrad: number;
    maxUrad: number;
}

export const PEAK_LIMITS: readonly PeakLimitSpec[] = [
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
    { defaultUrad: 150, minUrad: 0, maxUrad: 1000 },
];

function peakLimitSpec(index: number): PeakLimitSpec {
    return PEAK_LIMITS[index] ?? PEAK_LIMITS[0];
}

export function defaultPeakLimits(): number[] {
    return Array.from({ length: JOINT_COUNT }, (_, index) => clampPeakLimit(peakLimitSpec(index).defaultUrad, index));
}

export function clampPeakLimit(value: unknown, index: number): number {
    const spec = peakLimitSpec(index);
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed)) {
        return spec.defaultUrad;
    }
    return Math.min(spec.maxUrad, Math.max(spec.minUrad, Math.round(parsed)));
}

export function clampPeakLimits(value: unknown): number[] {
    const source = Array.isArray(value) ? value : [];
    return Array.from({ length: JOINT_COUNT }, (_, index) => clampPeakLimit(source[index], index));
}

export const SAMPLING_TIME_SECONDS = 0.008;

export const SPEED_EPSILON_SQ = 0.00001;

export const CONSTANT_SPEED_SAMPLES = 16;
