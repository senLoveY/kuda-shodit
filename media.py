import os,subprocess,sys,tempfile,re,shutil
from pathlib import Path
from urllib.request import urlopen
from threading import Semaphore

slots=Semaphore(1)

def run(args,timeout=45):
    return subprocess.run(args,capture_output=True,text=True,timeout=timeout,check=True).stdout.strip()

def ocr(path):
    if sys.platform=='darwin' and shutil.which('swift'):
        return run(['swift',str(Path(__file__).with_name('vision.swift')),str(path)])
    return run(['tesseract',str(path),'stdout','-l','rus+eng'])

def telegram(file,tg,token,video=False):
    if file.get('file_size',0)>20_000_000: raise ValueError('Файл больше 20 МБ')
    with slots,tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/('clip.mp4' if video else 'image.jpg')
        remote=tg('getFile',file_id=file['file_id'])['file_path']
        with urlopen('https://api.telegram.org/file/bot'+token+'/'+remote,timeout=35) as f:
            data=f.read(20_000_001)
            if len(data)>20_000_000:raise ValueError('Файл больше 20 МБ')
            path.write_bytes(data)
        return video_text(path) if video else ocr(path)
