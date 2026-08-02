/**
 * Import flow: parse tags, de-duplicate by content hash, store to IndexedDB.
 */

import { AlertCircle, CheckCircle2, CopyCheck, HardDrive, Play, XCircle } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, LinkButton } from '../components/Button'
import { TopBar } from '../components/TopBar'
import { UploadDropzone } from '../components/UploadDropzone'
import { addTrack, requestPersistentStorage, toUserMessage, trackExists } from '../db/indexedDb'
import { useStorageUsage } from '../hooks/useIndexedDb'
import { usePlayer } from '../hooks/usePlayer'
import { formatBytes } from '../lib/audio'
import { isSupportedAudioFile, parseAudioFile } from '../lib/id3'
import type { ImportResult } from '../types'

interface Progress {
  done: number
  total: number
  currentFile: string
}

export default function Upload() {
  const { playTracks } = usePlayer()
  const [progress, setProgress] = useState<Progress | null>(null)
  const [results, setResults] = useState<ImportResult[]>([])
  const [importedIds, setImportedIds] = useState<string[]>([])
  // Bumped after each import so the storage estimate refreshes.
  const [usageKey, setUsageKey] = useState(0)
  const usage = useStorageUsage(usageKey)
  const cancelRef = useRef(false)

  const importFiles = useCallback(async (files: File[]) => {
    const audioFiles = files.filter(isSupportedAudioFile)
    const rejected = files.length - audioFiles.length

    if (audioFiles.length === 0) {
      toast.error('No audio files found', {
        description: 'Tuneo accepts MP3, M4A, AAC, FLAC, OGG, Opus, WAV and AIFF files.',
      })
      return
    }
    if (rejected > 0) {
      toast.warning(`Skipped ${rejected} non-audio ${rejected === 1 ? 'file' : 'files'}`)
    }

    // Ask once, on the first real import, when the intent is obvious.
    void requestPersistentStorage()

    cancelRef.current = false
    setResults([])
    setImportedIds([])

    const collected: ImportResult[] = []
    const added: string[] = []

    // Sequential on purpose: each file is hashed into memory, so parsing a
    // whole folder in parallel is a reliable way to hit an out-of-memory kill.
    for (const [index, file] of audioFiles.entries()) {
      if (cancelRef.current) break
      setProgress({ done: index, total: audioFiles.length, currentFile: file.name })

      try {
        const parsed = await parseAudioFile(file)

        if (await trackExists(parsed.id)) {
          collected.push({ fileName: file.name, status: 'duplicate', trackId: parsed.id })
          continue
        }

        const { artwork, ...meta } = parsed
        await addTrack({ track: meta, audio: file, artwork })
        collected.push({ fileName: file.name, status: 'added', trackId: parsed.id })
        added.push(parsed.id)
      } catch (error) {
        collected.push({
          fileName: file.name,
          status: 'error',
          message: toUserMessage(error),
        })
        // Storage being full will fail every remaining file too; stop early
        // rather than showing the same error a hundred times.
        if (error instanceof Error && error.name === 'StorageQuotaError') {
          toast.error(error.message)
          break
        }
      }
    }

    setProgress(null)
    setResults(collected)
    setImportedIds(added)
    setUsageKey((key) => key + 1)

    const addedCount = collected.filter((r) => r.status === 'added').length
    const duplicates = collected.filter((r) => r.status === 'duplicate').length
    const failures = collected.filter((r) => r.status === 'error').length

    if (addedCount > 0) {
      toast.success(`Imported ${addedCount} ${addedCount === 1 ? 'song' : 'songs'}`, {
        description:
          duplicates > 0 ? `${duplicates} already in your library were skipped.` : undefined,
      })
    } else if (duplicates > 0 && failures === 0) {
      toast.info('Everything you picked is already in your library')
    } else if (failures > 0) {
      toast.error(`${failures} ${failures === 1 ? 'file' : 'files'} could not be imported`)
    }
  }, [])

  const busy = progress !== null
  const percent = progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0

  const addedResults = results.filter((r) => r.status === 'added')
  const duplicateResults = results.filter((r) => r.status === 'duplicate')
  const errorResults = results.filter((r) => r.status === 'error')

  return (
    <>
      <TopBar
        title="Add music"
        subtitle="Import audio from this device. Files are stored in your browser and never uploaded."
      />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-10 sm:px-6">
        <UploadDropzone onFiles={(files) => void importFiles(files)} disabled={busy} />

        {progress ? (
          <div
            className="bg-surface rounded-card p-4"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <p className="text-ink truncate text-sm font-medium">
                Reading tags from {progress.currentFile}
              </p>
              <p className="text-ink-muted shrink-0 text-xs tabular-nums">
                {progress.done} / {progress.total}
              </p>
            </div>
            <div
              className="bg-surface-hover h-2 w-full overflow-hidden rounded-full"
              role="progressbar"
              aria-valuenow={Math.round(percent)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Import progress"
            >
              <div
                className="bg-accent h-full rounded-full transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="mt-3"
              onClick={() => {
                cancelRef.current = true
                toast.info('Stopping after the current file…')
              }}
            >
              Stop importing
            </Button>
          </div>
        ) : null}

        {results.length > 0 ? (
          <div className="bg-surface rounded-card p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="text-ink flex-1 text-sm font-semibold">Import summary</h2>
              {importedIds.length > 0 ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => playTracks(importedIds, 0)}>
                    <Play className="size-3.5 fill-current" aria-hidden="true" />
                    Play these
                  </Button>
                  <LinkButton to="/songs" size="sm">
                    Go to library
                  </LinkButton>
                </>
              ) : null}
            </div>

            <ul className="flex flex-wrap gap-4 text-sm">
              <Stat
                icon={<CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />}
                label={`${addedResults.length} added`}
              />
              {duplicateResults.length > 0 ? (
                <Stat
                  icon={<CopyCheck className="text-ink-subtle size-4" aria-hidden="true" />}
                  label={`${duplicateResults.length} already in library`}
                />
              ) : null}
              {errorResults.length > 0 ? (
                <Stat
                  icon={<XCircle className="text-danger size-4" aria-hidden="true" />}
                  label={`${errorResults.length} failed`}
                />
              ) : null}
            </ul>

            {errorResults.length > 0 ? (
              <div className="border-danger/30 bg-danger/5 mt-4 rounded-lg border p-3">
                <p className="text-danger flex items-center gap-2 text-sm font-medium">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  These files could not be imported
                </p>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {errorResults.map((result) => (
                    <li key={result.fileName} className="text-ink-muted text-xs">
                      <span className="text-ink font-medium">{result.fileName}</span>
                      {result.message ? ` — ${result.message}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {duplicateResults.length > 0 ? (
              <details className="mt-3">
                <summary className="text-ink-muted hover:text-ink cursor-pointer text-xs">
                  Show {duplicateResults.length} skipped duplicate
                  {duplicateResults.length === 1 ? '' : 's'}
                </summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {duplicateResults.map((result) => (
                    <li key={result.fileName} className="text-ink-subtle text-xs">
                      {result.fileName}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}

        {usage ? (
          <div className="bg-surface rounded-card flex items-center gap-3 p-4">
            <HardDrive className="text-ink-subtle size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-ink text-sm font-medium">
                {formatBytes(usage.usage)} of {formatBytes(usage.quota)} used
              </p>
              <div className="bg-surface-hover mt-1.5 h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className={usage.percent > 85 ? 'bg-danger h-full' : 'bg-accent h-full'}
                  style={{ width: `${Math.min(usage.percent, 100)}%` }}
                />
              </div>
              <p className="text-ink-subtle mt-1.5 text-xs">
                This is the storage your browser allows for this site. Clearing site data removes
                your library, so keep a backup from Settings.
              </p>
            </div>
          </div>
        ) : null}

        <section className="text-ink-muted text-sm leading-relaxed">
          <h2 className="text-ink mb-2 text-sm font-semibold">How importing works</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Title, artist, album, year, genre and embedded cover art are read from the file's ID3
              tags. Untagged files fall back to their filename.
            </li>
            <li>
              Each file is fingerprinted by its contents, so importing the same song twice is
              skipped even if you renamed it.
            </li>
            <li>
              Nothing leaves this device. There is no account and no server — which also means
              clearing your browser data deletes the library.
            </li>
          </ul>
        </section>
      </div>
    </>
  )
}

function Stat({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <li className="text-ink-muted flex items-center gap-1.5">
      {icon}
      {label}
    </li>
  )
}
