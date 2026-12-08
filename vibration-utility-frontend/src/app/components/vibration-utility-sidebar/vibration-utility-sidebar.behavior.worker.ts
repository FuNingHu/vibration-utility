/// <reference lib="webworker" />
import { registerSidebarBehavior, SidebarItemBehaviors } from '@universal-robots/contribution-api';

const behaviors: SidebarItemBehaviors = {
    factory: () => ({
        type: 'funh-vibration-utility-vibration-utility-sidebar',
        version: '1.0.0',
    }),
};

registerSidebarBehavior(behaviors);
