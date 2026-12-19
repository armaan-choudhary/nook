"""One bounded decoder process per upload. No paths or URLs from clients."""

import io
import resource
import sys
import wave


def image(raw: bytes, mime: str) -> bytes:
    from PIL import Image, ImageOps

    fmt = {"image/jpeg": "JPEG", "image/webp": "WEBP", "image/png": "PNG"}[mime]
    with Image.open(io.BytesIO(raw), formats=[fmt]) as im:
        if im.width * im.height > 12_000_000 or getattr(im, "is_animated", False):
            raise ValueError
        im.verify()
    out = io.BytesIO()
    with Image.open(io.BytesIO(raw), formats=[fmt]) as source:
        clean = ImageOps.exif_transpose(source).convert("RGBA")
        clean.thumbnail((1600, 1600))
        clean.info.clear()
        clean.save(out, format="WEBP", quality=84)
    return out.getvalue()


def voice(raw: bytes, mime: str) -> bytes:
    import av

    fmt = {"audio/webm": "matroska", "audio/ogg": "ogg"}[mime]
    if fmt == "matroska" and (
        not raw.startswith(b"\x1aE\xdf\xa3") or b"webm" not in raw[:128]
    ):
        raise ValueError
    out = io.BytesIO()
    with (
        av.open(
            io.BytesIO(raw),
            mode="r",
            format=fmt,
            options={"protocol_whitelist": "pipe"},
        ) as src,
        wave.open(out, "wb") as wav,
    ):
        if (
            len(src.streams) != 1
            or not src.streams.audio
            or src.streams.audio[0].codec_context.name not in ("opus", "libopus")
        ):
            raise ValueError
        wav.setparams((1, 2, 16000, 0, "NONE", "NONE"))
        convert = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in src.decode(audio=0):
            for sample in convert.resample(frame):
                if wav.getnframes() + sample.samples > 960000:
                    raise ValueError
                wav.writeframesraw(bytes(sample.planes[0])[: sample.samples * 2])
        for sample in convert.resample(None):
            wav.writeframesraw(bytes(sample.planes[0])[: sample.samples * 2])
        if not 1 <= wav.getnframes() <= 960000:
            raise ValueError
    return out.getvalue()


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CPU, (4, 4))
    resource.setrlimit(resource.RLIMIT_AS, (768 << 20, 768 << 20))
    mime = sys.argv[1]
    sys.stdout.buffer.write(
        (voice if mime.startswith("audio/") else image)(sys.stdin.buffer.read(), mime)
    )
