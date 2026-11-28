# shot.py — Screenshot dashboard via Chrome DevTools Protocol (CDP).
# Python stdlib-only (socket/base64/struct/json/urllib). Tanpa Math.random/Date.now.
# Chrome sandbox: file:// URL (http://localhost diblokir Chrome 157),
# --allow-file-access-from-files --remote-allow-origins=*.
# Pemakaian: python3 shot.py <dashboard-dir> <out-screenshots-dir>
# Menghasilkan: 1-board.png, 2-model.png, 3-filtered.png (+ konversi JPEG bila >512KiB)
# + uji klik tier toggle ($10k -> $50k -> $1k -> $10k) dengan angka Net EV.
import base64
import json
import os
import socket
import struct
import subprocess
import sys
import time
import urllib.request

CHROME = "/opt/meta-chromium/chrome"
WIDTH, HEIGHT = 1440, 900


def ws_connect(url):
    # url: ws://127.0.0.1:9222/devtools/page/XXX
    assert url.startswith("ws://")
    rest = url[5:]
    hostport, path = rest.split("/", 1)
    host, port = hostport.split(":")
    key = base64.b64encode(b"muse-shot-key-1234").decode()
    req = (
        f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\n"
        f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
    )
    s = socket.create_connection((host, int(port)), timeout=30)
    s.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = s.recv(4096)
        if not chunk:
            raise RuntimeError("handshake gagal")
        buf += chunk
    if b"101" not in buf.split(b"\r\n")[0]:
        raise RuntimeError(f"handshake bukan 101: {buf[:200]!r}")
    return s


def ws_send(s, payload: bytes):
    # Satu frame teks, masked (wajib dari client), tanpa fragmentasi.
    header = bytearray([0x81])
    n = len(payload)
    if n < 126:
        header.append(0x80 | n)
    elif n < 65536:
        header.append(0x80 | 126)
        header += struct.pack(">H", n)
    else:
        header.append(0x80 | 127)
        header += struct.pack(">Q", n)
    mask = b"\x11\x22\x33\x44"
    header += mask
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    s.sendall(bytes(header) + masked)


def ws_recv_msg(s):
    # Kumpulkan frame sampai satu pesan teks lengkap (opcode 1, FIN).
    data = b""
    while True:
        hdr = b""
        while len(hdr) < 2:
            chunk = s.recv(2 - len(hdr))
            if not chunk:
                raise RuntimeError("ws tertutup")
            hdr += chunk
        b1, b2 = hdr[0], hdr[1]
        fin = b1 & 0x80
        op = b1 & 0x0F
        ln = b2 & 0x7F
        if ln == 126:
            ext = s.recv(2)
            ln = struct.unpack(">H", ext)[0]
        elif ln == 127:
            ext = s.recv(8)
            ln = struct.unpack(">Q", ext)[0]
        if b2 & 0x80:
            s.recv(4)  # mask server (tidak dipakai)
        payload = b""
        while len(payload) < ln:
            chunk = s.recv(min(65536, ln - len(payload)))
            if not chunk:
                raise RuntimeError("ws tertutup di tengah frame")
            payload += chunk
        if op == 9:  # ping -> pong
            s.sendall(bytes([0x8A, 0x80]) + b"\x11\x22\x33\x44")
            continue
        if op == 8:
            raise RuntimeError("ws close frame")
        data += payload
        if fin:
            return data


