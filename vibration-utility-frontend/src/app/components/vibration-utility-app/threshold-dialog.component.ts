import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { DATA_TOKEN, DialogRef, UIAngularComponentsModule } from '@universal-robots/ui-angular-components';
import { CloseReason, CloseReasonType } from '@universal-robots/ui-models';
import { clampPeakLimit, clampPeakLimits, DIALOG_INPUT_WIDTH, JOINT_COUNT, PEAK_LIMITS } from './constant';

@Component({
    selector: 'funh-threshold-dialog',
    standalone: true,
    imports: [TranslateModule, UIAngularComponentsModule],
    templateUrl: './threshold-dialog.component.html',
    styleUrls: ['./threshold-dialog.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdDialogComponent {
    private readonly dialogRef = inject(DialogRef<number[]>);
    protected readonly joints = Array.from({ length: JOINT_COUNT }, (_, index) => index);
    protected readonly specs = PEAK_LIMITS;
    protected readonly dialogInputWidth = DIALOG_INPUT_WIDTH;
    protected limits = clampPeakLimits(inject(DATA_TOKEN, { optional: true }));

    onLimitChange(index: number, value: number): void {
        const next = [...this.limits];
        next[index] = clampPeakLimit(value, index);
        this.limits = next;
    }

    onClose(event: { reason: CloseReasonType }): void {
        if (event.reason !== CloseReason.CONFIRMED) {
            return;
        }
        this.dialogRef.close({
            reason: CloseReason.CONFIRMED,
            returnData: clampPeakLimits(this.limits),
        });
    }
}
