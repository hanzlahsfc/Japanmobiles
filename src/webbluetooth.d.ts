// Minimal Web Bluetooth types (lib.dom doesn't include them)
interface BluetoothDevice {
  name?: string
  id: string
  gatt?: BluetoothRemoteGATTServer
  addEventListener(type: 'gattserverdisconnected', cb: () => void): void
}
interface BluetoothRemoteGATTServer {
  connected: boolean
  connect(): Promise<BluetoothRemoteGATTServer>
  disconnect(): void
  getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTService>
}
interface BluetoothRemoteGATTService {
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>
}
interface BluetoothRemoteGATTCharacteristic {
  properties: { write?: boolean; writeWithoutResponse?: boolean; read?: boolean }
  writeValue(value: BufferSource): Promise<void>
  writeValueWithoutResponse(value: BufferSource): Promise<void>
}
interface BluetoothRequestDeviceOptions {
  filters: { services?: string[]; name?: string; namePrefix?: string }[]
  optionalServices?: string[]
  acceptAllDevices?: boolean
}
interface Navigator {
  bluetooth?: {
    requestDevice(options: BluetoothRequestDeviceOptions): Promise<BluetoothDevice>
  }
}
type BluetoothServiceUUID = string
