import type { BleApi, BleFailure, BleScanned } from "./ble";

const LOW_LATENCY = 2;

export interface Scan {
  /** Null hears every device. */
  services: string[] | null;
  found(device: BleScanned): void;
  failed(error: BleFailure): void;
}

const advertises = (device: BleScanned, services: string[]) =>
  device.serviceUUIDs?.some((uuid) => services.includes(uuid.toLowerCase())) === true;

/**
 * The Bluetooth library runs one scan at a time, but the link's own search and the screen's scan
 * list can overlap. They share it here: it filters by service only when every listener does.
 */
export class BleScanner {
  private scans = new Set<Scan>();
  private running: string | null = null;

  constructor(private readonly ble: () => BleApi) {}

  start(scan: Scan): () => void {
    this.scans.add(scan);
    this.update();
    return () => {
      if (this.scans.delete(scan)) this.update();
    };
  }

  private update(): void {
    const scans = [...this.scans];
    const filter =
      scans.length > 0 && scans.every((scan) => scan.services !== null)
        ? [...new Set(scans.flatMap((scan) => scan.services as string[]))].sort()
        : null;
    const wanted = scans.length === 0 ? null : JSON.stringify(filter);
    if (wanted === this.running) return;
    if (this.running !== null) void this.ble().stopDeviceScan();
    this.running = wanted;
    if (wanted === null) return;
    void this.ble().startDeviceScan(filter, { scanMode: LOW_LATENCY }, (error, device) => {
      if (error) {
        const failed = [...this.scans];
        this.scans.clear();
        this.update();
        for (const scan of failed) scan.failed(error);
        return;
      }
      if (!device) return;
      for (const scan of this.scans) {
        if (scan.services === null || advertises(device, scan.services)) scan.found(device);
      }
    });
  }
}
