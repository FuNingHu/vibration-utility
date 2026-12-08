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

export const SAMPLING_TIME_SECONDS = 0.008;

export const SPEED_EPSILON_SQ = 0.00001;

export const CONSTANT_SPEED_SAMPLES = 16;
