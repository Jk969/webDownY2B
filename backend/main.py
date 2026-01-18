import os
import uuid
import json
import asyncio
from typing import Optional, Dict
from fastapi import FastAPI, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
import yt_dlp

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For development, allow all
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global task store
tasks: Dict[str, Dict] = {}

class DownloadRequest(BaseModel):
    url: str
    format_id: Optional[str] = "bestvideo+bestaudio/best"
    cookies: Optional[str] = None  # Netscape format cookie string
    proxy_url: Optional[str] = None # Proxy URL

class InfoRequest(BaseModel):
    url: str
    cookies: Optional[str] = None
    proxy_url: Optional[str] = None # Proxy URL

DOWNLOAD_DIR = "downloads"
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

def get_ydl_opts(task_id: str, cookies_path: Optional[str] = None, format_id: str = "bestvideo+bestaudio/best", proxy_url: Optional[str] = None):
    
    def progress_hook(d):
        if d['status'] == 'downloading':
            tasks[task_id].update({
                "status": "downloading",
                "progress": d.get('downloaded_bytes', 0) / d.get('total_bytes', 1) * 100 if d.get('total_bytes') else 0,
                "speed": d.get('_speed_str', 'N/A'),
                "eta": d.get('_eta_str', 'N/A'),
                "filename": d.get('filename', 'Unknown')
            })
        elif d['status'] == 'finished':
            tasks[task_id].update({
                "status": "processing", # Merging formats etc.
                "progress": 100
            })

    opts = {
        'format': format_id,
        'outtmpl': os.path.join(DOWNLOAD_DIR, '%(title)s.%(ext)s'),
        'progress_hooks': [progress_hook],
        'quiet': True,
        'no_warnings': True,
    }
    if cookies_path:
        opts['cookiefile'] = cookies_path
    if proxy_url:
        opts['proxy'] = proxy_url
    
    return opts

def run_download(task_id: str, url: str, format_id: str, cookies_content: Optional[str], proxy_url: Optional[str]):
    cookies_path = None
    if cookies_content:
        cookies_path = f"cookies_{task_id}.txt"
        with open(cookies_path, "w", encoding="utf-8") as f:
            f.write(cookies_content)

    try:
        ydl_opts = get_ydl_opts(task_id, cookies_path, format_id, proxy_url)
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            
            # Use requested filename logic or finding actual file
            # Since we added task_id to template, we can rely on prepare_filename roughly
            # But after merge, extension might change. 
            
            filename = ydl.prepare_filename(info)
            base_filename = os.path.splitext(filename)[0]
            
            # Check for possible merged extensions
            final_filename = os.path.basename(filename)
            for ext in ['.mp4', '.mkv', '.webm']:
                potential_file = base_filename + ext
                if os.path.exists(potential_file):
                    final_filename = os.path.basename(potential_file)
                    break

            tasks[task_id].update({
                "status": "completed",
                "result_filename": final_filename
            })
    except Exception as e:
        tasks[task_id].update({
            "status": "error",
            "error": str(e)
        })
    finally:
        if cookies_path and os.path.exists(cookies_path):
            os.remove(cookies_path)

@app.post("/api/info")
async def get_info(req: InfoRequest):
    cookies_path = None
    if req.cookies:
        cookies_path = f"cookies_temp_{uuid.uuid4()}.txt"
        with open(cookies_path, "w", encoding="utf-8") as f:
            f.write(req.cookies)
    
    try:
        ydl_opts = {
            'quiet': True,
            'no_warnings': True,
        }
        if cookies_path:
            ydl_opts['cookiefile'] = cookies_path
        if req.proxy_url:
            ydl_opts['proxy'] = req.proxy_url
            
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(req.url, download=False)
            
            # Simplify formats
            formats = []
            for f in info.get('formats', []):
                formats.append({
                    'format_id': f.get('format_id'),
                    'ext': f.get('ext'),
                    'resolution': f.get('resolution'),
                    'filesize': f.get('filesize'),
                    'note': f.get('format_note'),
                    'vcodec': f.get('vcodec'),
                    'acodec': f.get('acodec'),
                })
            
            return {
                "title": info.get('title'),
                "thumbnail": info.get('thumbnail'),
                "duration": info.get('duration'),
                "formats": formats
            }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        if cookies_path and os.path.exists(cookies_path):
            os.remove(cookies_path)

@app.post("/api/download")
async def start_download(req: DownloadRequest, background_tasks: BackgroundTasks):
    task_id = str(uuid.uuid4())
    tasks[task_id] = {
        "status": "pending",
        "url": req.url,
        "progress": 0
    }
    background_tasks.add_task(run_download, task_id, req.url, req.format_id, req.cookies, req.proxy_url)
    return {"task_id": task_id}

@app.get("/api/progress/{task_id}")
async def get_progress(task_id: str):
    if task_id not in tasks:
        raise HTTPException(status_code=404, detail="Task not found")
    return tasks[task_id]

@app.get("/api/files/{filename}")
async def get_file(filename: str):
    file_path = os.path.join(DOWNLOAD_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(file_path, filename=filename)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
