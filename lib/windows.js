// Disk and page file information, read through Windows PowerShell.
const { execFile } = require('child_process');

const REG = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management';

function ps(script) {
  const full = `$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8\n${script}`;
  const encoded = Buffer.from(full, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 60000, maxBuffer: 4 << 20 },
      (err, stdout, stderr) => err ? reject(new Error(stderr.trim() || err.message)) : resolve(stdout.trim()));
  });
}

async function systemInfo() {
  const out = await ps(`
$disks=@{}
try { Get-PhysicalDisk | ForEach-Object { $disks["$($_.DeviceId)"]=$_ } } catch {}
$vols=@(Get-Partition | Where-Object { "$($_.DriveLetter)" -match '^[A-Z]$' } | ForEach-Object {
  $v=$_ | Get-Volume; $d=$disks["$($_.DiskNumber)"]
  [pscustomobject]@{ letter="$($_.DriveLetter)"; label="$($v.FileSystemLabel)"; fs="$($v.FileSystem)"; size=[double]$v.Size; free=[double]$v.SizeRemaining
    disk=[int]$_.DiskNumber; media=$(if($d){"$($d.MediaType)"}else{'Unspecified'}); bus=$(if($d){"$($d.BusType)"}else{''}); model=$(if($d){"$($d.FriendlyName)"}else{''}) } })
$usage=@(Get-CimInstance Win32_PageFileUsage | ForEach-Object { [pscustomobject]@{ name=$_.Name; mb=[int]$_.AllocatedBaseSize } })
$admin=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
[pscustomobject]@{ volumes=$vols; usage=$usage; admin=$admin; systemDrive=$env:SystemDrive.Substring(0,1)
  paging=@((Get-ItemProperty -LiteralPath '${REG}').PagingFiles) } | ConvertTo-Json -Depth 4 -Compress`);
  return JSON.parse(out);
}

const letterOf = (p) => /^[a-z]:/i.test(p) ? p[0].toUpperCase() : null;

// Registry lines look like "C:\pagefile.sys 16384 32768".
// "?:\pagefile.sys" means Windows manages everything; "0 0" means it manages that disk.
function parsePaging(lines) {
  return lines.filter((l) => l && l.trim()).map((l) => {
    const m = l.trim().match(/^(.*?)(?:\s+(\d+)\s+(\d+))?$/);
    return { file: m[1], drive: m[1][0].toUpperCase(), init: +(m[2] || 0), max: +(m[3] || 0) };
  });
}

function pagefileStatus({ paging, usage }, drive, minMB) {
  const entries = parsePaging(paging);
  const entry = entries.find((e) => e.drive === drive);
  const auto = entries.some((e) => e.drive === '?');
  const now = usage.find((u) => letterOf(u.name) === drive)?.mb || 0;
  if (entry && entry.init > 0) {
    return { drive, mode: 'custom', mb: entry.init, currentMB: now, maxMB: entry.max, ok: entry.init >= minMB, pendingRestart: now < entry.init };
  }
  if (entry || (auto && now)) return { drive, mode: 'managed', mb: now, ok: now >= minMB };
  return { drive, mode: 'none', mb: 0, ok: false };
}

function planPaging(lines, drives, minMB, systemDrive) {
  let entries = parsePaging(lines);
  if (entries.some((e) => e.drive === '?')) {
    // Leaving automatic mode must not drop the page file Windows already uses.
    entries = entries.filter((e) => e.drive !== '?');
    if (!entries.some((e) => e.drive === systemDrive)) entries.unshift({ file: `${systemDrive}:\\pagefile.sys`, drive: systemDrive, init: 0, max: 0 });
  }
  for (const d of new Set(drives)) {
    let e = entries.find((x) => x.drive === d);
    if (!e) entries.push(e = { file: `${d}:\\pagefile.sys`, drive: d, init: 0, max: 0 });
    e.init = Math.max(e.init, minMB);
    e.max = Math.max(e.max, e.init, minMB * 2);
  }
  return entries.map((e) => `${e.file} ${e.init} ${e.max}`);
}

async function writePaging(lines, key = REG) {
  const b64 = Buffer.from(JSON.stringify(lines), 'utf8').toString('base64');
  await ps(`
$lines=[string[]]@([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')) | ConvertFrom-Json | ForEach-Object { $_ })
Set-ItemProperty -LiteralPath '${key}' -Name PagingFiles -Type MultiString -Value $lines`);
}

module.exports = { ps, systemInfo, letterOf, parsePaging, pagefileStatus, planPaging, writePaging };
