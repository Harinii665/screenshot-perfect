import { describe, expect, it, vi } from "vitest";
import { VoicePromptCache } from "@/lib/voice-prompt-cache";
import { bookingPrompt, nextBookingVoicePrompt } from "@/lib/portal-conversation";
import type { Language } from "@/lib/receptionist";

const signal = () => new AbortController().signal;
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("bounded static booking audio preparation", () => {
  it.each(["English", "Telugu", "Hindi"] as const)(
    "only predicts exact static questions in %s, without dynamic record details",
    (language) => {
      const name = bookingPrompt(language);
      const phone = nextBookingVoicePrompt(name, language);
      expect(phone).toBeTruthy();
      const birth = nextBookingVoicePrompt(phone!, language);
      expect(birth).toBeTruthy();
      expect(nextBookingVoicePrompt(birth!, language)).toBeUndefined();
      expect(nextBookingVoicePrompt(name + " Sample Patient", language)).toBeUndefined();
      expect(nextBookingVoicePrompt("Dr. Fictional · 2026-12-22 10:30", language)).toBeUndefined();
    },
  );

  it("prepares the next new-patient question without using the patient's name", () => {
    const next = nextBookingVoicePrompt(
      "I can register a new fictional patient. Say or type the full name.",
      "English",
    );
    expect(next).toBe(
      "Say or type the new patient's phone number. Include the country code for international numbers.",
    );
  });

  it("joins the in-flight preparation and reuses audio without a duplicate request", async () => {
    const cache = new VoicePromptCache();
    const pending = deferred<string>();
    const load = vi.fn(async () => pending.promise);
    cache.prepare("English", "next prompt", load);
    cache.prepare("English", "next prompt", load);
    const result = cache.get("English", "next prompt", load, signal());
    await Promise.resolve();
    expect(load).toHaveBeenCalledOnce();
    pending.resolve("audio");
    await expect(result).resolves.toEqual({ wav: "audio", source: "prepared" });
    await expect(cache.get("English", "next prompt", load, signal())).resolves.toEqual({
      wav: "audio",
      source: "cached",
    });
    expect(load).toHaveBeenCalledOnce();
  });

  it("cancels an unrelated preparation and does not reuse an old language", async () => {
    const cache = new VoicePromptCache();
    const pending = deferred<string>();
    let speculative: AbortSignal | undefined;
    const load = vi.fn(async (language: Language, _text: string, abort: AbortSignal) => {
      if (language === "English") {
        speculative = abort;
        return pending.promise;
      }
      return "hindi audio";
    });
    cache.prepare("English", "prompt", load);
    await Promise.resolve();
    await expect(cache.get("Hindi", "prompt", load, signal())).resolves.toEqual({
      wav: "hindi audio",
      source: "sarvam",
    });
    expect(speculative?.aborted).toBe(true);
    pending.resolve("old audio");
  });

  it("does not repopulate a cleared cache if a late request returns", async () => {
    const cache = new VoicePromptCache();
    const pending = deferred<string>();
    const load = vi.fn(async () => pending.promise);
    cache.prepare("English", "prompt", load);
    const result = cache.get("English", "prompt", load, signal());
    const rejected = expect(result).rejects.toThrow("Voice cache cleared");
    await Promise.resolve();
    cache.clear();
    pending.resolve("old audio");
    await rejected;
    const fresh = vi.fn(async () => "fresh audio");
    await expect(cache.get("English", "prompt", fresh, signal())).resolves.toEqual({
      wav: "fresh audio",
      source: "sarvam",
    });
    expect(fresh).toHaveBeenCalledOnce();
  });

  it("falls back to normal synthesis when a prepared prompt fails", async () => {
    const cache = new VoicePromptCache();
    const pending = deferred<string>();
    const load = vi
      .fn(async () => "fresh audio")
      .mockImplementationOnce(async () => pending.promise);
    cache.prepare("Telugu", "prompt", load);
    const result = cache.get("Telugu", "prompt", load, signal());
    pending.reject(new Error("Unavailable"));
    await expect(result).resolves.toEqual({ wav: "fresh audio", source: "sarvam" });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not use prepared audio after a playback request is aborted", async () => {
    const cache = new VoicePromptCache();
    const pending = deferred<string>();
    const load = vi.fn(async () => pending.promise);
    const controller = new AbortController();
    cache.prepare("English", "prompt", load);
    const result = cache.get("English", "prompt", load, controller.signal);
    const rejected = expect(result).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    pending.resolve("audio");
    await rejected;
  });

  it("bounds speculative requests and never repeatedly prefetches a failed prompt", async () => {
    const cache = new VoicePromptCache();
    const load = vi.fn(async () => "audio");
    for (let i = 0; i < 6; i++) {
      cache.prepare("English", String(i), load);
      await Promise.resolve();
    }
    expect(load).toHaveBeenCalledTimes(4);
    cache.prepare("English", "0", load);
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("bounds retained audio to eight entries and skips oversized results", async () => {
    const cache = new VoicePromptCache();
    const load = vi.fn(async () => "audio");
    for (let i = 0; i < 9; i++) await cache.get("English", String(i), load, signal());
    expect((await cache.get("English", "0", load, signal())).source).toBe("sarvam");
    expect((await cache.get("English", "8", load, signal())).source).toBe("cached");
    const large = vi.fn(async () => "a".repeat(1_500_001));
    await cache.get("English", "large", large, signal());
    await cache.get("English", "large", large, signal());
    expect(large).toHaveBeenCalledTimes(2);
  });
});
