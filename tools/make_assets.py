"""Generates the app icon and the three alarm tones used by the Android build.

Run from the repository root:
    python3 tools/make_assets.py

Writes:
    resources/icon.png          1024x1024 app icon
    resources/alarm_tone_1.wav  Classic beeps
    resources/alarm_tone_2.wav  Rising tone
    resources/alarm_tone_3.wav  Quick pulse
"""
import math
import os
import struct
import wave

from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = "resources"
RATE = 44100
os.makedirs(OUT_DIR, exist_ok=True)


def make_icon(path):
    S = 1024
    img = Image.new("RGB", (S, S))
    px = img.load()
    c1, c2 = (121, 104, 250), (77, 140, 255)
    for y in range(S):
        for x in range(S):
            t = (x + y) / (2 * S)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))

    glow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(glow).ellipse([200, 200, 824, 824], fill=90)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    img = Image.composite(Image.new("RGB", (S, S), (255, 255, 255)), img, glow)

    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([230, 270, 794, 854], radius=70, fill=(20, 15, 60, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    img = Image.alpha_composite(img.convert("RGBA"), shadow)
    d = ImageDraw.Draw(img, "RGBA")

    # Calendar card
    d.rounded_rectangle([250, 290, 774, 834], radius=64, fill=(255, 255, 255, 255))
    d.rounded_rectangle([250, 290, 774, 480], radius=64, fill=(109, 104, 232, 255))
    d.rectangle([250, 420, 774, 480], fill=(109, 104, 232, 255))
    for x in (360, 664):
        d.rounded_rectangle([x - 22, 230, x + 22, 350], radius=22, fill=(240, 242, 252, 255))
        d.rounded_rectangle([x - 10, 250, x + 10, 330], radius=10, fill=(109, 104, 232, 255))

    # Date dots, one highlighted
    xs, ys = [340, 512, 684], [560, 700]
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            if i == 1 and j == 0:
                d.ellipse([x - 62, y - 62, x + 62, y + 62], fill=(255, 107, 129, 255))
            else:
                d.ellipse([x - 26, y - 26, x + 26, y + 26], fill=(200, 205, 230, 255))

    # Bell badge
    bx, by, r = 720, 735, 120
    d.ellipse([bx - r - 14, by - r - 14, bx + r + 14, by + r + 14], fill=(255, 255, 255, 255))
    d.ellipse([bx - r, by - r, bx + r, by + r], fill=(243, 193, 123, 255))
    d.pieslice([bx - 60, by - 70, bx + 60, by + 50], 180, 360, fill=(255, 255, 255, 255))
    d.rounded_rectangle([bx - 60, by - 10, bx + 60, by + 34], radius=12, fill=(255, 255, 255, 255))
    d.polygon([(bx - 76, by + 34), (bx + 76, by + 34), (bx + 88, by + 52), (bx - 88, by + 52)], fill=(255, 255, 255, 255))
    d.ellipse([bx - 14, by + 52, bx + 14, by + 80], fill=(255, 255, 255, 255))
    d.ellipse([bx - 12, by - 92, bx + 12, by - 68], fill=(255, 255, 255, 255))

    img.convert("RGB").save(path)


def tone_samples(freq, dur, vol=0.6):
    """A steady tone with a bright harmonic so it carries on phone speakers."""
    n = int(RATE * dur)
    fade = int(RATE * 0.01)
    out = []
    for i in range(n):
        v = 0.75 * math.sin(2 * math.pi * freq * i / RATE) + 0.25 * math.sin(4 * math.pi * freq * i / RATE)
        env = 1.0
        if i < fade:
            env = i / fade
        if i > n - fade:
            env = (n - i) / fade
        out.append(v * env * vol)
    return out


def sweep_samples(f_start, f_end, dur, vol=0.6):
    """A tone that glides from f_start to f_end."""
    n = int(RATE * dur)
    fade = int(RATE * 0.02)
    out = []
    phase = 0.0
    for i in range(n):
        f = f_start + (f_end - f_start) * i / n
        phase += 2 * math.pi * f / RATE
        env = 1.0
        if i < fade:
            env = i / fade
        if i > n - fade:
            env = (n - i) / fade
        out.append(math.sin(phase) * env * vol)
    return out


def rest(dur):
    return [0.0] * int(RATE * dur)


def tone_one():
    s = []
    for _ in range(2):
        for _ in range(3):
            s += tone_samples(880, 0.16) + rest(0.10)
        s += tone_samples(1175, 0.40) + rest(0.45)
    return s


def tone_two():
    s = []
    for _ in range(3):
        s += sweep_samples(600, 1400, 0.55) + rest(0.20)
    return s


def tone_three():
    s = []
    for _ in range(2):
        for _ in range(8):
            s += tone_samples(1000, 0.08, vol=0.7) + rest(0.08)
        s += rest(0.45)
    return s


def write_wav(path, samples):
    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32767)) for s in samples))


if __name__ == "__main__":
    make_icon(os.path.join(OUT_DIR, "icon.png"))
    write_wav(os.path.join(OUT_DIR, "alarm_tone_1.wav"), tone_one())
    write_wav(os.path.join(OUT_DIR, "alarm_tone_2.wav"), tone_two())
    write_wav(os.path.join(OUT_DIR, "alarm_tone_3.wav"), tone_three())
    print("Generated resources/icon.png and resources/alarm_tone_1..3.wav")
