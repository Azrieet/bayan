import type { BayanBridge } from '../shared/types'

declare global {
  interface Window {
    bayan: BayanBridge
  }
}

export {}
