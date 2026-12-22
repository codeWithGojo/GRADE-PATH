# Joins still pictures and voice files into one MP4 with the video maker built into Windows (Windows.Media.Editing).
param([string]$Work, [string]$Out)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Media.Editing.MediaComposition, Windows.Media.Editing, ContentType = WindowsRuntime]
[void][Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
[void][Windows.Media.Transcoding.TranscodeFailureReason, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 }
function Wait-Result($operation, [type]$type, [string]$kind = 'IAsyncOperation`1') {
  $method = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq $kind } | Select-Object -First 1
  $types = @($type); if ($kind -like '*`2') { $types += [double] }
  $task = $method.MakeGenericMethod($types).Invoke($null, @($operation)); $task.Wait(); $task.Result
}
function Get-WinFile($path) { Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile]) }
# PowerShell can't call Add on a Windows list itself, so this goes through the list's .NET interface.
function Add-ToList($list, $item, [type]$type) { [void][System.Collections.Generic.ICollection`1].MakeGenericType($type).GetMethod("Add").Invoke($list, @($item)) }
$Work = (Resolve-Path $Work).Path; $plan = Get-Content -Raw (Join-Path $Work "video.json") | ConvertFrom-Json
$film = New-Object Windows.Media.Editing.MediaComposition
foreach ($frame in $plan.frames) {
  Add-ToList $film.Clips (Wait-Result ([Windows.Media.Editing.MediaClip]::CreateFromImageFileAsync((Get-WinFile (Join-Path $Work $frame.file)), [TimeSpan]::FromSeconds($frame.seconds))) ([Windows.Media.Editing.MediaClip])) ([Windows.Media.Editing.MediaClip])
}
foreach ($voice in $plan.voices) {
  $track = Wait-Result ([Windows.Media.Editing.BackgroundAudioTrack]::CreateFromFileAsync((Get-WinFile (Join-Path $Work $voice.file)))) ([Windows.Media.Editing.BackgroundAudioTrack])
  $track.Delay = [TimeSpan]::FromSeconds($voice.start); Add-ToList $film.BackgroundAudioTracks $track ([Windows.Media.Editing.BackgroundAudioTrack])
}
$quality = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD720p)
$quality.Video.Bitrate = 700000; $quality.Video.FrameRate.Numerator = 15; $quality.Video.FrameRate.Denominator = 1; $quality.Audio.Bitrate = 96000
$target = Join-Path $Work "video.mp4"; if (-not (Test-Path $target)) { [void](New-Item -ItemType File $target) }
$result = Wait-Result ($film.RenderToFileAsync((Get-WinFile $target), [Windows.Media.Editing.MediaTrimmingPreference]::Precise, $quality)) ([Windows.Media.Transcoding.TranscodeFailureReason]) 'IAsyncOperationWithProgress`2'
if ("$result" -ne "None") { throw "Windows could not make the video: $result" }
Copy-Item $target $Out -Force
