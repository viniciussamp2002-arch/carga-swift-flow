import { describe, expect, it, vi } from "vitest";
import { continuousCameraFocus, nativeCode128Detector } from "./barcode-camera";

describe("camera barcode compatibility", () => {
  it("uses native detection only when Code 128 is supported", async () => {
    const construct = vi.fn();
    class Detector {
      static getSupportedFormats = async () => ["code_128"];
      constructor(options: { formats: string[] }) { construct(options); }
      detect = async () => [];
    }
    expect(await nativeCode128Detector({ BarcodeDetector: Detector })).toBeInstanceOf(Detector);
    expect(construct).toHaveBeenCalledWith({ formats: ["code_128"] });
    Detector.getSupportedFormats = async () => ["qr_code"];
    expect(await nativeCode128Detector({ BarcodeDetector: Detector })).toBeNull();
    expect(construct).toHaveBeenCalledTimes(1);
  });
  it("keeps the fallback available without native support or on native failure", async () => {
    expect(await nativeCode128Detector({})).toBeNull();
    class Detector {
      static getSupportedFormats = async (): Promise<string[]> => { throw new Error("unsupported"); };
      detect = async () => [];
    }
    expect(await nativeCode128Detector({ BarcodeDetector: Detector })).toBeNull();
  });
  it("requests continuous focus only when the camera supports it", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = { getCapabilities: () => ({ focusMode: ["continuous"] }), applyConstraints } as unknown as MediaStreamTrack;
    await continuousCameraFocus(track);
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
    applyConstraints.mockClear();
    await continuousCameraFocus({ getCapabilities: () => ({}), applyConstraints } as unknown as MediaStreamTrack);
    expect(applyConstraints).not.toHaveBeenCalled();
  });
  it("continues scanning when a focus request is rejected", async () => {
    const applyConstraints = vi.fn().mockRejectedValue(new Error("unsupported"));
    await expect(continuousCameraFocus({ getCapabilities: () => ({ focusMode: ["continuous"] }), applyConstraints } as unknown as MediaStreamTrack)).resolves.toBeUndefined();
  });
});