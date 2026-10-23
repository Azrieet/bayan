import si from 'systeminformation'
import { statfs } from 'node:fs/promises'
import type { Backend, DeviceReport, DeviceTip } from '@shared/types'
import { tierFor } from '@shared/fit'
import { getDataDir, paths, readJson, writeJson } from './paths'
import { getLlamaInstance, backendOf } from './llm'

const GB = 1024 ** 3
const round1 = (n: number) => Math.round(n * 10) / 10

const DRIVER_LINKS = {
  nvidia: 'https://www.nvidia.com/Download/index.aspx',
  amd: 'https://www.amd.com/en/support/download/drivers.html',
  intel: 'https://www.intel.com/content/www/us/en/download-center/home.html'
}

/** systeminformation reports e.g. "Intel" + "Gen Intel® Core™ i7-12700F"; tidy that into one name. */
function cpuName(manufacturer: string, brand: string): string {
  const b = brand.replace(/^\s*(\d+\w*\s+)?Gen\s+/i, '').trim()
  return b.toLowerCase().includes(manufacturer.toLowerCase()) ? b : `${manufacturer} ${b}`.trim()
}

export async function getDevice(): Promise<DeviceReport | null> {
  return readJson<DeviceReport | null>(paths.device(), null)
}

export async function checkDevice(): Promise<DeviceReport> {
  const [cpu, mem, graphics, osInfo] = await Promise.all([si.cpu(), si.mem(), si.graphics(), si.osInfo()])

  let diskFreeGB = 0
  try {
    const fs = await statfs(getDataDir())
    diskFreeGB = (fs.bavail * fs.bsize) / GB
  } catch {
    // leave unknown
  }

  // Ask llama.cpp which backend actually works — more reliable than reading driver info.
  let backend: Backend = 'cpu'
  let vramGB = 0
  let gpuName: string | null = null
  try {
    const llama = await getLlamaInstance()
    backend = backendOf(llama)
    if (backend !== 'cpu') {
      vramGB = (await llama.getVramState()).total / GB
      gpuName = (await llama.getGpuDeviceNames())[0] ?? null
    }
  } catch {
    backend = 'cpu'
  }

  const controllers = graphics.controllers.filter((c) => !/basic|remote|virtual/i.test(`${c.vendor} ${c.model}`))
  const discrete = controllers.find((c) => /nvidia|amd|radeon|arc/i.test(`${c.vendor} ${c.model}`)) ?? controllers[0]
  gpuName ??= discrete?.model ?? null
  const vendor = /nvidia/i.test(gpuName ?? '') ? 'nvidia' : /amd|radeon/i.test(gpuName ?? '') ? 'amd' : /intel/i.test(gpuName ?? '') ? 'intel' : null

  const ramGB = mem.total / GB
  const hasGpu = backend !== 'cpu' && vramGB >= 1.5
  const tier = tierFor(ramGB, vramGB, hasGpu)

  const tips: DeviceTip[] = []
  if (backend === 'cpu' && vendor && vendor !== 'intel') {
    tips.push({ id: 'gpu-driver', level: 'warn', params: { gpu: gpuName ?? '' }, link: DRIVER_LINKS[vendor] })
  } else if (backend === 'cpu') {
    tips.push({ id: 'no-gpu', level: 'info' })
  } else if (backend === 'vulkan' && vendor === 'nvidia') {
    tips.push({ id: 'nvidia-vulkan', level: 'info', link: DRIVER_LINKS.nvidia })
  }
  if (ramGB < 7.5) tips.push({ id: 'low-ram', level: 'warn', params: { ram: round1(ramGB) } })
  if (diskFreeGB > 0 && diskFreeGB < 10) tips.push({ id: 'low-disk', level: 'warn', params: { free: round1(diskFreeGB) } })
  if (!tips.some((t) => t.level === 'warn')) tips.unshift({ id: 'good', level: 'ok' })

  const report: DeviceReport = {
    os: `${osInfo.distro} ${osInfo.release}`.trim(),
    cpu: { brand: cpuName(cpu.manufacturer, cpu.brand), cores: cpu.physicalCores, threads: cpu.cores },
    ramGB: round1(ramGB),
    diskFreeGB: round1(diskFreeGB),
    gpu: { name: gpuName, vramGB: round1(vramGB), backend },
    tier,
    tips,
    checkedAt: new Date().toISOString()
  }
  await writeJson(paths.device(), report)
  return report
}
