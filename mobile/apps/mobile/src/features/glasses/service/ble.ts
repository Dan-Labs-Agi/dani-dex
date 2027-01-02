/** The part of react-native-ble-plx that the glasses use, so that tests can stand in for it. */
export interface BleScanned {
  id: string;
  name: string | null;
  localName: string | null;
  rssi: number | null;
  serviceUUIDs: string[] | null;
}

export interface BleFailure {
  message?: string;
  reason?: string | null;
  errorCode?: number;
  androidErrorCode?: number | null;
}

export interface BleValue {
  value: string | null;
}

export interface BleSubscription {
  remove(): void;
}

export interface BleApi {
  state(): Promise<string>;
  onStateChange(listener: (state: string) => void, emitCurrentState?: boolean): BleSubscription;
  startDeviceScan(
    serviceUuids: string[] | null,
    options: { scanMode?: number } | null,
    listener: (error: BleFailure | null, device: BleScanned | null) => void,
  ): Promise<void> | void;
  stopDeviceScan(): Promise<void> | void;
  connectToDevice(id: string, options?: { refreshGatt?: "OnConnected" }): Promise<{ name: string | null }>;
  cancelDeviceConnection(id: string): Promise<unknown>;
  onDeviceDisconnected(id: string, listener: (error: BleFailure | null) => void): BleSubscription;
  requestConnectionPriorityForDevice(id: string, priority: number): Promise<unknown>;
  requestMTUForDevice(id: string, mtu: number): Promise<{ mtu: number }>;
  discoverAllServicesAndCharacteristicsForDevice(id: string): Promise<unknown>;
  servicesForDevice(id: string): Promise<Array<{ uuid: string }>>;
  characteristicsForDevice(id: string, service: string): Promise<Array<{ uuid: string }>>;
  monitorCharacteristicForDevice(
    id: string,
    service: string,
    characteristic: string,
    listener: (error: BleFailure | null, characteristic: BleValue | null) => void,
  ): BleSubscription;
  readRSSIForDevice(id: string): Promise<{ rssi: number | null }>;
  writeCharacteristicWithResponseForDevice(
    id: string,
    service: string,
    characteristic: string,
    value: string,
  ): Promise<unknown>;
  writeCharacteristicWithoutResponseForDevice(
    id: string,
    service: string,
    characteristic: string,
    value: string,
  ): Promise<unknown>;
}

export const SERVICE = "7b9a0001-3c2e-4f6a-8d1b-2e5f6a7b8c9d";
/** Newer glasses advertise their own service id and offer the same three channels. */
export const DAN_SERVICE = "d4a10001-6c3b-4a5e-9e0b-0a7a5e5d0001";
export const MIC = "7b9a0002-3c2e-4f6a-8d1b-2e5f6a7b8c9d";
export const SPK = "7b9a0003-3c2e-4f6a-8d1b-2e5f6a7b8c9d";
export const CTRL = "7b9a0004-3c2e-4f6a-8d1b-2e5f6a7b8c9d";
