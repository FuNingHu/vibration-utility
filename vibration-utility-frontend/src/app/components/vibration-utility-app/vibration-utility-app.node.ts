import { ApplicationNode } from '@universal-robots/contribution-api';

export const VIBRATION_APP_NODE_TYPE = 'funh-vibration-utility-vibration-utility-app';

export interface VibrationUtilityAppNode extends ApplicationNode {
  type: string;
  version: string;
  parameters?: {
    scriptsEnabled?: boolean;
    runForNumMin?: number;
    displayHz?: number;
    peakLimits?: number[];
  };
}
