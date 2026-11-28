'use strict';
// Самоподписанный сертификат для HTTPS в локальной сети (камера на телефоне требует HTTPS).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const dir = path.join(__dirname, '..', 'certs');
fs.mkdirSync(dir, { recursive: true });
const ips = [];
Object.values(os.networkInterfaces()).forEach((l) => (l || []).forEach((n) => { if (n.family === 'IPv4') ips.push(n.address); }));
const san = ['DNS:localhost', ...ips.map((ip) => `IP:${ip}`)].join(',');
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '365',
    '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'),
    '-subj', '/CN=NOIR FIT AI local', '-addext', `subjectAltName=${san}`], { stdio: 'inherit' });
  console.log(`\nГотово: certs/key.pem и certs/cert.pem (${san}).\nПерезапустите сервер: npm start — HTTPS будет на порту 3443.`);
  console.log('На телефоне при первом открытии браузер предупредит о сертификате: нажмите «Подробнее» → «Перейти на сайт».');
} catch (e) {
  console.error('\nНе найден openssl. Установите его (Windows: входит в Git for Windows — запустите команду из Git Bash)\nили используйте туннель: npx cloudflared tunnel --url http://localhost:3000 и PUBLIC_URL в .env.');
  process.exit(1);
}
