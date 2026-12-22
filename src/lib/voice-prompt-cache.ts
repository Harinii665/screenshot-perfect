import type { Language } from "./receptionist";

export type AudioSource = "sarvam" | "cached" | "prepared" | "browser";
type Loader = (language: Language, text: string, signal: AbortSignal) => Promise<string>;
type AudioResult = { wav: string; source: Exclude<AudioSource, "browser"> };
type Preparation = {
  key: string;
  controller: AbortController;
  result: Promise<string | undefined>;
};

/** Bounded, call-local audio cache. At most one speculative static prompt is in flight. */
export class VoicePromptCache {
  private readonly cache = new Map<string, string>();
  private preparation: Preparation | undefined;
  private readonly attempted = new Set<string>();
  private generation = 0;

  private key(language: Language, text: string) {
    return JSON.stringify([language, text]);
  }

  private remember(key: string, wav: string) {
    // Do not retain unusually large audio responses. Playback still works.
    if (!wav || wav.length > 1_500_000) return;
    if (this.cache.size >= 8 && !this.cache.has(key)) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, wav);
  }

  private cancelPreparation() {
    this.preparation?.controller.abort();
    this.preparation = undefined;
  }

  clear() {
    this.generation++;
    this.cancelPreparation();
    this.cache.clear();
    this.attempted.clear();
  }

  /** Only callers with an exact, known static next prompt should call this. */
  prepare(language: Language, text: string, load: Loader) {
    const key = this.key(language, text);
    // Avoid repeatedly preparing retries or consuming the provider's request budget.
    if (this.cache.has(key) || this.attempted.has(key) || this.attempted.size >= 4) return;
    this.attempted.add(key);
    this.cancelPreparation();
    const controller = new AbortController();
    const generation = this.generation;
    const result = Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined;
        return load(language, text, controller.signal);
      })
      .then((wav) => {
        if (!wav || controller.signal.aborted || generation !== this.generation) return undefined;
        this.remember(key, wav);
        return wav;
      })
      .catch(() => undefined)
      .finally(() => {
        if (this.preparation?.controller === controller) this.preparation = undefined;
      });
    this.preparation = { key, controller, result };
  }

  async get(
    language: Language,
    text: string,
    load: Loader,
    signal: AbortSignal,
  ): Promise<AudioResult> {
    signal.throwIfAborted();
    const key = this.key(language, text);
    const generation = this.generation;
    if (this.preparation && this.preparation.key !== key) this.cancelPreparation();
    const cached = this.cache.get(key);
    if (cached) return { wav: cached, source: "cached" };
    const preparation = this.preparation;
    if (preparation?.key === key) {
      const wav = await preparation.result;
      signal.throwIfAborted();
      if (generation !== this.generation) throw new Error("Voice cache cleared");
      if (wav) return { wav, source: "prepared" };
    }
    const wav = await load(language, text, signal);
    signal.throwIfAborted();
    if (generation !== this.generation) throw new Error("Voice cache cleared");
    if (!wav) throw new Error("Voice unavailable");
    this.remember(key, wav);
    return { wav, source: "sarvam" };
  }
}
