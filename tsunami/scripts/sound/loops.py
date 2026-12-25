"""Makes every file in src/sound/files/ from the recordings listed in docs/CREDITS.md.

python scripts/sound/loops.py <folder with the recordings> [first letters of the names wanted]

Only for making the files anew: it needs ffmpeg and `pip install numpy scipy`, the scene and its checks do not.

The recordings are the "-hq.ogg" previews of freesound.org, named <number>.ogg. After a change of a length, type it into LOOPS in
src/sound/mixer.js too, because the scene reads the loops by it (tests/sound.test.js compares the two).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.signal import butter, sosfiltfilt

RATE = 48000
OUT = Path(__file__).resolve().parents[2] / 'src' / 'sound' / 'files'
# Written before and after each loop, because every decoder of mp3 puts a different silence in front, and any 0.1 s of it still falls inside.
SPARE = 0.1
# Below -1 dBFS by this much, because the coding to mp3 lifts peaks a little.
HIGHEST = 0.78
LOOP_LEVEL = -20

NIAGARA, STORM, SOFT, GULLS, RIVER, FLOOD = 379905, 574542, 549334, 500355, 394097, 801042
QUAKE, EARTH = 353262, 217657
COLLAPSE, PLANKS, HOUSE, SHIP = 675900, 487142, 845932, 257752


def read(folder, number):
    path = Path(folder) / f'{number}.ogg'
    if not path.exists():
        raise SystemExit(f'Recording {number} is not in {folder}: download its preview from the page in docs/CREDITS.md and name it {number}.ogg.')
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def write(path, sound, rate):
    data = sound.astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', '-map_metadata', '-1', '-id3v2_version', '0', '-bitexact', str(path)], input=data, check=True)


def decoded(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def level(x):
    return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)


def band(x, low=None, high=None, order=2):
    if low:
        x = sosfiltfilt(butter(order, low, 'highpass', fs=RATE, output='sos'), x)
    if high:
        x = sosfiltfilt(butter(order, high, 'lowpass', fs=RATE, output='sos'), x)
    return x


def part(x, begin, seconds):
    first = round(begin * RATE)
    if first + seconds * RATE > len(x):
        raise SystemExit(f'A part from {begin} s of {seconds} s is longer than the recording ({len(x) / RATE:.1f} s): take an earlier begin in scripts/sound/loops.py.')
    return x[first:first + round(seconds * RATE)]


def even(x, width, how):
    hop = RATE // 100
    power = (x[:len(x) // hop * hop] ** 2).reshape(-1, hop).mean(axis=1)
    slow = ndimage.gaussian_filter1d(power, width * RATE / hop, mode='nearest')
    size = np.sqrt(np.interp(np.arange(len(x)), (np.arange(len(slow)) + 0.5) * hop, slow))
    return x * (size.mean() / np.maximum(size, size.max() * 0.02)) ** how


# Because one knock would decide how loud the whole loop can be.
def tamed(x, most=4.5):
    top = ndimage.maximum_filter1d(np.abs(x), RATE // 100)
    allowed = most * np.sqrt((x ** 2).mean())
    return x * ndimage.uniform_filter1d(np.minimum(1, allowed / np.maximum(top, 1e-9)), RATE // 100)


def closed(x, seconds, over):
    count, over = round(seconds * RATE), round(over * RATE)
    fade = np.sin(np.linspace(0, np.pi / 2, over))
    out = x[:count].copy()
    out[:over] = out[:over] * fade + x[count:count + over] * fade[::-1]
    return out


def faded(x, begin, end):
    out = x.copy()
    first, last = round(begin * RATE), round(end * RATE)
    out[:first] *= np.linspace(0, 1, first)
    out[-last:] *= np.cos(np.linspace(0, np.pi / 2, last)) ** 2
    return out


def surf(take):
    return closed(tamed(even(band(part(take(SOFT), 80, 20), 45), 3, 0.5)), 18, 2)


def gulls(take):
    # Without its low part, because the surf under the gulls has to fade by itself when the sea leaves.
    return closed(band(part(take(GULLS), 13, 19.5), 1000, None, 4), 18, 1.5)


def sand(take):
    return closed(tamed(band(part(take(RIVER), 40, 9), 1600, 9000)), 8, 1)


def trickle(take):
    return closed(band(part(take(RIVER), 120, 13), 250, 5000), 12, 1)


def roar(take):
    return closed(band(part(take(NIAGARA), 4, 17.5), 45, 5000), 16, 1.5)


def breakers(take):
    return closed(tamed(even(band(part(take(STORM), 72, 17.5), 50), 2, 0.5)), 16, 1.5)


def flood(take):
    # The bridge in this recording booms, and that would be heard as wind on a microphone.
    return closed(tamed(even(band(part(take(FLOOD), 50, 17.5), 150, None, 3), 1.5, 0.8)), 16, 1.5)


def rumble(take):
    seconds, over = 16, 2
    quake = even(band(part(take(QUAKE), 20, seconds + over), 24, 160), 3, 0.7)
    earth = band(part(take(EARTH), 6, seconds + over), 28, 110)
    size = lambda x: x / np.sqrt((x ** 2).mean())
    recorded = closed(size(quake) + 0.8 * size(earth), seconds, over)
    t = np.arange(seconds * RATE) / RATE
    # Whole turns in the loop, so that the tone goes on over the seam.
    tone = sum(g * np.sin(2 * np.pi * round(f * seconds) / seconds * t + p) for f, g, p in [(36.7, 1, 0), (37.05, 0.8, 1), (55, 0.55, 2), (73.4, 0.45, 0.5), (110.2, 0.2, 1.5)])
    return size(recorded) + 0.6 * size(tone)


def wood_long(take):
    return faded(part(take(COLLAPSE), 0, 2.45), 0.004, 0.5)


def wood_short(take):
    return faded(part(take(COLLAPSE), 3.15, 1.75), 0.01, 0.5)


def planks(take):
    return faded(part(take(PLANKS), 0.15, 2.6), 0.01, 0.8)


def house(take):
    return faded(part(take(HOUSE), 0, 6), 0.004, 1.5)


def creak(take):
    return faded(band(part(take(SHIP), 0, 2.7), 60, 7000), 0.01, 0.8)


def slam(take, begin):
    x = band(part(take(STORM), begin, 3.2), 40)
    t = np.arange(len(x)) / RATE - 0.35
    late = np.maximum(t, 0)
    thump = np.where(t > 0, np.sin(2 * np.pi * (36 * late + 3 * (1 - np.exp(-late * 9)))) * np.exp(-late * 3.2) * np.minimum(1, late * 120), 0)
    return faded(x / np.abs(x).max() + 0.55 * thump, 0.25, 1.4)


def loudest(x):
    hop = RATE // 20
    return max(range(0, len(x) - 4 * RATE, hop), key=lambda k: (x[k:k + 4 * hop] ** 2).sum()) / RATE


def slam_big(take):
    return slam(take, loudest(take(STORM)) - 0.35)


def slam_small(take):
    x = take(STORM).copy()
    first = round(loudest(x) * RATE)
    x[max(0, first - 8 * RATE):first + 8 * RATE] = 0
    return slam(take, loudest(x) - 0.35)


LOOPS = {'surf': (surf, 96), 'gulls': (gulls, 80), 'sand': (sand, 80), 'trickle': (trickle, 80), 'roar': (roar, 96), 'breakers': (breakers, 96), 'flood': (flood, 96), 'rumble': (rumble, 56)}
SINGLES = {'wood-long': (wood_long, 96), 'wood-short': (wood_short, 96), 'planks': (planks, 80), 'house': (house, 96), 'creak': (creak, 80), 'slam-big': (slam_big, 96), 'slam-small': (slam_small, 96)}


def keep_loop(name, loop, rate):
    path, spare, count = OUT / f'{name}.mp3', round(SPARE * RATE), len(loop)
    loop = loop * 10 ** ((LOOP_LEVEL - level(loop)) / 20)
    loop *= min(1, HIGHEST / np.abs(loop).max())
    write(path, np.concatenate([loop[-spare:], loop, loop[:spare]]), rate)
    x = decoded(path)
    twice = np.tile(x[spare:spare + count], 2)
    jumps = np.abs(np.diff(twice))
    drift = np.abs(x[spare:spare + 2000] - x[spare + count:spare + count + 2000]).max() / np.abs(x).max()
    print(f'{name:11} loop {count / RATE:5.1f} s {path.stat().st_size / 1000:6.1f} kB  level {level(twice):6.1f}  peak {20 * np.log10(np.abs(x).max()):5.1f} dBFS  '
          f'jump at the seam {jumps[count - 30:count + 30].max() / jumps.max():.2f} of the largest inside, end against beginning {drift:.3f}')


def keep_single(name, sound, rate):
    path = OUT / f'{name}.mp3'
    write(path, sound * HIGHEST / np.abs(sound).max(), rate)
    x = decoded(path)
    print(f'{name:11} once {len(sound) / RATE:5.1f} s {path.stat().st_size / 1000:6.1f} kB  level {level(x):6.1f}  peak {20 * np.log10(np.abs(x).max()):5.1f} dBFS')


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
