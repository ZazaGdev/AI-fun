"""Makes every file in src/sound/files/ from the recordings listed in docs/CREDITS.md.

python scripts/sound/loops.py <folder with the recordings> [first letters of the names wanted]

Only for making the files anew: it needs ffmpeg and `pip install numpy scipy`, the page and its checks do not.

The recordings are the "-hq.ogg" previews of freesound.org, named <number>.ogg. After a change of a length, type it into LOOPS in
src/sound/mixer.js too, because the page reads the loops by it (tests/sound.test.js compares the two).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, istft, resample_poly, sosfiltfilt, stft

RATE = 48000
OUT = Path(__file__).resolve().parents[2] / 'src' / 'sound' / 'files'
# Written before and after each loop, because every decoder of mp3 puts a different silence in front, and any 0.1 s of it still falls inside.
SPARE = 0.1
# Below -1 dBFS by this much, because the coding to mp3 lifts peaks a little.
HIGHEST = 0.78
LOOP_LEVEL = -20

RIVER, FALLS, BIRDS, THRUSH, WIND, CRICKETS = 394097, 379905, 288899, 156826, 380379, 522298
GRIZZLY, PIG, HUFF, SNORING = 519599, 158746, 233162, 114609
GRASS, WADING, DIRT, SHOVEL, MOSS = 880335, 342932, 260130, 353907, 853612
ROCK, STONE, DROP, SLAP = 583348, 364700, 420227, 450830
BONES, CELERY, BISCUIT, CRACKERS, SLOPPY, SHAKE = 445987, 574752, 495657, 456376, 382673, 632413


def read(folder, number):
    path = Path(folder) / f'{number}.ogg'
    if not path.exists():
        raise SystemExit(f'Recording {number} is not in {folder}: download its preview from the page in docs/CREDITS.md and name it {number}.ogg.')
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def write(path, sound, rate):
    data = sound.astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0', '-bitexact', str(path)], input=data, check=True)


def decoded(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def db(x):
    return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)


def band(x, low=None, high=None, order=3):
    if low:
        x = sosfiltfilt(butter(order, low, 'highpass', fs=RATE, output='sos'), x)
    if high:
        x = sosfiltfilt(butter(order, high, 'lowpass', fs=RATE, output='sos'), x)
    return x


def part(x, begin, end):
    if end * RATE > len(x):
        raise SystemExit(f'A part up to {end} s is longer than the recording ({len(x) / RATE:.1f} s): take an earlier one in scripts/sound/loops.py.')
    return x[round(begin * RATE):round(end * RATE)].copy()


def slowed(x, pace):
    # Lower and longer together, as a bigger animal is.
    return resample_poly(x, 100, round(pace * 100))


def size(x):
    return x / (np.sqrt((x ** 2).mean()) + 1e-12)


def top(x):
    return x / (np.abs(x).max() + 1e-12)


# What stays under the quieter part of each pitch is taken for the noise of the recorder.
def cleaned(x, over=1.6, floor=0.12):
    _, _, s = stft(x, RATE, nperseg=2048)
    noise = np.percentile(np.abs(s), 30, axis=1, keepdims=True)
    gain = np.clip(1 - over * noise / (np.abs(s) + 1e-12), floor, 1)
    out = istft(s * gain, RATE, nperseg=2048)[1]
    return out[:len(x)]


def faded(x, begin=0.004, end=0.05):
    out = x.copy()
    first, last = min(len(x), round(begin * RATE)), min(len(x), round(end * RATE))
    out[:first] *= np.linspace(0, 1, first)
    out[-last:] *= np.cos(np.linspace(0, np.pi / 2, last)) ** 2
    return out


def closed(x, seconds, over):
    count, over = round(seconds * RATE), round(over * RATE)
    if count + over > len(x):
        raise SystemExit(f'A loop of {seconds} s needs {over / RATE} s more than that to close over: take a longer part in scripts/sound/loops.py.')
    fade = np.sin(np.linspace(0, np.pi / 2, over))
    out = x[:count].copy()
    out[:over] = out[:over] * fade + x[count:count + over] * fade[::-1]
    return out


def mixed(*layers):
    out = np.zeros(max(round(at * RATE) + len(x) for at, x in layers))
    for at, x in layers:
        first = round(at * RATE)
        out[first:first + len(x)] += x
    return out


def thump(tone, seconds, decay):
    t = np.arange(round(seconds * RATE)) / RATE
    return np.sin(2 * np.pi * tone * t * (1 - 0.6 * t)) * np.exp(-t / decay) * np.minimum(1, t / 0.006)


def river(take):
    return closed(band(part(take(RIVER), 40, 58), 120, 9000), 16, 1.5)


def falls(take):
    return closed(band(part(take(FALLS), 4, 21.5), 40, 7000), 16, 1.5)


def birds(take):
    near = cleaned(band(part(take(BIRDS), 14, 42), 1800, 11000), 1.8)
    # Cut below the steady insect tone at 4.8 kHz of this one.
    far = cleaned(band(part(take(THRUSH), 58, 86), 1500, 4200, 6), 2)
    return closed(size(near) + 0.8 * size(far), 24, 2)


def wind(take):
    return closed(band(part(take(WIND), 10, 28), 60, 4000), 16, 1.5)


def crickets(take):
    return closed(band(part(take(CRICKETS), 22, 40), 1500, None), 16, 1.5)


BREATHS = [(55.45, 56.85), (59.05, 60.45), (66.15, 67.5), (73.7, 75.1)]
EVERY = 3.7


def breath(take):
    pig = take(PIG)
    loop = np.zeros(round(EVERY * len(BREATHS) * RATE))
    for i, (a, b) in enumerate(BREATHS):
        one = faded(size(band(slowed(part(pig, a, b), 0.8), 90, 2200)), 0.25, 0.6)
        at = round((0.5 + i * EVERY) * RATE)
        loop[at:at + len(one)] += one
    return loop


def step(begin, end):
    def made(take):
        x = faded(band(slowed(part(take(GRASS), begin, end), 0.68), 50, 1800), 0.006, 0.12)
        return mixed((0, top(x)), (0.012, 0.5 * thump(72, 0.22, 0.05)))
    return made


def wet_step(begin, end):
    def made(take):
        x = faded(band(slowed(part(take(WADING), begin, end), 0.82), 80, 4500), 0.008, 0.2)
        return mixed((0, top(x)), (0.01, 0.35 * thump(68, 0.2, 0.05)))
    return made


def claws(take):
    a = faded(size(band(slowed(part(take(DIRT), 9.9, 10.75), 0.9), 150, 6000)), 0.08, 0.2)
    b = faded(size(band(part(take(SHOVEL), 0.55, 1.4), 200, 5000)), 0.05, 0.2)
    return mixed((0, a), (0.05, 0.6 * b))


def yawn(take):
    voice = band(slowed(part(take(GRIZZLY), 29.6, 30.9), 0.72), 60, 2400)
    air = band(slowed(part(take(PIG), 6.6, 7.55), 0.62), 200, 3000)
    t = np.linspace(0, 1, len(voice))
    # Swelling and dying away, as a yawn does and a growl does not.
    voice = size(voice) * np.sin(np.pi * t ** 0.7) ** 1.5
    return faded(mixed((0.15, voice), (0, 0.8 * faded(size(air), 0.4, 0.5)), (1.25, 0.45 * faded(size(air), 0.2, 0.7))), 0.05, 0.3)


def growl(take):
    return faded(band(slowed(part(take(GRIZZLY), 9.7, 11.05), 0.86), 60, 3000), 0.18, 0.5)


def grumble(take):
    x = faded(band(slowed(part(take(GRIZZLY), 26.3, 27.9), 0.78), 45, 900), 0.25, 0.6)
    t = np.arange(len(x)) / RATE
    # The flutter of a purr, which bears make when they are content.
    return x * (1 - 0.45 * (0.5 + 0.5 * np.sin(2 * np.pi * 17 * t)))


def huff(take):
    return faded(band(slowed(part(take(HUFF), 0.2, 0.55), 0.68), 70, 3000), 0.01, 0.12)


def snore(begin, end):
    def made(take):
        return faded(band(slowed(part(take(SNORING), begin, end), 0.76), 45, 1600), 0.12, 0.35)
    return made


def leap(number, begin, end, pace):
    def made(take):
        return faded(band(slowed(part(take(number), begin, end), pace), 250, 9000), 0.004, 0.25)
    return made


def plop(number, begin, end, pace):
    def made(take):
        x = faded(band(slowed(part(take(number), begin, end), pace), 90, 7000), 0.003, 0.35)
        return mixed((0, top(x)), (0, 0.3 * thump(95, 0.2, 0.05)))
    return made


def beat(begin, end):
    def made(take):
        return faded(band(slowed(part(take(SLAP), begin, end), 0.85), 100, 8000), 0.003, 0.08)
    return made


def bite(number, begin, end, pace, wet):
    def made(take):
        crunch = faded(top(band(slowed(part(take(number), begin, end), pace), 90, 4000)), 0.003, 0.08)
        flesh = faded(top(band(slowed(part(take(SLAP), *wet), 0.65), 80, 3500)), 0.003, 0.1)
        return mixed((0, crunch), (0.008, 0.9 * flesh), (0, 0.6 * thump(105, 0.2, 0.04)))
    return made


def snap(begin, end, pace):
    def made(take):
        clack = faded(top(band(slowed(part(take(CELERY), begin, end), pace), 500, 7000)), 0.001, 0.06)
        return mixed((0, clack), (0, 0.8 * thump(190, 0.1, 0.018)))
    return made


def chew(number, begin, end, pace):
    def made(take):
        return faded(band(cleaned(slowed(part(take(number), begin, end), pace), 1.2), 80, 3800), 0.02, 0.1)
    return made


def gulp(take):
    wet = faded(top(band(slowed(part(take(SLOPPY), 4.3, 4.65), 0.6), 80, 1500)), 0.02, 0.15)
    t = np.arange(round(0.22 * RATE)) / RATE
    swallow = np.sin(2 * np.pi * (230 * t - 380 * t * t)) * np.sin(np.pi * t / 0.22) ** 2
    return mixed((0, wet), (0.12, 0.7 * swallow))


def shake(take):
    return faded(band(part(take(SHAKE), 4.65, 5.75), 300, 9000), 0.04, 0.25)


def pat(begin, end):
    def made(take):
        x = faded(band(part(take(MOSS), begin, end), 80, 3000), 0.01, 0.25)
        return mixed((0, 0.8 * top(x)), (0.02, thump(62, 0.24, 0.06)))
    return made


LOOPS = {
    'river': (river, 80), 'falls': (falls, 80), 'birds': (birds, 80), 'wind': (wind, 48), 'crickets': (crickets, 64), 'breath': (breath, 56),
}
SINGLES = {
    'step-1': (step(1.23, 1.5), 64), 'step-2': (step(3.28, 3.56), 64), 'step-3': (step(4.23, 4.5), 64),
    'step-4': (step(5.17, 5.45), 64), 'step-5': (step(16.73, 17.0), 64),
    'wet-1': (wet_step(0.05, 0.9), 64), 'wet-2': (wet_step(1.1, 1.95), 64), 'wet-3': (wet_step(18.85, 19.35), 64), 'wet-4': (wet_step(21.5, 22.05), 64),
    'claws': (claws, 64), 'yawn': (yawn, 64), 'growl': (growl, 64), 'grumble': (grumble, 64), 'huff': (huff, 56),
    'snore-1': (snore(6.05, 7.75), 56), 'snore-2': (snore(24.1, 25.45), 56), 'snore-3': (snore(20.2, 21.45), 56),
    'leap-1': (leap(STONE, 0.0, 0.62, 1.0), 64), 'leap-2': (leap(DROP, 0.55, 1.15, 0.9), 64), 'leap-3': (leap(ROCK, 0.0, 0.55, 1.1), 64),
    'plop-1': (plop(ROCK, 0.0, 1.4, 1.0), 64), 'plop-2': (plop(DROP, 0.05, 0.9, 0.78), 64), 'plop-3': (plop(STONE, 0.0, 0.8, 0.7), 64),
    'beat-1': (beat(1.1, 1.45), 64), 'beat-2': (beat(3.28, 3.68), 64), 'beat-3': (beat(4.98, 5.35), 64),
    'bite-1': (bite(BONES, 0.23, 0.45, 0.7, (0.0, 0.2)), 64), 'bite-2': (bite(CELERY, 4.64, 4.85, 0.65, (3.9, 4.1)), 64),
    'bite-3': (bite(CELERY, 0.35, 0.58, 0.6, (1.12, 1.34)), 64),
    'snap-1': (snap(4.65, 4.74, 0.8), 64), 'snap-2': (snap(7.06, 7.15, 0.72), 64),
    'chew-1': (chew(BISCUIT, 1.95, 2.45, 0.74), 56), 'chew-2': (chew(BISCUIT, 37.6, 38.15, 0.72), 56), 'chew-3': (chew(CRACKERS, 8.55, 9.05, 0.7), 56),
    'gulp': (gulp, 56), 'shake': (shake, 64), 'pat-1': (pat(13.15, 13.75), 56), 'pat-2': (pat(15.1, 15.75), 56),
}


def keep_loop(name, loop, rate):
    path, spare, count = OUT / f'{name}.mp3', round(SPARE * RATE), len(loop)
    loop = loop * 10 ** ((LOOP_LEVEL - db(loop)) / 20)
    # Peaks are bent and not scaled down with everything else, or the sparse birds would have to be far too quiet.
    loop = 0.7 * np.tanh(loop / 0.7)
    write(path, np.concatenate([loop[-spare:], loop, loop[:spare]]), rate)
    x = decoded(path)
    twice = np.tile(x[spare:spare + count], 2)
    jumps = np.abs(np.diff(twice))
    print(f'{name:9} loop {count / RATE:5.1f} s {path.stat().st_size / 1000:6.1f} kB  level {db(twice):6.1f}  peak {20 * np.log10(np.abs(x).max()):5.1f} dBFS  '
          f'jump at the seam {jumps[count - 30:count + 30].max() / jumps.max():.2f} of the largest inside')


def keep_single(name, sound, rate):
    path = OUT / f'{name}.mp3'
    sound = faded(top(sound), 0.001, 0.015) * HIGHEST
    write(path, sound, rate)
    x = decoded(path)
    quiet = max(np.abs(x[:96]).max(), np.abs(x[-480:]).max())
    print(f'{name:9} once {len(sound) / RATE:5.2f} s {path.stat().st_size / 1000:6.1f} kB  level {db(x):6.1f}  peak {20 * np.log10(np.abs(x).max()):5.1f} dBFS  ends {quiet:.3f}')


def main(folder, wanted=''):
    OUT.mkdir(parents=True, exist_ok=True)
    known = {}

    def take(number):
        if number not in known:
            known[number] = read(folder, number)
        return known[number]

    for table, keep in ((LOOPS, keep_loop), (SINGLES, keep_single)):
        for name, (make, rate) in table.items():
            if name.startswith(wanted):
                keep(name, make(take), rate)
    print(f'All files: {sum(f.stat().st_size for f in OUT.glob("*.mp3")) / 1e6:.3f} MB')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1], *sys.argv[2:3])
