import {
  Database,
  Download,
  FlaskConical,
  HardDrive,
  Headphones,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload as UploadIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../components/Button'
import { TopBar } from '../components/TopBar'
import { clearLibrary, requestPersistentStorage, toUserMessage } from '../db/indexedDb'
import { usePlaylists, useStorageUsage, useTracks } from '../hooks/useIndexedDb'
import { useTheme } from '../hooks/useTheme'
import { applyImport, downloadExport, parseExport } from '../lib/backup'
import { isDemoSeedEnabled, seedDemoLibrary } from '../lib/demoSeed'
import { importTop50PreviewClips } from '../lib/itunesPreview'
import { formatBytes } from '../lib/audio'
import type { ThemePreference } from '../types'

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export default function Settings() {
  const { preference, setTheme } = useTheme()
  const tracks = useTracks()
  const playlists = usePlaylists()
  const [usageKey, setUsageKey] = useState(0)
  const usage = useStorageUsage(usageKey)
  const [busy, setBusy] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const refresh = () => setUsageKey((key) => key + 1)

  const exportLibrary = async () => {
    setBusy('export')
    try {
      const fileName = await downloadExport()
      toast.success('Backup downloaded', { description: fileName })
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const importLibrary = async (file: File) => {
    setBusy('import')
    try {
      const backup = parseExport(await file.text())
      const summary = await applyImport(backup)

      if (summary.tracksLinked === 0 && summary.playlistsAdded === 0) {
        toast.warning('Nothing could be restored', {
          description:
            'None of the songs in this backup are stored in this browser. Re-import the audio files first, then restore again.',
        })
      } else {
        toast.success(
          `Restored ${summary.tracksLinked} ${summary.tracksLinked === 1 ? 'song' : 'songs'} and ${summary.playlistsAdded} ${summary.playlistsAdded === 1 ? 'playlist' : 'playlists'}`,
          {
            description:
              summary.tracksMissingAudio > 0
                ? `${summary.tracksMissingAudio} songs need their audio re-imported: ${summary.missingTitles.slice(0, 3).join(', ')}${summary.tracksMissingAudio > 3 ? '…' : ''}`
                : undefined,
            duration: summary.tracksMissingAudio > 0 ? 10000 : 4000,
          },
        )
      }
      refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : toUserMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const makePersistent = async () => {
    const granted = await requestPersistentStorage()
    if (granted) {
      toast.success('Storage marked as persistent', {
        description: 'Your browser will not evict this library to reclaim space.',
      })
    } else {
      toast.info('Your browser declined persistent storage', {
        description: 'Installing Tuneo to your home screen usually makes it grant this.',
      })
    }
  }

  const seed = async () => {
    setBusy('seed')
    try {
      const { added, skipped } = await seedDemoLibrary()
      toast.success(
        added > 0 ? `Added ${added} demo songs and 2 playlists` : 'Demo library already loaded',
        { description: skipped > 0 ? `${skipped} demo songs were already present.` : undefined },
      )
      refresh()
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const importPreviews = async () => {
    setBusy('previews')
    try {
      const { added, skipped, missing, missingTitles } = await importTop50PreviewClips()
      if (added === 0 && skipped === 0) {
        toast.error('No preview clips could be imported', {
          description: missingTitles.slice(0, 3).join(', ') || 'iTunes returned no matches.',
        })
      } else {
        toast.success(
          added > 0
            ? `Added ${added} preview clips and a playlist`
            : 'Preview clips already in your library',
          {
            description: [
              skipped > 0 ? `${skipped} already present` : null,
              missing > 0 ? `${missing} not found on iTunes` : null,
              'Clips are ~30s and need network to play.',
            ]
              .filter(Boolean)
              .join(' · '),
            duration: 8000,
          },
        )
      }
      refresh()
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const wipe = async () => {
    const confirmed = window.confirm(
      'Delete every song, playlist and setting stored by Tuneo in this browser? This cannot be undone.',
    )
    if (!confirmed) return
    setBusy('wipe')
    try {
      await clearLibrary()
      toast.success('Library cleared')
      refresh()
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <TopBar title="Settings" subtitle="Appearance, backups and storage." />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pb-10 sm:px-6">
        {/* --- Appearance --- */}
        <Section title="Appearance" description="Pick a theme or follow your operating system.">
          <div
            role="radiogroup"
            aria-label="Theme"
            className="border-line inline-flex gap-1 rounded-full border p-1"
          >
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={preference === value}
                onClick={() => setTheme(value)}
                className={
                  preference === value
                    ? 'bg-accent text-accent-ink inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium'
                }
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </Section>

        {/* --- Backup --- */}
        <Section
          title="Backup and restore"
          description="Exports your track details and playlists as JSON. Audio files are not included — they are far too large for a single file — but because every track is identified by its contents, restoring re-links to any audio still in this browser."
        >
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void exportLibrary()} disabled={busy !== null}>
              <Download className="size-4" aria-hidden="true" />
              Export library
            </Button>
            <Button onClick={() => fileInputRef.current?.click()} disabled={busy !== null}>
              <UploadIcon className="size-4" aria-hidden="true" />
              Restore from backup
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void importLibrary(file)
                event.target.value = ''
              }}
            />
          </div>
          <p className="text-ink-muted mt-3 text-xs">
            Currently {tracks?.length ?? 0} songs and {playlists?.length ?? 0} playlists.
          </p>
        </Section>

        {/* --- Storage --- */}
        <Section
          title="Storage"
          description="Your library lives in this browser's IndexedDB. Clearing site data — or a browser cleaning up space — will remove it."
        >
          {usage ? (
            <>
              <div className="mb-2 flex items-center gap-2 text-sm">
                <HardDrive className="text-ink-subtle size-4" aria-hidden="true" />
                <span className="text-ink font-medium">
                  {formatBytes(usage.usage)} used of {formatBytes(usage.quota)}
                </span>
                <span className="text-ink-subtle">({usage.percent.toFixed(1)}%)</span>
              </div>
              <div className="bg-surface-hover h-2 w-full overflow-hidden rounded-full">
                <div
                  className={usage.percent > 85 ? 'bg-danger h-full' : 'bg-accent h-full'}
                  style={{ width: `${Math.min(usage.percent, 100)}%` }}
                />
              </div>
            </>
          ) : (
            <p className="text-ink-muted text-sm">
              This browser doesn't report a storage estimate.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void makePersistent()}>
              <ShieldCheck className="size-4" aria-hidden="true" />
              Request persistent storage
            </Button>
            <Button variant="danger" onClick={() => void wipe()} disabled={busy !== null}>
              <Trash2 className="size-4" aria-hidden="true" />
              Delete everything
            </Button>
          </div>
        </Section>

        <Section
          title="Preview clips"
          description="Pull ~30 second previews from Apple's public iTunes Search API. These are not full songs — they stream from Apple and need a network connection to play."
        >
          <Button onClick={() => void importPreviews()} disabled={busy !== null}>
            <Headphones className="size-4" aria-hidden="true" />
            {busy === 'previews' ? 'Importing previews…' : 'Import top 50 preview clips'}
          </Button>
          <p className="text-ink-muted mt-3 text-xs">
            Searches iTunes for a curated all-time hits list, adds matching preview tracks with
            artwork, and creates a “Top 50 — preview clips” playlist. Safe to run twice — duplicates
            are skipped.
          </p>
        </Section>

        {/* --- Dev tools --- */}
        {isDemoSeedEnabled() ? (
          <Section
            title="Developer tools"
            description="Only shown in development builds, or when VITE_ENABLE_DEMO_SEED is set."
          >
            <Button onClick={() => void seed()} disabled={busy !== null}>
              <FlaskConical className="size-4" aria-hidden="true" />
              Seed demo library
            </Button>
            <p className="text-ink-muted mt-3 text-xs">
              Adds 8 short synthesised tracks (real, playable audio with generated cover art) and 2
              playlists, so the whole UI can be exercised without importing files.
            </p>
          </Section>
        ) : null}

        <Section
          title="About"
          description="Tuneo is a local-first player. There is no account, no server and no analytics — your music never leaves this device."
        >
          <p className="text-ink-muted flex items-center gap-2 text-sm">
            <Database className="size-4 shrink-0" aria-hidden="true" />
            Data is stored in IndexedDB under the database name{' '}
            <code className="text-ink">tuneo</code>.
          </p>
        </Section>
      </div>
    </>
  )
}

function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-surface rounded-card p-5">
      <h2 className="text-ink text-base font-semibold">{title}</h2>
      <p className="text-ink-muted mt-1 mb-4 text-sm leading-relaxed">{description}</p>
      {children}
    </section>
  )
}
