---
description: Start the Ayonic e-signature server and create a public shareable link
---

## Steps

// turbo-all

1. Kill any existing node processes to free up port 3000:
```powershell
taskkill /F /IM node.exe /T 2>$null; Start-Sleep -Seconds 2; Write-Host "Cleared"
```

2. Start the server as a background process:
```powershell
Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "c:\Users\aksha\OneDrive\Desktop\tool" -WindowStyle Hidden; Start-Sleep -Seconds 2; Write-Host "Server started on http://localhost:3000"
```

3. Start localtunnel to get a public URL:
```powershell
npx.cmd -y localtunnel --port 3000
```
Wait for the output that says `your url is: https://...` and share that URL with the user.

4. Tell the user:
- The **public signing link** (from localtunnel output)
- The **admin dashboard** is at the same URL + `/admin`
- Remind them the link only works while their computer is on and this terminal is open
