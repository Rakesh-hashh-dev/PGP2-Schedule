// The v2 mobile layout's stylesheet (every rule scoped under .mobile-ui-v2)
// loads only for students who chose v2. v1 and desktop never download or
// parse it. main.jsx starts it BEFORE the app chunk for a stored-v2 device,
// so its <link> keeps its old place in the cascade: before the app CSS that
// overrides it, such as tomorrow-timeline.css.
let pending = null;

export function loadMobileV2Styles() {
  pending ||= import("../styles/mobile-v2-shell.css").catch((error) => {
    pending = null; // let a later attempt retry (offline, flaky chunk)
    throw error;
  });
  return pending;
}
