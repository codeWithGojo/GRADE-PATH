# Narration for the exam-keys video: one WAV per scene, spoken offline by Piper. No API key, nothing paid.
#
# Voice: "cori" (high), British English, one female speaker. File: en_GB-cori-high.onnx (with its .onnx.json).
# Licence: its model card says it was trained from scratch by Bryce Beattie on LibriVox recordings, licence "public domain".
#   (Other Piper voices are tuned from "lessac", whose recordings are not free for commercial use: check before changing.)
# Get it: https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_GB-cori-high.tar.bz2
# Piper itself (pip install piper-tts, GPL-3.0) is only used to make the sound; none of it ships in School Box.
#
# Usage: python voice.py voice.onnx jobs.json out-folder
#   jobs.json: [{"id": "title", "sentences": ["Press [N]."]}]. Prints, for each scene, when each sentence starts (seconds).
import json, re, sys, wave
from pathlib import Path
from piper_tts import PiperVoice, SynthesisConfig

LETTERS = {"A": "ˈeɪ", "B": "bˈiː", "C": "sˈiː", "D": "dˈiː", "N": "ˈɛn", "P": "pˈiː", "S": "ˈɛs"}  # letter names, so A is never "uh". Keep a letter inside a phrase: alone, "[N]." comes out as a long hum
PAUSE = .4  # seconds of quiet between sentences
voice = PiperVoice.load(sys.argv[1])
config = SynthesisConfig(length_scale=1.16, noise_scale=0, noise_w_scale=0)  # a little slow; no randomness, so every build sounds the same
starts = {}
for job in json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")):
    rate, sound, starts[job["id"]] = voice.config.sample_rate, b"", []
    for sentence in job["sentences"]:
        if sound:
            sound += bytes(2 * int(rate * PAUSE))
        starts[job["id"]].append(len(sound) / 2 / rate)
        text = re.sub(r"\[([A-Z])\]", lambda m: "[[ " + LETTERS[m[1]] + " ]]", sentence)
        sound += b"".join(chunk.audio_int16_bytes for chunk in voice.synthesize(text, config))
    with wave.open(str(Path(sys.argv[3]) / (job["id"] + ".wav")), "wb") as out:
        out.setnchannels(1); out.setsampwidth(2); out.setframerate(rate); out.writeframes(sound)
print(json.dumps(starts))
