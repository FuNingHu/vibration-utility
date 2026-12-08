import { ApplicationNode } from '@universal-robots/contribution-api';

export interface VibrationUtilityAppNode extends ApplicationNode {
  type: string;
  version: string;
  parameters?: {
    scriptsEnabled?: boolean;
    runForNumMin?: number;
    displayHz?: number;
  };
}
