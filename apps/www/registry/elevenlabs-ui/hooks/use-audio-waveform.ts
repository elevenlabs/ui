"use client"

import { useEffect, useState } from "react"

/** Audio that waveform data can be generated from. */
export type AudioWaveformSource = string | Blob | ArrayBuffer | AudioBuffer

export type WaveformDataOptions = {
  /** Number of values to return, one per bar. Default: 100 */
  bars?: number
  /** Cancels fetching and decoding. */
  signal?: AbortSignal
}

type ChannelBuffer = Pick<
  AudioBuffer,
  "length" | "numberOfChannels" | "getChannelData"
>

/**
 * Generates waveform data from pre-recorded audio: one value from 0 to 1 per
 * bar, ready to pass to `Waveform` or `AudioScrubber`.
 *
 * Accepts a URL, a Blob or File, an ArrayBuffer, or an already decoded
 * AudioBuffer. Each bar is the RMS loudness of its slice of the audio across
 * all channels, scaled so the loudest bar is 1.
 */
export async function getWaveformData(
  source: AudioWaveformSource,
  { bars = 100, signal }: WaveformDataOptions = {}
): Promise<number[]> {
  const buffer = await toAudioBuffer(source, signal)
  return measureBars(buffer, bars)
}

function measureBars(buffer: ChannelBuffer, bars: number): number[] {
  const barCount = Math.max(1, Math.floor(bars))
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i)
  )

  const levels = Array.from({ length: barCount }, (_, bar) => {
    const start = Math.floor((bar * buffer.length) / barCount)
    const end = Math.floor(((bar + 1) * buffer.length) / barCount)
    const sampleCount = (end - start) * channels.length
    if (sampleCount === 0) return 0

    let sumOfSquares = 0
    for (const samples of channels) {
      for (let i = start; i < end; i++) {
        sumOfSquares += samples[i] * samples[i]
      }
    }
    return Math.sqrt(sumOfSquares / sampleCount)
  })

  const loudest = Math.max(...levels)
  return levels.map((level) => (loudest > 0 ? level / loudest : 0))
}

async function toAudioBuffer(
  source: AudioWaveformSource,
  signal?: AbortSignal
): Promise<ChannelBuffer> {
  if (isAudioBuffer(source)) return source

  const data = await readAudioData(source, signal)
  signal?.throwIfAborted()

  // An OfflineAudioContext can decode audio before the user has interacted
  // with the page. Its own length and sample rate don't limit what it decodes.
  const context = new OfflineAudioContext(1, 1, 44100)
  const buffer = await context.decodeAudioData(data)
  signal?.throwIfAborted()
  return buffer
}

async function readAudioData(
  source: string | Blob | ArrayBuffer,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  if (typeof source === "string") {
    const response = await fetch(source, { signal })
    if (!response.ok) {
      throw new Error(`Failed to load audio (${response.status}): ${source}`)
    }
    return response.arrayBuffer()
  }

  if (source instanceof Blob) return source.arrayBuffer()

  // decodeAudioData detaches the buffer it's given, so leave the caller's
  // buffer intact.
  return source.slice(0)
}

function isAudioBuffer(source: AudioWaveformSource): source is AudioBuffer {
  return (
    typeof source === "object" &&
    "getChannelData" in source &&
    typeof source.getChannelData === "function"
  )
}

export type UseAudioWaveformOptions = {
  /** Number of values to return, one per bar. Default: 100 */
  bars?: number
}

export type UseAudioWaveformResult = {
  /** One value from 0 to 1 per bar, or an empty array until it's ready. */
  data: number[]
  isLoading: boolean
  error: Error | null
}

/**
 * Loads waveform data for pre-recorded audio. Pass the result's `data` to
 * `Waveform` or `AudioScrubber`.
 *
 * The data is regenerated when `source` or `bars` changes, so keep a Blob or
 * ArrayBuffer source stable between renders, for example with `useMemo`.
 */
export function useAudioWaveform(
  source: AudioWaveformSource | null | undefined,
  { bars = 100 }: UseAudioWaveformOptions = {}
): UseAudioWaveformResult {
  const [loaded, setLoaded] = useState<{
    source: AudioWaveformSource
    bars: number
    data: number[]
    error: Error | null
  } | null>(null)

  useEffect(() => {
    if (!source) return

    const controller = new AbortController()

    getWaveformData(source, { bars, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setLoaded({ source, bars, data, error: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setLoaded({
          source,
          bars,
          data: [],
          error: error instanceof Error ? error : new Error(String(error)),
        })
      })

    return () => controller.abort()
  }, [source, bars])

  if (!source) return { data: [], isLoading: false, error: null }

  // A result is kept with the source and bar count it was made for, so a new
  // source reads as loading straight away rather than showing stale data.
  if (loaded?.source !== source || loaded.bars !== bars) {
    return { data: [], isLoading: true, error: null }
  }

  return { data: loaded.data, isLoading: false, error: loaded.error }
}
