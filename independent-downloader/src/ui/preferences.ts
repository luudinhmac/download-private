import { browser } from "wxt/browser";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  preferences,
  type Preferences,
} from "../shared/preferences";

export class PreferenceStore {
  value: Preferences = { ...DEFAULT_PREFERENCES };
  private readonly listeners = new Set<(value: Preferences) => void>();
  private readonly system = matchMedia("(prefers-color-scheme: dark)");
  private writes: Promise<void> = Promise.resolve();
  constructor() {
    this.system.addEventListener("change", () => this.apply());
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[PREFERENCES_KEY]) {
        this.value = preferences(changes[PREFERENCES_KEY].newValue);
        this.apply();
      }
    });
    this.apply();
  }
  async load() {
    this.value = preferences(
      (await browser.storage.local.get(PREFERENCES_KEY))[PREFERENCES_KEY],
    );
    this.apply();
  }
  subscribe(listener: (value: Preferences) => void) {
    this.listeners.add(listener);
    listener(this.value);
    return () => this.listeners.delete(listener);
  }
  update(change: Partial<Preferences>): Promise<void> {
    this.value = preferences({ ...this.value, ...change });
    this.apply();
    const snapshot = { ...this.value };
    const write = this.writes
      .catch(() => {})
      .then(() => browser.storage.local.set({ [PREFERENCES_KEY]: snapshot }));
    this.writes = write;
    return write;
  }
  private apply() {
    const root = document.documentElement;
    root.dataset.theme =
      this.value.theme === "system"
        ? this.system.matches
          ? "dark"
          : "light"
        : this.value.theme;
    root.dataset.density = this.value.density;
    root.dataset.motion = this.value.motion ? "auto" : "off";
    root.dataset.thumbnail = this.value.thumbnail;
    for (const listener of this.listeners) listener(this.value);
  }
}
