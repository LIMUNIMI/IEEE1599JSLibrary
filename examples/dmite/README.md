# DmITE listening example

This is a new, framework-free example built with the IEEE 1599 library,
modeled on the [DmITE reference player](../../docs/dmite-comparison.md).
The reference application was not modified. No recordings, score images,
configuration XML or third-party UI libraries are distributed here.

## Load your private assets

Open the [example](index.html) on the documentation site or serve the
repository [locally over HTTP](../../docs/getting-started.md#run-the-examples).
Choose the single `assets` folder in the page picker. It reads files in the
browser without uploading them. If the browser does not support a directory
picker, put the same folder at `examples/dmite/assets/`, serve the checkout
on localhost, and use **Served assets**. Do not do this on a public server.

```text
assets/
  variationsserieuses.xml
  params.xml
  score_files/
    <score images named in the IEEE 1599 XML>
  audio_files/
    <instrument name>/
      <track_prefix>_<track_suffix>.wav
      <track_prefix><video_suffix>
```

Keep case and paths exactly as in both XML files. The example offers the
instrument/angle pairs that match an indexed WAV in the IEEE 1599 document.
All angles for the audible instrument are fully decoded before its playback
starts. They run together on one Web Audio clock, with gain zero for every
angle except the selected one. Angle changes only switch gain: no fetch,
decode, source restart or video seek is needed. This assumes the instrument's
angle recordings share a time origin, as in the original DmITE assets.
The audio group lasts until its longest angle recording ends.
An instrument's
`video_suffix` in `params.xml` is matched to its indexed video track in the
IEEE 1599 XML; each listening panel displays that instrument's video when
available. Videos are anchored to a shared Spine event when playback starts,
when a different audible instrument is activated, and on explicit score or
seek-bar navigation. Between these operations each panel advances from that
fixed anchor: different performance lengths may drift without repeated
score-event corrections. A slow video decoder never pauses audio; overdue
frames are skipped during catch-up rather than repeatedly seeking.
Changing a non-audible panel initializes only that panel's video.

Only the audible instrument's angles are preloaded, not the entire collection.
Switching to a different instrument requires preloading its angles; the previous
instrument continues playing during decoding, then the new group is aligned
by score event. The previous buffers are released on replacement or navigation.
Initial playback and explicit resynchronization wait for available video
panels to be primed. Missing angle files are reported explicitly; available
angles can still play.
The reference score XML is read in lenient mode
because of known DTD findings; malformed XML and invalid projection data
still fail. Use the [document inspector](../inspector/index.html) for details.

## Layout

The page approximates the original player's look: a red header, the score
band, three listening panels side by side and a grey transport bar. It uses
the system's Open Sans when installed and downloads no fonts. Each panel's
video keeps its aspect ratio while filling the panel, and the panels resize
with the window. Narrow portrait screens stack the panels and scroll.

The angle is chosen with a native rotary knob overlaid on the video in place
of the original jqWidgets knob. Drag or click the translucent red pointer
around the ring; it snaps to the recorded angles. The knob is also a slider,
so arrow keys change the angle when it has focus. When no video is shown, the
ring and its Front/Right/Back/Left labels are drawn as a compass. The **?**
button shows help.

## Listen

Choose instruments and angles independently on the three panels. The speaker
radio button selects which panel is audible. Switching between angles of the
same instrument keeps its running clock; switching instruments preserves the
current score event using the target recording's timeline. The score follows playback
across pages. Click a mapped rectangle or use **Event → Go to event** with a
keyboard. **Rewind** pauses and returns to the start. The ‹ and › buttons
change speed in five percent steps between 50% and 100%, which also changes
pitch; the metronome button resets it.

The **Melody / One note** switch selects One Note mode, which plays to the
next distinct mapped timestamp (or the recording end). It uses the Web Audio
clock and stops on the next display update; it is not a sample-accurate
editing tool and pauses when the page is hidden.

## Video limits

The example reads MP4 and QuickTime containers through the optional
Mediabunny module and decodes with browser-native WebCodecs into canvases.
The pinned module bundle is loaded from jsDelivr, so video needs an internet
connection; the private media files are still read locally and are never
uploaded. No `<video>` element, transcoding, remuxing, encoding or derivative
generation is used. Audio remains available if a video's container or codec
is unsupported; the affected panel reports the reason and shows the knob as a compass.

AVI is not a supported container. H.264 and other codecs work only where that
browser exposes a compatible WebCodecs decoder. Desktop and mobile support
varies by browser, operating system, hardware and codec profile; use the status
shown in each panel as the capability result for the current file and device.
