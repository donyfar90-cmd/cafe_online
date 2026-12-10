"""Tanam www_customer/index.html + ikon ke worker.js agar worker bisa dipasang tanpa folder assets.
Jalankan lagi setiap kali index.html berubah:  python3 scripts/embed-html.py"""
import json, base64, re
html = open('www_customer/index.html', encoding='utf-8').read()
icon = base64.b64encode(open('www_customer/icon-192.png', 'rb').read()).decode()
block = ("// <<EMBED_START>>\n"
         "const INDEX_HTML = " + json.dumps(html, ensure_ascii=False).replace('</', '<\\/') + ";\n"
         "const ICON_B64 = " + json.dumps(icon) + ";\n"
         "// <<EMBED_END>>")
s = open('worker.js', encoding='utf-8').read()
if '// <<EMBED_START>>' in s:
    s = re.sub(r'// <<EMBED_START>>.*?// <<EMBED_END>>', lambda m: block, s, flags=re.S)
else:
    s = s.replace("const ORDER_TTL", block + "\n\nconst ORDER_TTL", 1)
open('worker.js', 'w', encoding='utf-8').write(s)
print('embedded', len(html), 'bytes')
