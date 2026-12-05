import { isDesktopApp, isNativeApp } from '../lib/native'
import { Bell, Eye, Languages, Monitor, Moon, Palette, Smartphone, Sun, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { ErrorLogSection } from '../components/settings/ErrorLogSection'
import { CloudSyncSection } from '../components/settings/CloudSyncSection'
import { AutoCaptureSection } from '../components/settings/AutoCaptureSection'
import { UpdatesSection } from '../components/settings/UpdatesSection'
import { updatesSupported } from '../lib/updates'
import { cloudSyncSupported } from '../lib/cloudSync'
import { Segmented } from '../components/motion/Segmented'
import { Stagger, StaggerItem } from '../components/motion/Stagger'
import { BackupSection } from '../components/settings/BackupSection'
import { CategoryManager } from '../components/settings/CategoryManager'
import { CalendarExport, FavoritesManager, LowBalanceSetting, RatesSettings, RulesManager } from '../components/settings/MoreSettings'
import { SecuritySection } from '../components/settings/SecuritySection'
import { SyncSection } from '../components/settings/SyncSection'
import { canHostSync, canJoinSync } from '../lib/lanSync'
import { Button } from '../components/ui/Button'
import { Switch } from '../components/ui/Switch'
import { promptInstall, useInstallPrompt } from '../lib/pwa'
import { confirmDialog } from '../store/useConfirm'
import { useStore } from '../store/useStore'
import { toast } from '../store/useToast'
import type { ThemePref } from '../types'

const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)

export function Settings() {
  const settings = useStore((s) => s.settings)
  const { updateSettings, toggleBalanceHidden, resetAll } = useStore.getState()
  const installEvent = useInstallPrompt((s) => s.event)
  const installed = useInstallPrompt((s) => s.installed)

  const toggleNotifications = async (on: boolean) => {
    if (!on) return updateSettings({ notifications: false })
    const { askNotificationPermission } = await import('../lib/notify')
    if (!(await askNotificationPermission())) return toast('Notifications are blocked. Allow them for KeyTwo in your settings.', { tone: 'error' })
    updateSettings({ notifications: true })
    toast('You’ll get a reminder when bills are due')
  }

  const reset = async () => {
    const ok = await confirmDialog({
      title: 'Erase all data?',
      body: 'Every wallet, transaction, budget, goal, debt and setting will be deleted from this browser. This cannot be undone.',
      confirmLabel: 'Erase everything',
      danger: true,
    })
    if (ok) resetAll()
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />

      <Stagger className="space-y-4">
        <Section title="Profile">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Your name</span>
            <input
              className="field"
              value={settings.displayName}
              onChange={(e) => updateSettings({ displayName: e.target.value })}
              maxLength={24}
              placeholder="What should KeyTwo call you?"
            />
          </label>
        </Section>

        <Section title="Appearance">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Label icon={<Palette size={18} />} title="Theme" hint="System follows your device setting." />
            <Segmented<ThemePref>
              label="Theme"
              value={settings.theme ?? 'system'}
              onChange={(theme) => updateSettings({ theme })}
              options={[
                { value: 'system', label: 'System', icon: Monitor },
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
              ]}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Label icon={<Languages size={18} />} title="Language" hint="Wika: Filipino covers the main screens; the rest stays in English." />
            <Segmented<'en' | 'fil'>
              label="Language"
              value={settings.language ?? 'en'}
              onChange={(language) => updateSettings({ language })}
              options={[
                { value: 'en', label: 'English' },
                { value: 'fil', label: 'Filipino' },
              ]}
            />
          </div>
        </Section>

        <Section title="Privacy & security">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Label icon={<Eye size={18} />} title="Hide balances" hint="Mask amounts across the app, handy in public." />
              <Switch checked={settings.balanceHidden} onChange={toggleBalanceHidden} label="Hide balances" />
            </div>
            <div className="border-t border-line pt-4">
              <SecuritySection />
            </div>
          </div>
        </Section>

        {(canHostSync() || canJoinSync()) && (
          <Section title={canHostSync() ? 'Sync with your phone' : 'Sync with your computer'}>
            <SyncSection />
          </Section>
        )}

        {cloudSyncSupported() && (
          <Section title="Cloud sync" id="sync">
            <CloudSyncSection />
          </Section>
        )}

        {isNativeApp() && (
          <Section title="Auto-capture">
            <AutoCaptureSection />
          </Section>
        )}

        <Section title="Backups & data">
          <BackupSection />
        </Section>

        <Section title="Reminders">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Label icon={<Bell size={18} />} title="Bill notifications" hint={isNativeApp() ? 'Reminders on the due day for bills, debts and paluwagan rounds, even when KeyTwo is closed.' : 'A notification when bills are due, shown when you open KeyTwo that day.'} />
              <Switch checked={settings.notifications} onChange={toggleNotifications} label="Bill notifications" />
            </div>
            <div className="border-t border-line pt-4">
              <CalendarExport />
            </div>
            <div className="border-t border-line pt-4">
              <LowBalanceSetting />
            </div>
          </div>
        </Section>

        {!installed && (installEvent || isIOS) && (
          <Section title="Install app">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Label icon={<Smartphone size={18} />} title="Add KeyTwo to your home screen" hint="Opens full screen and works offline." />
              {installEvent ? (
                <Button variant="primary" onClick={() => void promptInstall()}>
                  Install
                </Button>
              ) : (
                <span className="text-xs text-muted">In Safari: Share, then “Add to Home Screen”.</span>
              )}
            </div>
          </Section>
        )}

        <Section title="Categories">
          <div className="space-y-5">
            <CategoryManager />
            <div className="border-t border-line pt-4">
              <RulesManager />
            </div>
          </div>
        </Section>

        <Section title="Favourites">
          <FavoritesManager />
        </Section>

        <Section title="Currencies">
          <RatesSettings />
        </Section>

        {updatesSupported() && (
          <Section title="App updates" id="updates">
            <UpdatesSection />
          </Section>
        )}

        <Section title="Error log">
          <ErrorLogSection />
        </Section>

        <Section title="Danger zone">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Delete everything KeyTwo stores in this browser.</p>
            <Button variant="danger" onClick={reset}>
              <Trash2 size={15} /> Reset all data
            </Button>
          </div>
        </Section>

        <StaggerItem>
          <p className="px-1 text-xs text-dim">
          KeyTwo v{__APP_VERSION__} · Amounts in Philippine peso (₱) unless a wallet says otherwise
          {!isNativeApp() && !isDesktopApp() && (
            <>
              {' · '}
              <a href="/download" className="text-accent hover:underline">
                Get the Android and desktop apps
              </a>
            </>
          )}
        </p>
        </StaggerItem>
      </Stagger>
    </div>
  )
}

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <StaggerItem as="section" className="panel panel-hover p-4 sm:p-5">
      <h2 id={id} className="mb-3 scroll-mt-24 text-base font-semibold">
        {title}
      </h2>
      {children}
    </StaggerItem>
  )
}

function Label({ icon, title, hint }: { icon: ReactNode; title: string; hint: string }) {
  return (
    <span className="flex items-center gap-3">
      <span className="text-muted">{icon}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </span>
  )
}
