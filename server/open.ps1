$url = "http://127.0.0.1:8787/api/health"
for ($i = 0; $i -lt 40; $i++) {
  try {
    Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 1 | Out-Null
    Start-Process "http://127.0.0.1:8787/dist/nebula.html"
    exit 0
  } catch {
    Start-Sleep -Milliseconds 500
  }
}