class CDP:
    def __init__(self, ws_url):
        self.s = ws_connect(ws_url)
        self.mid = 0
        self.events = []

    def call(self, method, params=None, timeout=30):
        self.mid += 1
        mid = self.mid
        ws_send(self.s, json.dumps({"id": mid, "method": method, "params": params or {}}).encode())
        t0 = time.time()
        while time.time() - t0 < timeout:
            msg = json.loads(ws_recv_msg(self.s))
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)
        raise RuntimeError(f"CDP {method}: timeout")

    def eval(self, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        if "exceptionDetails" in r:
            raise RuntimeError(f"JS error: {r['exceptionDetails']}")
        return r["result"]["value"]

    def shot(self, path):
        r = self.call("Page.captureScreenshot", {"format": "png"}, timeout=60)
        data = base64.b64decode(r["data"])
        with open(path, "wb") as f:
            f.write(data)
        return len(data)


def main():
    dash_dir = sys.argv[1]
    out_dir = sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    index_url = "file://" + os.path.abspath(os.path.join(dash_dir, "index.html"))
    profile = "/tmp/radar2/chrome-profile"
    os.makedirs(profile, exist_ok=True)
    policy = os.path.expanduser("~/workspace/.tmp/webgl-policy.txt")
    import hashlib
    policy_sha = hashlib.sha256(open(policy, "rb").read()).hexdigest()
    cmd = [CHROME, "--headless", "--no-sandbox", "--disable-gpu",
           "--remote-debugging-port=9222", "--allow-file-access-from-files",
           "--remote-allow-origins=*", f"--user-data-dir={profile}",
           f"--hatch-webgl-allowed-domains-file={policy}",
           f"--hatch-webgl-allowed-domains-sha256={policy_sha}",
           f"--window-size={WIDTH},{HEIGHT}", "--hide-scrollbars", index_url]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        # tunggu DevTools
        target = None
        for _ in range(60):
            try:
                with urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=2) as resp:
                    targets = json.load(resp)
                pages = [t for t in targets if t.get("type") == "page"]
                if pages:
                    target = pages[0]
                    break
            except Exception:
                pass
            time.sleep(0.5)
        if not target:
            raise RuntimeError("tidak ada target page CDP")
        print("target:", target["url"])
        cdp = CDP(target["webSocketDebuggerUrl"])
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Emulation.setDeviceMetricsOverride",
                 {"width": WIDTH, "height": HEIGHT, "deviceScaleFactor": 1, "mobile": False})
        time.sleep(1.0)
        state = cdp.eval("""(function(){return {
          title: document.title,
          radAR: !!window.RADAR,
          rows: document.querySelectorAll('#rows tr').length,
          count: document.getElementById('count').textContent,
          detailH2: (document.querySelector('#detail h2')||{}).textContent || '',
          kpis: document.querySelectorAll('#kpis .kpi').length,
          errors: (window.__errs||[]).join('|')
        };})()""")
        print("t=0 state:", json.dumps(state, ensure_ascii=False))
        if not state["radAR"] or state["rows"] == 0:
            raise RuntimeError("dashboard tidak render (RADAR/rows kosong)")

        # ---- (1) 1-board.png : t=0, watchlist aktif, sort Risk-Adjusted EV ----
        n1 = cdp.shot(os.path.join(out_dir, "1-board.png"))
        print(f"1-board.png: {n1} byte")

        # ---- (2) 2-model.png : tab Model & Kalibrasi ----
        cdp.eval("document.getElementById('tabModel').click(); 'ok'")
        time.sleep(0.8)
        mstate = cdp.eval("""(function(){return {
          scatterSvg: document.querySelectorAll('#scatter svg').length,
          circles: document.querySelectorAll('#scatter svg circle').length,
          multRows: document.querySelectorAll('#mults .kv').length,
          ablRows: document.querySelectorAll('#ablBody tr').length,
          modelCards: document.querySelectorAll('#modelCards .kpi').length
        };})()""")
        print("model tab state:", json.dumps(mstate))
        n2 = cdp.shot(os.path.join(out_dir, "2-model.png"))
        print(f"2-model.png: {n2} byte")

        # ---- (3) 3-filtered.png : kembali ke Board, filter multi-kriteria ----
        cdp.eval("document.getElementById('tabBoard').click(); 'ok'")
        time.sleep(0.5)
        pick = cdp.eval("""(function(){
          var combos=[['Lending','Arbitrum'],['Restaking','Arbitrum'],['Lending','Base'],
                      ['Restaking','Base'],['Lending','Optimism'],['Risk Curators','Ethereum']];
          function countFor(cat,chain){
            var q=document.getElementById('q').value;
            return null; // dihitung lewat state app? tidak ada akses; pakai DOM setelah set filter
          }
          return combos;
        })()""")
        chosen = None
        # Shot 3: filter multi-kriteria (kategori + rantai + min Net EV).
        # CATATAN DATA: tidak ada satu pun baris board berkategori Lending/Restaking
        # dengan rantai utama Arbitrum/Base/Optimism (dicek dari board.json: 0 baris),
        # jadi contoh "Restaking/Lending + L2" menghasilkan tabel kosong. Dipakai
        # Risk Curators + Ethereum + min Net EV $100 (watchlist ON): 4 baris, dan
        # baris pertama (Armitage by Wintermute) ada di topFarm sehingga 7 langkah
        # farm tampil penuh di panel kanan (Farm Execution Matrix). Dashboard tidak
        # punya filter biaya, jadi kriteria ketiga = min Net EV.
        for cat, chain in [["Risk Curators", "Ethereum"], ["Lending", "Solana"], ["Dexs", "Solana"],
                           ["Yield", "Ethereum"]]:
            for minEv in ["100", "0"]:
                cdp.eval(f"""(function(){{
                  var fc=document.getElementById('fCat'); fc.value={json.dumps(cat)};
                  fc.dispatchEvent(new Event('change'));
                  var fh=document.getElementById('fChain'); fh.value={json.dumps(chain)};
                  fh.dispatchEvent(new Event('change'));
                  var fe=document.getElementById('fEv'); fe.value={json.dumps(minEv)};
                  fe.dispatchEvent(new Event('change'));
                  return 'ok';
                }})()""")
                time.sleep(0.4)
                n = cdp.eval("document.querySelectorAll('#rows tr').length")
                print(f"  filter coba {cat} + {chain} + minEv ${minEv} (watchlist ON) -> {n} baris")
                if n >= 3:
                    chosen = (cat, chain, minEv, n)
                    break
            if chosen:
                break
        if not chosen:
            raise RuntimeError("tidak ada kombinasi filter yang menghasilkan >=3 baris")
        print("filter terpilih:", chosen)
        fstate = cdp.eval("""(function(){return {
          count: document.getElementById('count').textContent,
          detailH2: (document.querySelector('#detail h2')||{}).textContent || '',
          steps: document.querySelectorAll('#detail .steps li').length,
          firstRow: (document.querySelector('#rows tr td b')||{}).textContent || ''
        };})()""")
        print("filtered state:", json.dumps(fstate, ensure_ascii=False))
        n3 = cdp.shot(os.path.join(out_dir, "3-filtered.png"))
        print(f"3-filtered.png: {n3} byte")

        # ---- (d) uji klik tier toggle ----
        def read_ev():
            # PERBAIKAN 28 Nov 2026 (verifikasi ronde 2 §3): baca baris TERPILIH
            # (tr.sel), bukan baris pertama — baris pertama berubah saat sort
            # Risk-Adjusted EV mengurutkan ulang per tier, sementara panel detail
            # mengikuti baris terpilih; membandingkan keduanya adalah artefak
            # ukur, bukan bug tier toggle. Fallback ke baris pertama bila belum
            # ada baris terpilih.
            return cdp.eval("""(function(){
              var tr=document.querySelector('#rows tr.sel')||document.querySelector('#rows tr');
              var netEv = tr ? tr.querySelectorAll('td.num')[2].textContent : '';
              var capEff = tr ? tr.querySelectorAll('td.num')[3].textContent : '';
              var selSlug = tr ? (tr.querySelector('.slug')||{}).textContent || '' : '';
              var detailNet = '';
              var cards=document.querySelectorAll('#detail .card .kv b');
              if(cards.length>=3) detailNet=cards[2].textContent;
              var tierOn=document.querySelector('.tiers button.on').textContent;
              return {rowNetEv: netEv, rowCapEff: capEff, selSlug: selSlug, detailNet: detailNet, tier: tierOn};
            })()""")
        # kembalikan filter ke default (watchlist saja) agar baris pertama stabil
        cdp.eval("""(function(){
          document.getElementById('fCat').value=''; document.getElementById('fCat').dispatchEvent(new Event('change'));
          document.getElementById('fChain').value=''; document.getElementById('fChain').dispatchEvent(new Event('change'));
          document.getElementById('fEv').value='0'; document.getElementById('fEv').dispatchEvent(new Event('change'));
          return 'ok';
        })()""")
        time.sleep(0.4)
        ev10 = read_ev()
        cdp.eval("document.querySelector('.tiers button[data-tier=\"50000\"]').click(); 'ok'")
        time.sleep(0.4)
        ev50 = read_ev()
        cdp.eval("document.querySelector('.tiers button[data-tier=\"1000\"]').click(); 'ok'")
        time.sleep(0.4)
        ev1 = read_ev()
        cdp.eval("document.querySelector('.tiers button[data-tier=\"10000\"]').click(); 'ok'")
        time.sleep(0.4)
        ev10b = read_ev()
        print("tier $10k :", json.dumps(ev10, ensure_ascii=False))
        print("tier $50k :", json.dumps(ev50, ensure_ascii=False))
        print("tier $1k  :", json.dumps(ev1, ensure_ascii=False))
        print("tier $10k2:", json.dumps(ev10b, ensure_ascii=False))
        changed = ev10["rowNetEv"] != ev50["rowNetEv"] and ev50["rowNetEv"] != ev1["rowNetEv"] and ev10["rowNetEv"] == ev10b["rowNetEv"]
        print("TIER TOGGLE:", "BERFUNGSI (angka berubah per tier, kembali sama di $10k)" if changed else "GAGAL / TIDAK BERUBAH")
        # simpan ringkasan JSON untuk bench-verify
        summary = {"t0": state, "model": mstate, "filter": {"chosen": chosen, "state": fstate},
                   "tier": {"t10k": ev10, "t50k": ev50, "t1k": ev1, "t10k2": ev10b, "changed": changed},
                   "sizes": {"1-board.png": n1, "2-model.png": n2, "3-filtered.png": n3}}
        with open(os.path.join(out_dir, "shot-summary.json"), "w") as f:
            json.dump(summary, f, indent=2, ensure_ascii=False)
        print("ringkasan tersimpan di shot-summary.json")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
