"""Build a static Pages artifact or preview the same files on a local network."""
import argparse
import functools
import json
import shutil
import socket
import subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

APP = Path(__file__).resolve().parent
WORDS = APP / 'vocabs'
PUBLIC = {'index.html', 'style.css', 'vocab.js', 'library.js', 'app.js', 'lake.svg',
          'icon.svg', 'icon-192.png', 'icon-512.png', 'app.webmanifest', 'sw.js'}


def word_files(folder=WORDS):
    return sorted(p.name for p in folder.iterdir()
                  if p.is_file() and not p.is_symlink() and not p.name.startswith('.')
                  and p.suffix.lower() in ('.md', '.markdown'))


def manifest(names):
    return (json.dumps(names, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def build_site():
    # Only this directory is uploaded. Never publish the checkout or local backups.
    output = APP / '_site'
    dest = output / 'vocabs'
    names = word_files()
    if not names:
        raise SystemExit('vocabs 中没有可发布的 Markdown 词表')
    # Check existing paths before copying, so a local backup or link cannot be published.
    assets = PUBLIC | {'.nojekyll'}
    allowed = assets | {'files.json', 'vocabs'}
    if (output.is_symlink() or dest.is_symlink() or WORDS.is_symlink()
            or any((APP / name).is_symlink() for name in assets)
            or (output.exists() and any(p.name not in allowed or p.is_symlink() for p in output.iterdir()))
            or (dest.exists() and set(p.name for p in dest.iterdir()) != set(word_files(dest)))):
        raise SystemExit('发布目录中有额外文件或符号链接，请检查 _site 和源文件后再发布。')
    dest.mkdir(parents=True, exist_ok=True)
    for name in assets:
        shutil.copyfile(APP / name, output / name)
    for name in names:
        shutil.copyfile(WORDS / name, dest / name)
    # A repeated local build must also reflect renames and deletions.
    for name in set(word_files(dest)) - set(names):
        (dest / name).unlink()
    (output / 'files.json').write_bytes(manifest(names))
    print(f'已生成 {output.name}，共 {len(names)} 个词表')


class Static(SimpleHTTPRequestHandler):
    def send_head(self):
        path = unquote(urlsplit(self.path).path)
        if path in ('/', '/Japanese'):
            self.send_response(302)
            self.send_header('Location', '/Japanese/')
            self.end_headers()
            return None
        if path == '/Japanese/files.json':
            # Local preview regenerates the index on request, even after adding a file.
            data = manifest(word_files())
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            return BytesIO(data)
        if not path.startswith('/Japanese/'):
            self.send_error(404)
            return None
        relative = path.removeprefix('/Japanese/')
        if (not relative or relative in PUBLIC or
                (relative.startswith('vocabs/') and relative.removeprefix('vocabs/') in word_files())):
            self.path = '/' + quote(relative)
            return super().send_head()
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):
        if len(args) < 2 or str(args[1]) not in ('200','304'):
            super().log_message(fmt, *args)


def addresses():
    for dev in ('en0', 'en1'):
        try:
            yield subprocess.check_output(['ipconfig','getifaddr',dev], text=True,
                                          stderr=subprocess.DEVNULL).strip()
        except (OSError, subprocess.CalledProcessError):
            pass
    try:
        yield socket.gethostbyname(socket.gethostname())
    except socket.gaierror:
        pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='大家的日语 · 静态构建与本地预览')
    parser.add_argument('--lan', action='store_true', help='允许同一局域网的手机访问')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--manifest', action='store_true', help='仅更新本地文件名清单')
    parser.add_argument('--build', action='store_true', help='生成可独立部署的 _site 目录')
    args = parser.parse_args()
    if args.build:
        build_site()
    elif args.manifest:
        names = word_files()
        (APP / 'files.json').write_bytes(manifest(names))
        print('已更新文件名清单，共',len(names),'个文件')
    else:
        handler = functools.partial(Static, directory=str(APP))
        with ThreadingHTTPServer(('0.0.0.0' if args.lan else '127.0.0.1', args.port), handler) as server:
            print(f'电脑打开   http://localhost:{args.port}/Japanese/', flush=True)
            if args.lan:
                print('局域网内的设备可读取页面及词表，请仅在可信网络中使用。')
                for ip in dict.fromkeys(addresses()):
                    if ip and not ip.startswith('127.'):
                        print(f'手机打开   http://{ip}:{args.port}/Japanese/', flush=True)
            print('按 Control + C 结束。', flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
