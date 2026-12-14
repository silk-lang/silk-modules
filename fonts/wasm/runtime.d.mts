import type { WasmSource } from './harfrust.ts'
export function instantiate(source: WasmSource): Promise<(
  name: string, inputs: ReadonlyArray<Uint8Array>, args: number[]
) => { status: number, outputs: Array<[number, Uint8Array]> }>
