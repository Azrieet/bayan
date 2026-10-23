import type { DeviceReport, Fit, Tier } from './types'

const GB = 1024 ** 3

/**
 * Rough estimate of how well a model file will run on a device.
 * Memory needed ≈ the weights plus room for the context window.
 */
export function fitFor(sizeBytes: number, device: DeviceReport | null): Fit {
  if (!device) return 'ok'
  const need = (sizeBytes / GB) * 1.2 + 0.5
  const vram = device.gpu.backend === 'cpu' ? 0 : device.gpu.vramGB
  const ram = device.ramGB

  if (vram > 0 && need <= vram * 0.9) return 'great'
  if (vram === 0 && need <= 2) return 'great'
  if (need <= vram + ram * 0.4) return 'ok'
  if (need <= ram * 0.7) return 'tight'
  return 'too-big'
}

export const TIER_ORDER: Tier[] = ['light', 'standard', 'performance', 'power']

export function tierFor(ramGB: number, vramGB: number, hasGpu: boolean): Tier {
  if (ramGB < 7.5) return 'light'
  if (hasGpu && vramGB >= 11.5) return 'power'
  if (hasGpu && vramGB >= 5.5) return 'performance'
  if ((hasGpu && vramGB >= 3.5) || ramGB >= 14) return 'standard'
  return 'light'
}
