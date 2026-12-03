// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A folder in memory, standing in for the File System Access API directory handle. */
const files = new Map<string, string>()
const dir = {
  name: 'KeyTwo Backups',
  queryPermission: async () => 'granted' as const,
  requestPermission: async () => 'granted' as const,
  getFileHandle: async (name: string) => ({
    getFile: async () => {
      if (!files.has(name)) throw new Error('missing')
      return new Blob([files.get(name)!])
    },
    createWritable: async () => {
      let buf = ''
      return {
        write: async (d: string) => {
          buf += d
        },
        close: async () => {
          files.set(name, buf)
        },
      }
    },
  }),
  removeEntry: async (name: string) => {
    files.delete(name)
  },
  async *keys() {
    yield* files.keys()
  },
}

vi.mock('../lib/files', () => ({
  filesSupported: () => true,
  kvGet: async (key: string) => (key === 'backupDir' ? dir : undefined),
  kvSet: async () => undefined,
  kvDelete: async () => undefined,
  receiptsForBackup: async () => [],
  restoreReceipts: async () => 0,
}))

const { checkForNewer, deviceId, keepThisDevice, loadNewer, runAutoBackup, useAutoBackup } = await import('./autoBackup')
const { useStore } = await import('./useStore')

const today = (() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})()

/** What another computer would have written: a full backup tagged with its own device id. */
function otherDeviceBackup(exportedAt: string, walletName: string) {
  const data = useStore.getState().exportData()
  return JSON.stringify({ ...data, wallets: [{ ...data.wallets[0], name: walletName }], exportedAt, deviceId: 'other-laptop' })
}

describe('sync through the backup folder', () => {
  beforeEach(() => {
    files.clear()
    localStorage.clear()
    ;(window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = () => undefined
    useStore.getState().importData({
      ...useStore.getState().exportData(),
      wallets: [{ id: 'w1', name: 'Mine', kind: 'cash', theme: 'forest', openingBalance: 0, order: 0, archived: false }],
      transactions: [],
    })
    useStore.getState().updateSettings({ autoBackup: true })
    useAutoBackup.setState({ newer: null })
  })

  it('tags its own backups and doesn’t offer them back', async () => {
    expect(await runAutoBackup()).toBe('saved')
    const saved = JSON.parse(files.get(`keytwo-auto-${today}.json`)!)
    expect(saved.deviceId).toBe(deviceId())
    expect(await checkForNewer()).toBeNull()
  })

  it('finds newer data from another device, won’t save over it, and loads it on request', async () => {
    files.set(`keytwo-auto-${today}.json`, otherDeviceBackup('2999-01-01T00:00:00.000Z', 'From laptop'))
    expect(await checkForNewer()).toMatchObject({ exportedAt: '2999-01-01T00:00:00.000Z', encrypted: false })

    // A save now would clobber the laptop's work, so it's held back.
    expect(await runAutoBackup()).toBe('newer-elsewhere')
    expect(JSON.parse(files.get(`keytwo-auto-${today}.json`)!).deviceId).toBe('other-laptop')

    await loadNewer()
    expect(useStore.getState().wallets[0].name).toBe('From laptop')
    expect(useAutoBackup.getState().newer).toBeNull()
    // Once loaded, this device saves again as normal.
    expect(await runAutoBackup()).toBe('saved')
  })

  it('can keep this device’s data instead, which then replaces the folder copy', async () => {
    files.set(`keytwo-auto-${today}.json`, otherDeviceBackup('2999-01-01T00:00:00.000Z', 'From laptop'))
    await checkForNewer()
    keepThisDevice()
    await vi.waitFor(() => expect(JSON.parse(files.get(`keytwo-auto-${today}.json`)!).deviceId).toBe(deviceId()))
    expect(useStore.getState().wallets[0].name).toBe('Mine')
  })

  it('offers another device’s data to a device joining the folder, but not once this one has saved since', async () => {
    files.set('keytwo-auto-2020-01-01.json', otherDeviceBackup('2020-01-01T00:00:00.000Z', 'Old'))
    expect(await checkForNewer()).not.toBeNull()
    keepThisDevice()
    await vi.waitFor(() => expect(files.has(`keytwo-auto-${today}.json`)).toBe(true))
    expect(await checkForNewer()).toBeNull()
  })
})
