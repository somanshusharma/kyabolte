# Reads every voice-poll script aloud with the voices built into Windows and
# saves one WAV per poll plus the exact caption timings (voice-captions.json).
# Run from the repo root:  powershell -File supabase/demo/make-voice.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $here '..\..\client\public\demo-media\voice'
New-Item -ItemType Directory -Force $out | Out-Null
$out = (Resolve-Path $out).Path

$scriptsFile = Join-Path $here 'voice-scripts.json'
$clips = [System.IO.File]::ReadAllText($scriptsFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json

$rate = 16000
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo($rate, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$voices = @('Microsoft Hazel Desktop', 'Microsoft David Desktop', 'Microsoft Zira Desktop')
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$gap = New-Object byte[] ([int]($rate * 0.25) * 2)
$captions = @{}

for ($i = 0; $i -lt $clips.Count; $i++) {
  $clip = $clips[$i]
  $synth.SelectVoice($voices[$i % $voices.Count])
  $pcm = New-Object System.IO.MemoryStream
  $caps = @()
  foreach ($line in $clip.lines) {
    $part = New-Object System.IO.MemoryStream
    $synth.SetOutputToAudioStream($part, $format)
    $synth.Speak($line)
    $synth.SetOutputToNull()
    $start = $pcm.Length / ($rate * 2)
    $bytes = $part.ToArray()
    $pcm.Write($bytes, 0, $bytes.Length)
    $caps += [pscustomobject]@{ start = [math]::Round($start, 2); end = [math]::Round($pcm.Length / ($rate * 2), 2); text = $line }
    $pcm.Write($gap, 0, $gap.Length)
  }
  $data = $pcm.ToArray()
  $file = [System.IO.File]::Create((Join-Path $out "$($clip.file).wav"))
  $w = New-Object System.IO.BinaryWriter($file)
  $w.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF')); $w.Write([int](36 + $data.Length))
  $w.Write([System.Text.Encoding]::ASCII.GetBytes('WAVEfmt ')); $w.Write([int]16)
  $w.Write([int16]1); $w.Write([int16]1); $w.Write([int]$rate); $w.Write([int]($rate * 2)); $w.Write([int16]2); $w.Write([int16]16)
  $w.Write([System.Text.Encoding]::ASCII.GetBytes('data')); $w.Write([int]$data.Length); $w.Write($data)
  $w.Close()
  $captions[$clip.file] = $caps
}
$synth.Dispose()
$json = $captions | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $here 'voice-captions.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
"$($clips.Count) clips written to $out"
