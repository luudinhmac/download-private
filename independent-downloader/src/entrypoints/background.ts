import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { installPlaybackRelay } from '../core/playback-relay';
import { installUIRelay } from '../core/ui-relay';

export default defineBackground(() => {
  // Download bytes and writers stay in the manager. Video review has a bounded relay.
  installPlaybackRelay();
  installUIRelay();
  browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);
});
