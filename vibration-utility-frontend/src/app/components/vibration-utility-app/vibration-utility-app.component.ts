import { TranslateService } from '@ngx-translate/core';
import { first } from 'rxjs/operators';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, Input, OnChanges, SimpleChanges } from '@angular/core';
import { ApplicationPresenterAPI, ApplicationPresenter, RobotSettings } from '@universal-robots/contribution-api';
import { clampDisplayHz, clampRunForNumMin, DISPLAY_HZ_MAX, DISPLAY_HZ_MIN, RUN_FOR_NUM_MIN_MAX, RUN_FOR_NUM_MIN_MIN } from './constant';
import { VibrationUtilityAppNode } from './vibration-utility-app.node';

@Component({
    templateUrl: './vibration-utility-app.component.html',
    styleUrls: ['./vibration-utility-app.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false
})
export class VibrationUtilityAppComponent implements ApplicationPresenter, OnChanges {
    // applicationAPI is optional
    @Input() applicationAPI: ApplicationPresenterAPI;
    // robotSettings is optional
    @Input() robotSettings: RobotSettings;
    // applicationNode is required
    @Input() applicationNode: VibrationUtilityAppNode;

    protected readonly translateService = inject(TranslateService);
    protected readonly cd = inject(ChangeDetectorRef);
    protected readonly runForNumMinMin = RUN_FOR_NUM_MIN_MIN;
    protected readonly runForNumMinMax = RUN_FOR_NUM_MIN_MAX;
    protected readonly displayHzMin = DISPLAY_HZ_MIN;
    protected readonly displayHzMax = DISPLAY_HZ_MAX;

    ngOnChanges(changes: SimpleChanges): void {
        if (changes?.robotSettings) {
            if (!changes?.robotSettings?.currentValue) {
                return;
            }

            if (changes?.robotSettings?.isFirstChange()) {
                if (changes?.robotSettings?.currentValue) {
                    this.translateService.use(changes?.robotSettings?.currentValue?.language);
                }
                this.translateService.setDefaultLang('en');
            }

            this.translateService
                .use(changes?.robotSettings?.currentValue?.language)
                .pipe(first())
                .subscribe(() => {
                    this.cd.detectChanges();
                });
        }
    }

    get scriptsEnabled(): boolean {
        return this.applicationNode?.parameters?.scriptsEnabled !== false;
    }

    get runForNumMin(): number {
        return clampRunForNumMin(this.applicationNode?.parameters?.runForNumMin);
    }

    get displayHz(): number {
        return clampDisplayHz(this.applicationNode?.parameters?.displayHz);
    }

    onScriptsToggle(event: Event): void {
        const enabled = (event.target as HTMLInputElement).checked;
        this.applicationNode.parameters = {
            ...this.applicationNode.parameters,
            scriptsEnabled: enabled,
        };
        this.saveNode();
    }

    onRunForNumMinChange(value: number): void {
        if (!this.scriptsEnabled) {
            return;
        }
        this.applicationNode.parameters = {
            ...this.applicationNode.parameters,
            runForNumMin: clampRunForNumMin(value),
        };
        this.saveNode();
    }

    onDisplayHzChange(value: number): void {
        if (!this.scriptsEnabled) {
            return;
        }
        this.applicationNode.parameters = {
            ...this.applicationNode.parameters,
            displayHz: clampDisplayHz(value),
        };
        this.saveNode();
    }

    // call saveNode to save node parameters
    saveNode() {
        this.cd.detectChanges();
        this.applicationAPI.applicationNodeService.updateNode(this.applicationNode);
    }
}
