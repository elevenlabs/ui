"use client"

import { useEffect, useRef, useState } from "react"
import { PauseIcon, PlayIcon } from "lucide-react"

import { useAudioWaveform } from "@/registry/elevenlabs-ui/hooks/use-audio-waveform"
import { Button } from "@/registry/elevenlabs-ui/ui/button"
import { Skeleton } from "@/registry/elevenlabs-ui/ui/skeleton"
import { AudioScrubber } from "@/registry/elevenlabs-ui/ui/waveform"

const audioSrc = "/sounds/transcript-viewer/transcript-viewer-audio.mp3"

export default function AudioScrubberDemo() {
  const audioRef = useRef<HTMLAudioElement>(null)
  const { data, isLoading, error } = useAudioWaveform(audioSrc, { bars: 120 })
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  // The audio can load its metadata before React attaches event handlers, so
  // read the duration from the element directly as well as listening for it.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    // Live streams and some WebM files report an infinite or unknown duration.
    const syncDuration = () =>
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
    audio.addEventListener("durationchange", syncDuration)
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      syncDuration()
    }

    return () => audio.removeEventListener("durationchange", syncDuration)
  }, [])

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      void audio.play()
    } else {
      audio.pause()
    }
  }

  const seek = (time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time
    }
    setCurrentTime(time)
  }

  return (
    <div className="bg-card flex w-full items-center gap-4 rounded-lg border p-6">
      <audio
        ref={audioRef}
        src={audioSrc}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
      />
      <Button
        variant="outline"
        size="icon"
        onClick={togglePlay}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </Button>
      {error ? (
        <p className="text-muted-foreground flex-1 text-sm">
          Couldn&apos;t load the waveform.
        </p>
      ) : isLoading ? (
        <Skeleton className="h-32 flex-1" />
      ) : (
        <AudioScrubber
          className="flex-1"
          data={data}
          currentTime={currentTime}
          duration={duration}
          onSeek={seek}
          barWidth={3}
          barGap={1}
        />
      )}
    </div>
  )
}
