import os, subprocess, sys, tempfile, re, shutil
from pathlib import Path
from urllib.request import urlopen
from threading import Semaphore

slots = Semaphore(1)


def run(args, timeout=45):
    return subprocess.run(
        args, capture_output=True, text=True, timeout=timeout, check=True
    ).stdout.strip()


def ocr(path):
    if sys.platform == "darwin" and shutil.which("swift"):
        return run(["swift", str(Path(__file__).with_name("vision.swift")), str(path)])
    return run(["tesseract", str(path), "stdout", "-l", "rus+eng"])


def telegram(file, tg, token, video=False):
    if file.get("file_size", 0) > 20_000_000:
        raise ValueError("Файл больше 20 МБ")
    with slots, tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / ("clip.mp4" if video else "image.jpg")
        remote = tg("getFile", file_id=file["file_id"])["file_path"]
        with urlopen("https://api.telegram.org/file/bot" + token + "/" + remote, timeout=35) as f:
            data = f.read(20_000_001)
            if len(data) > 20_000_000:
                raise ValueError("Файл больше 20 МБ")
            path.write_bytes(data)
        return video_text(path) if video else ocr(path)


def video_text(path):
    result = []
    try:
        result.append(transcribe(path))
    except Exception:
        print("Речь не распознана, продолжаю с кадрами", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        frames = Path(tmp) / "frame-%03d.jpg"
        run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-i",
                str(path),
                "-t",
                "90",
                "-vf",
                "fps=1/5,scale=720:-2",
                "-frames:v",
                "18",
                str(frames),
            ],
            60,
        )
        for frame in sorted(Path(tmp).glob("*.jpg")):
            try:
                result.extend(ocr(frame).splitlines())
            except (OSError, subprocess.SubprocessError):
                break
    return "\n".join(dict.fromkeys(result))[:3500]


_model = None


def transcribe(path):
    global _model
    from faster_whisper import WhisperModel

    if _model is None:
        _model = WhisperModel(os.getenv("WHISPER_MODEL", "tiny"), device="cpu", compute_type="int8")
    parts, _ = _model.transcribe(str(path), language="ru", beam_size=2, clip_timestamps="0,90")
    return " ".join(s.text.strip() for s in parts)


def tiktok(link):
    if not re.fullmatch(r"https://(?:www\.|m\.|vm\.|vt\.)?tiktok\.com/[^\s]+", link):
        return ""
    with slots, tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "clip.mp4"
        run(
            [
                sys.executable,
                "-m",
                "yt_dlp",
                "--ignore-config",
                "--no-playlist",
                "--max-filesize",
                "20M",
                "--retries",
                "1",
                "--socket-timeout",
                "10",
                "--no-progress",
                "-f",
                "best[ext=mp4]",
                "--match-filter",
                "duration <= 180",
                "-o",
                str(path),
                "--",
                link,
            ],
            70,
        )
        if path.is_file() and path.stat().st_size <= 21_000_000:
            return video_text(path)
        return ""


def upload(data, video):
    with slots, tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / ("clip.mp4" if video else "image.jpg")
        path.write_bytes(data)
        return video_text(path) if video else ocr(path)
