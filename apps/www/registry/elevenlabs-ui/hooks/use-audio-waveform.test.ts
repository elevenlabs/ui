import { afterEach, describe, expect, it, vi } from "vitest"

import { getWaveformData } from "./use-audio-waveform"

/** A stand-in for a decoded AudioBuffer, one array of samples per channel. */
function fakeAudioBuffer(...channels: number[][]) {
  const data = channels.map((samples) => Float32Array.from(samples))
  return {
    length: data[0]?.length ?? 0,
    numberOfChannels: data.length,
    getChannelData: (channel: number) => data[channel],
  } as unknown as AudioBuffer
}

function stubDecoder(decoded: AudioBuffer) {
  const decodeAudioData = vi.fn<(data: ArrayBuffer) => Promise<AudioBuffer>>(
    async () => decoded
  )
  vi.stubGlobal(
    "OfflineAudioContext",
    vi.fn(() => ({ decodeAudioData }))
  )
  return decodeAudioData
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("getWaveformData", () => {
  it("returns one value per bar, scaled so the loudest bar is 1", async () => {
    const buffer = fakeAudioBuffer([0.5, -0.5, 0.25, -0.25])

    expect(await getWaveformData(buffer, { bars: 2 })).toEqual([1, 0.5])
  })

  it("measures RMS loudness rather than the peak sample", async () => {
    // Both bars peak at 1, but the first is mostly silent.
    const buffer = fakeAudioBuffer([1, 0, 0, 0, 1, 1, 1, 1])

    const [quiet, loud] = await getWaveformData(buffer, { bars: 2 })

    expect(loud).toBe(1)
    expect(quiet).toBeCloseTo(0.5)
  })

  it("includes every channel", async () => {
    const leftOnly = fakeAudioBuffer([0.5, 0.5, 0, 0], [0, 0, 0, 0])
    const rightOnly = fakeAudioBuffer([0, 0, 0, 0], [0, 0, 0.5, 0.5])

    expect(await getWaveformData(leftOnly, { bars: 2 })).toEqual([1, 0])
    expect(await getWaveformData(rightOnly, { bars: 2 })).toEqual([0, 1])
  })

  it("covers every sample when the length doesn't divide evenly", async () => {
    // The last sample is the only loud one, so it must land in the last bar.
    const buffer = fakeAudioBuffer([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 1])

    const data = await getWaveformData(buffer, { bars: 3 })

    expect(data).toHaveLength(3)
    expect(data[2]).toBe(1)
  })

  it("returns zeros for silence and for very short audio", async () => {
    expect(
      await getWaveformData(fakeAudioBuffer([0, 0, 0, 0]), { bars: 2 })
    ).toEqual([0, 0])
    expect(await getWaveformData(fakeAudioBuffer([]), { bars: 3 })).toEqual([
      0, 0, 0,
    ])
    expect(
      await getWaveformData(fakeAudioBuffer([0.5]), { bars: 4 })
    ).toHaveLength(4)
  })

  it("defaults to 100 bars", async () => {
    const buffer = fakeAudioBuffer(Array.from({ length: 1000 }, () => 0.5))

    expect(await getWaveformData(buffer)).toHaveLength(100)
  })

  it("fetches and decodes audio from a URL", async () => {
    const encoded = new ArrayBuffer(8)
    const fetch = vi.fn(async () => new Response(encoded))
    vi.stubGlobal("fetch", fetch)
    const decodeAudioData = stubDecoder(fakeAudioBuffer([0.5, 0.25]))

    const data = await getWaveformData("/audio/track.mp3", { bars: 2 })

    expect(fetch).toHaveBeenCalledWith("/audio/track.mp3", {
      signal: undefined,
    })
    expect(decodeAudioData).toHaveBeenCalledOnce()
    expect(data).toEqual([1, 0.5])
  })

  it("rejects when the audio can't be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    await expect(getWaveformData("/missing.mp3")).rejects.toThrow(
      "Failed to load audio (404)"
    )
  })

  it("decodes a Blob", async () => {
    const decodeAudioData = stubDecoder(fakeAudioBuffer([0.5, 0.5]))

    const data = await getWaveformData(new Blob([new Uint8Array(4)]), {
      bars: 1,
    })

    expect(decodeAudioData).toHaveBeenCalledOnce()
    expect(data).toEqual([1])
  })

  it("decodes a copy of an ArrayBuffer, leaving the caller's intact", async () => {
    const decodeAudioData = stubDecoder(fakeAudioBuffer([0.5]))
    const original = new ArrayBuffer(4)

    await getWaveformData(original, { bars: 1 })

    expect(decodeAudioData.mock.calls[0][0]).not.toBe(original)
    expect(decodeAudioData.mock.calls[0][0].byteLength).toBe(4)
  })

  it("stops when aborted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new ArrayBuffer(4)))
    )
    const decodeAudioData = stubDecoder(fakeAudioBuffer([0.5]))
    const controller = new AbortController()
    controller.abort()

    await expect(
      getWaveformData("/audio/track.mp3", { signal: controller.signal })
    ).rejects.toThrow()
    expect(decodeAudioData).not.toHaveBeenCalled()
  })
})
