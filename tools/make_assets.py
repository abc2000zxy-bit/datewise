"""Generates the app icon and alarm tone used by the Android build.

Run from the repository root:
    python3 tools/make_assets.py

Writes:
    resources/icon.png        1024x1024 app icon
    resources/alarm_tone.wav  mono 16-bit alarm sound
"""
import math
import os
import struct
import wave

from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = "resources"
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


def make_tone(path, rate=44100):
    def tone(freq, dur, vol=0.6):
        n = int(rate * dur)
        fade = int(rate * 0.01)
        out = []
        for i in range(n):
            v = 0.75 * math.sin(2 * math.pi * freq * i / rate) + 0.25 * math.sin(4 * math.pi * freq * i / rate)
            env = 1.0
            if i < fade:
                env = i / fade
            if i > n - fade:
                env = (n - i) / fade
            out.append(v * env * vol)
        return out

    def rest(dur):
        return [0.0] * int(rate * dur)

    samples = []
    for _ in range(2):
        for _ in range(3):
            samples += tone(880, 0.16) + rest(0.10)
        samples += tone(1175, 0.40) + rest(0.45)

    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32767)) for s in samples))


if __name__ == "__main__":
    make_icon(os.path.join(OUT_DIR, "icon.png"))
    make_tone(os.path.join(OUT_DIR, "alarm_tone.wav"))
    print("Generated resources/icon.png and resources/alarm_tone.wav")
