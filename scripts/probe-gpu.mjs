// Diagnostic: prints which compute backend node-llama-cpp picks on this machine.
// Usage: node scripts/probe-gpu.mjs
import { getLlama } from 'node-llama-cpp'

const llama = await getLlama({ build: 'never' })
console.log('backend:', llama.gpu || 'cpu')
console.log('devices:', await llama.getGpuDeviceNames())
const vram = await llama.getVramState()
console.log('vram total GB:', (vram.total / 1024 ** 3).toFixed(2), 'free GB:', (vram.free / 1024 ** 3).toFixed(2))
console.log('cpu threads (math cores):', llama.cpuMathCores)
await llama.dispose()
