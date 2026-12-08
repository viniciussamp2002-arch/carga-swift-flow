type NativeDetector = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
};
type NativeDetectorConstructor = {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats: () => Promise<string[]>;
};

// Detection is optional: Safari and some Android browsers do not expose it.
export async function nativeCode128Detector(scope: object): Promise<NativeDetector | null> {
  try {
    const Detector = (scope as { BarcodeDetector?: NativeDetectorConstructor }).BarcodeDetector;
    if (!Detector || !(await Detector.getSupportedFormats()).includes("code_128")) return null;
    return new Detector({ formats: ["code_128"] });
  } catch { return null; }
}

export async function continuousCameraFocus(track: MediaStreamTrack) {
  try {
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & { focusMode?: string[] };
    if (capabilities.focusMode?.includes("continuous")) {
      await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] });
    }
  } catch { /* Unsupported focus must never prevent scanning. */ }
}