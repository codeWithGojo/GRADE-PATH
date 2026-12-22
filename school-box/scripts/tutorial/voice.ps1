# Narration for the exam-keys video: one WAV per scene, spoken by a voice that comes with Windows (free, offline).
param([string]$Out, [string]$Voice = "Microsoft Zira Desktop")
Add-Type -AssemblyName System.Speech
$scenes = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot "scenes.json") | ConvertFrom-Json
foreach ($scene in $scenes) {
  $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $speaker.SelectVoice($Voice)
  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $speaker.SetOutputToWaveFile((Join-Path $Out ($scene.id + ".wav")), $format)
  $text = [System.Security.SecurityElement]::Escape($scene.say) -replace '\[([A-Z])\]', '<say-as interpret-as="characters">$1</say-as>'
  $speaker.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><prosody rate="-6%">' + $text + '</prosody></speak>')
  $speaker.Dispose()
}
