param([Parameter(Mandatory=$true)][string]$JobFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$job = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $synth.SelectVoice($job.voice)
    $synth.Rate = [int]$job.rate
    foreach ($clip in $job.clips) {
        $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
        $synth.SetOutputToWaveFile($clip.output, $format)
        $synth.Speak([string]$clip.text)
        $synth.SetOutputToNull()
    }
    Write-Output 'Local narration ready'
} finally {
    $synth.Dispose()
}
