/// <reference lib="webworker" />
import {
    ApplicationBehaviors,
    ApplicationNode, OptionalPromise,
    registerApplicationBehavior,
    ScriptBuilder
} from '@universal-robots/contribution-api';
import { URCAP_ID, VENDOR_ID } from '../../../generated/contribution-constants';
import { clampDisplayHz, clampPeakLimits, clampRunForNumMin, defaultPeakLimits, DISPLAY_HZ, RUN_FOR_NUM_MIN } from './constant';
import { VIBRATION_APP_NODE_TYPE, VibrationUtilityAppNode } from './vibration-utility-app.node';
import { vibrationPeakErrorScript } from './vibration-peak-error.script';

// factory is required
const createApplicationNode = (): OptionalPromise<VibrationUtilityAppNode> => ({
    type: VIBRATION_APP_NODE_TYPE,    // type is required
    version: '1.0.0',     // version is required
    parameters: {
        scriptsEnabled: true,
        runForNumMin: RUN_FOR_NUM_MIN,
        displayHz: DISPLAY_HZ,
        peakLimits: defaultPeakLimits(),
    },
});

const scriptsEnabled = (node: VibrationUtilityAppNode): boolean => node.parameters?.scriptsEnabled !== false;

// generatePreamble is optional
const generatePreambleScriptCode = (node: VibrationUtilityAppNode): OptionalPromise<ScriptBuilder> => {
    if (!scriptsEnabled(node)) {
        return new ScriptBuilder();
    }
    const runForNumMin = clampRunForNumMin(node.parameters?.runForNumMin);
    const displayHz = clampDisplayHz(node.parameters?.displayHz);
    const xmlrpcUrl = `${location.protocol}//servicegateway/${VENDOR_ID}/${URCAP_ID}/vibration-utility-backend/xmlrpc/`;
    return new ScriptBuilder().addRaw(vibrationPeakErrorScript(runForNumMin, xmlrpcUrl, displayHz));
};

const withScriptSwitch = (loadedNode: ApplicationNode, defaultNode: VibrationUtilityAppNode): VibrationUtilityAppNode => {
    const loaded = loadedNode as VibrationUtilityAppNode;
    return {
        ...defaultNode,
        ...loaded,
        parameters: {
            ...defaultNode.parameters,
            ...loaded.parameters,
            scriptsEnabled: loaded.parameters?.scriptsEnabled !== false,
            runForNumMin: clampRunForNumMin(loaded.parameters?.runForNumMin),
            displayHz: clampDisplayHz(loaded.parameters?.displayHz),
            peakLimits: clampPeakLimits(loaded.parameters?.peakLimits),
        },
    };
};

const behaviors: ApplicationBehaviors = {
    factory: createApplicationNode,
    generatePreamble: generatePreambleScriptCode,
    upgradeNode: withScriptSwitch,
    downgradeNode: withScriptSwitch
};

registerApplicationBehavior(behaviors);
