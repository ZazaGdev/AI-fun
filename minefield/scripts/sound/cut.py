"""Makes every file in src/assets/sound/ from the recordings listed in docs/CREDITS.md.

python -I scripts/sound/cut.py <folder with the recordings> [names of the sounds wanted, none for all]

Only for making the files anew: it needs ffmpeg and `pip install numpy scipy`, the game and its checks do not.
The recordings are the "-hq.ogg" previews of freesound.org, named <number>.ogg, in the folder or in one of their own inside it.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt

RATE = 48000
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src' / 'assets' / 'sound'
# Written before and after each loop, because every decoder of mp3 puts a different silence in front, and any 0.1 s of it still falls inside.
SPARE = 0.1
# Below -2 dBFS, because the coding to mp3 lifts peaks a little.
HIGHEST = 0.75
LOOP_LEVEL = -24

BIRDS, INSECTS, WIND, FLUTTER = 269559, 571208, 81793, 870601
TEAR, RIP, DROPS, SLIDE, STICK, SCRAPE, CLOTH, LATCH, BELL, FLAP = 364697, 400640, 392008, 426174, 319216, 696531, 391945, 397602, 331676, 50736


def read(folder, number):
    path = Path(folder) / f'{number}.ogg'
    if not path.exists():
        path = Path(folder) / str(number) / f'{number}.ogg'
    if not path.exists():
        raise SystemExit(f'Recording {number} is not in {folder}: download its preview from the page in docs/CREDITS.md and name it {number}.ogg.')
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def write(path, sound, rate):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', '-map_metadata', '-1', '-id3v2_version', '0', '-bitexact', str(path)], input=sound.astype(np.float32).tobytes(), check=True)


def decoded(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def db(v):
    return 20 * np.log10(v + 1e-9)


def band(x, low=None, high=None, order=2):
    if low:
        x = sosfiltfilt(butter(order, low, 'highpass', fs=RATE, output='sos'), x)
    if high:
        x = sosfiltfilt(butter(order, high, 'lowpass', fs=RATE, output='sos'), x)
    return x


def part(x, begin, seconds):
    first = round(begin * RATE)
    if first + round(seconds * RATE) > len(x):
        raise SystemExit(f'A part from {begin} s of {seconds} s is longer than the recording ({len(x) / RATE:.1f} s): take an earlier begin in scripts/sound/cut.py.')
    return x[first:first + round(seconds * RATE)].copy()


# Because one loud call would decide how loud the whole loop can be.
def tamed(x, most):
    limit = most * np.sqrt((x ** 2).mean())
    return limit * np.tanh(x / limit)


def closed(x, seconds, over):
    count, over = round(seconds * RATE), round(over * RATE)
    fade = np.sin(np.linspace(0, np.pi / 2, over))
    out = x[:count].copy()
    out[:over] = out[:over] * fade + x[count:count + over] * fade[::-1]
    return out


def faded(x, begin=0.004, end=0.06):
    out = x.copy()
    first, last = max(1, round(begin * RATE)), round(end * RATE)
    out[:first] *= np.linspace(0, 1, first)
    out[-last:] *= np.cos(np.linspace(0, np.pi / 2, last)) ** 2
    return out


def peaked(x):
    return x / np.abs(x).max()


# The first sample above this share of the part's peak, so that a sound starts when it is asked to and not after a gap.
def trimmed(x, seconds, share=0.12):
    start = max(0, int(np.argmax(np.abs(x) > share * np.abs(x).max())) - round(0.004 * RATE))
    return x[start:start + round(seconds * RATE)]


def tin(seed, seconds=0.45):
    t = np.arange(round(seconds * RATE)) / RATE
    random = np.random.default_rng(seed)
    out = np.zeros_like(t)
    for freq, gain, decay in [(1720, 1, 0.11), (2390, 0.55, 0.075), (3870, 0.45, 0.05), (5210, 0.2, 0.035)]:
        f = freq * random.uniform(0.93, 1.07)
        out += gain * np.sin(2 * np.pi * f * t + random.uniform(0, 6)) * np.exp(-t / decay)
    # A plate rattles on its stake for a moment, so the ring beats.
    return out * (1 + 0.5 * np.sin(2 * np.pi * 34 * t) * np.exp(-t / 0.08)) * np.minimum(1, t / 0.0015)


def plate(take, onset, seed):
    thunk = trimmed(band(part(take(STICK), onset - 0.05, 0.55), 50, 2600), 0.45)
    ring = tin(seed)
    mixed = peaked(thunk) + 0.42 * peaked(ring[:len(thunk)])
    return faded(mixed, 0.001, 0.12)


def thud(take, onset):
    return faded(trimmed(band(part(take(DROPS), onset - 0.08, 0.7), 35, 5200), 0.5), 0.002, 0.18)


def tear(take, number, begin, seconds):
    return faded(band(part(take(number), begin, seconds), 180, 11000), 0.008, 0.1)


LOOPS = {
    'birds': (lambda take: closed(tamed(band(part(take(BIRDS), 98, 26), 1400, 9000, 3), 6), 24, 2), 56),
    'insects': (lambda take: closed(band(part(take(INSECTS), 30, 23), 1800, 11000), 21, 2), 56),
    'wind': (lambda take: closed(band(part(take(WIND), 24, 28), 260, 9000), 26, 2), 48),
    'flutter': (lambda take: closed(tamed(band(part(take(FLUTTER), 1.5, 4.8), 220, 8000), 4), 4.2, 0.5), 48),
}
SINGLES = {
    'tear1': (lambda take: tear(take, TEAR, 1.12, 0.45), 80),
    'tear2': (lambda take: tear(take, TEAR, 2.36, 0.45), 80),
    'tear3': (lambda take: tear(take, RIP, 14.48, 0.55), 80),
    'thud1': (lambda take: thud(take, 1.24), 72),
    'thud2': (lambda take: thud(take, 12.84), 72),
    'thud3': (lambda take: thud(take, 17.72), 72),
    'crumbs': (lambda take: faded(band(part(take(SLIDE), 7.95, 1.5), 350, 9000), 0.05, 0.5), 64),
    'plate1': (lambda take: plate(take, 1.27, 11), 80),
    'plate2': (lambda take: plate(take, 2.51, 12), 80),
    'plate3': (lambda take: plate(take, 3.78, 13), 80),
    'flag-in': (lambda take: faded(trimmed(band(part(take(STICK), 5.0, 0.7), 60, 6000), 0.45), 0.002, 0.14), 72),
    'flag-out': (lambda take: faded(trimmed(band(part(take(SCRAPE), 1.2, 0.8), 150, 7000), 0.4, 0.25), 0.02, 0.15), 72),
    'cloth': (lambda take: faded(band(part(take(CLOTH), 0.1, 0.6), 200, 8000), 0.01, 0.2), 64),
    'drum1': (lambda take: faded(trimmed(band(part(take(LATCH), 0.45, 0.3), 500, 7000), 0.09), 0.001, 0.035), 80),
    'drum2': (lambda take: faded(trimmed(band(part(take(LATCH), 4.83, 0.3), 500, 7000), 0.09), 0.001, 0.035), 80),
    'drum3': (lambda take: faded(trimmed(band(part(take(LATCH), 9.34, 0.3), 500, 7000), 0.09), 0.001, 0.035), 80),
    'bell': (lambda take: faded(part(take(BELL), 0.06, 3.0), 0.002, 1.6), 80),
    'clack': (lambda take: faded(band(part(take(FLAP), 0.0, 0.22), 90, 6000), 0.001, 0.07), 80),
}


def noise(random, t, low, high):
    return peaked(band(random.standard_normal(len(t)), low, high))


def decay(t, tau, attack):
    return np.exp(-t / tau) * np.minimum(1, t / attack)


# Made here because no recording of a blast is both dry and free of war: filtered noise for the crack and the air, a falling
# sine for the push under it, and recorded earth for what the charge lifts.
def blast(take, seed, crack, body, push, onset, spray):
    t = np.arange(round(0.9 * RATE)) / RATE
    random = np.random.default_rng(seed)
    low, high, tau, loud, again = crack
    sharp = noise(random, t, low, high) * decay(t, tau, 0.0004)
    second = round(again * RATE)
    sharp[second:] += 0.6 * noise(random, t, low, high)[second:] * decay(t[:-second], tau * 0.7, 0.0004)
    low, high, tau_body, loud_body = body
    # Earth is lumps and not a hiss, so the noise of the body rises and falls a few hundred times a second.
    lumps = np.abs(noise(random, t, 20, 220))
    mass = noise(random, t, low, high) * (0.45 + lumps) * decay(t, tau_body, 0.003)
    start, end, loud_push = push
    freq = end + (start - end) * np.exp(-t / 0.07)
    # Gone by 0.35 s, because a push that stands on is the long rolling tail of a film.
    gone = np.where(t < 0.2, 1, np.cos(np.clip((t - 0.2) / 0.15, 0, 1) * np.pi / 2) ** 2)
    under = np.sin(2 * np.pi * np.cumsum(freq) / RATE) * decay(t, 0.11, 0.004) * gone
    out = loud * peaked(sharp) + loud_body * peaked(mass) + loud_push * under
    thump = peaked(trimmed(band(part(take(DROPS), onset - 0.08, 0.7), 60, 2600), 0.35))
    out[:len(thump)] += 0.55 * thump
    grit = faded(band(part(take(SLIDE), spray, 0.45), 500, 7000), 0.03, 0.25)
    first = round(0.025 * RATE)
    out[first:first + len(grit)] += 0.2 * peaked(grit)
    # Rounded off, because one sample far over the rest would decide how loud the whole blast can be.
    out = np.tanh(1.7 * peaked(out))
    return faded(out, 0.0003, 0.25)


def grain(take, at, seconds=0.045):
    return faded(trimmed(band(part(take(SLIDE), at - 0.02, 0.2), 500, 9000), seconds, 0.35), 0.001, 0.02)


def tick(seed):
    t = np.arange(round(0.06 * RATE)) / RATE
    random = np.random.default_rng(seed)
    out = sum(gain * np.sin(2 * np.pi * freq * random.uniform(0.9, 1.1) * t) for freq, gain in [(3100, 1), (4650, 0.6), (6900, 0.3)]) * decay(t, 0.009, 0.0005)
    out += 0.7 * noise(random, t, 2000, 9000) * decay(t, 0.0015, 0.0002)
    return faded(out, 0.0002, 0.02)


def bird(take, begin, seconds):
    return faded(band(part(take(BIRDS), begin - 0.1, seconds + 0.25), 1600, 7500, 3), 0.12, 0.25)


SINGLES.update({
    'blast1': (lambda take: blast(take, 31, (1100, 8000, 0.015, 1.1, 0.009), (90, 800, 0.085, 0.9), (68, 46, 0.55), 1.24, 4.75), 96),
    'blast2': (lambda take: blast(take, 32, (500, 3800, 0.012, 0.8, 0.014), (60, 420, 0.15, 1.1), (55, 40, 0.65), 12.84, 8.05), 96),
    'blast3': (lambda take: blast(take, 33, (1800, 9000, 0.024, 1.1, 0.006), (200, 1700, 0.065, 0.9), (70, 52, 0.45), 17.72, 9.65), 96),
    'grain1': (lambda take: grain(take, 1.215), 64),
    'grain2': (lambda take: grain(take, 8.625), 64),
    'grain3': (lambda take: grain(take, 6.47), 64),
    'grain4': (lambda take: grain(take, 9.79), 64),
    'tick1': (lambda take: tick(41), 64),
    'tick2': (lambda take: tick(42), 64),
    'tick3': (lambda take: tick(43), 64),
    'bird1': (lambda take: bird(take, 83.6, 1.1), 56),
    'bird2': (lambda take: bird(take, 74.4, 1.5), 56),
    'bird3': (lambda take: bird(take, 99.3, 1.2), 56),
    'bird4': (lambda take: bird(take, 47.1, 1.35), 56),
})


def keep_loop(name, loop, rate):
    path, spare, count = OUT / f'{name}.mp3', round(SPARE * RATE), len(loop)
    loop = loop * 10 ** ((LOOP_LEVEL - db(np.sqrt((loop ** 2).mean()))) / 20)
    loop *= min(1, HIGHEST / np.abs(loop).max())
    write(path, np.concatenate([loop[-spare:], loop, loop[:spare]]), rate)
    x = decoded(path)
    twice = np.tile(x[spare:spare + count], 2)
    jumps = np.abs(np.diff(twice))
    print(f'{name:9} loop {count / RATE:5.1f} s {path.stat().st_size / 1000:6.1f} kB  level {db(np.sqrt((twice ** 2).mean())):6.1f}  peak {db(np.abs(x).max()):5.1f} dBFS  '
          f'jump at the seam {jumps[count - 30:count + 30].max() / jumps.max():.2f} of the largest inside')


def keep_single(name, sound, rate):
    path = OUT / f'{name}.mp3'
    write(path, sound * HIGHEST / np.abs(sound).max(), rate)
    x = decoded(path)
    print(f'{name:9} once {len(sound) / RATE:5.2f} s {path.stat().st_size / 1000:6.1f} kB  level {db(np.sqrt((x ** 2).mean())):6.1f}  peak {db(np.abs(x).max()):5.1f} dBFS  '
          f'first {db(np.abs(x[:48]).max()):5.0f} last {db(np.abs(x[-480:]).max()):5.0f}')


def main(folder, wanted):
    OUT.mkdir(parents=True, exist_ok=True)
    unknown = [name for name in wanted if name not in LOOPS and name not in SINGLES]
    if unknown:
        raise SystemExit(f'There is no sound named {", ".join(unknown)}: name some of {", ".join([*LOOPS, *SINGLES])}, or none for all.')
    known = {}

    def take(number):
        if number not in known:
            known[number] = read(folder, number)
        return known[number]

    lengths = {}
    for name, (make, rate) in LOOPS.items():
        if wanted and name not in wanted:
            continue
        loop = make(take)
        lengths[name] = len(loop) / RATE
        keep_loop(name, loop, rate)
    for name, (make, rate) in SINGLES.items():
        if not wanted or name in wanted:
            keep_single(name, make(take), rate)
    if not wanted:
        (ROOT / 'src' / 'sound' / 'loops.json').write_text(json.dumps({'spare': SPARE, 'seconds': lengths}) + '\n')
    print(f'All files: {sum(f.stat().st_size for f in OUT.glob("*.mp3")) / 1e6:.3f} MB')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2:])
